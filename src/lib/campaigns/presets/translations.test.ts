import { describe, expect, it } from "vitest";
import { localizeStepConfig, localizedCampaignMessage } from "@/lib/automations/language";
import { CLOSING_TRANSLATIONS, OTHER_LANGUAGES, SPOT_ON_CHANNEL_URL } from "./translations";
import { bmwSteps, CAMPAIGN_CLOSING, GREETING_MENU, type PresetStep } from "./spoton-campaigns";
import { shareACokeSteps, SHARE_A_COKE_CAMPAIGN } from "./share-a-coke";
import { outsuranceSteps } from "./outsurance";

const MESSAGE_STEPS = new Set(["send_message", "ask_question", "send_buttons", "send_list"]);

function walk(steps: PresetStep[], out: PresetStep[] = []): PresetStep[] {
  for (const s of steps) {
    out.push(s);
    walk(s.branches?.yes ?? [], out);
    walk(s.branches?.no ?? [], out);
  }
  return out;
}

describe("every customer message follows the chosen language", () => {
  const all = [
    ["Share a Coke", shareACokeSteps("c")],
    ["OUTsurance", outsuranceSteps("c")],
    ["BMW", bmwSteps("c")],
  ] as const;

  it.each(all)("%s: every message and retry has all four other languages", (_name, steps) => {
    for (const step of walk([...steps])) {
      const cfg = step.step_config as Record<string, unknown> & { translations?: Record<string, Record<string, string>> };
      const needs = MESSAGE_STEPS.has(step.step_type) || cfg.retry_text !== undefined;
      if (!needs) continue;
      for (const code of OTHER_LANGUAGES) {
        expect(cfg.translations?.[code], `${step.step_type} has no ${code}`).toBeTruthy();
      }
    }
  });

  it.each(all)("%s: the closing is translated, with the channel link in every language", (_name, steps) => {
    const closings = walk([...steps]).filter((s) => s.step_config.text === CAMPAIGN_CLOSING);
    expect(closings.length).toBeGreaterThan(0);
    for (const { step_config } of closings) {
      for (const code of OTHER_LANGUAGES) {
        const sent = localizeStepConfig(step_config, code) as { text: string };
        expect(sent.text).toBe(CLOSING_TRANSLATIONS[code]);
        expect(sent.text).toContain(SPOT_ON_CHANNEL_URL);
        expect(sent.text).toContain("SPOT ON");
      }
      expect((localizeStepConfig(step_config, "en") as { text: string }).text).toBe(CAMPAIGN_CLOSING);
    }
  });

  it("keeps {{vars}} placeholders in translated text", () => {
    const callback = outsuranceSteps("c").find((s) => String(s.step_config.text ?? "").startsWith("Thanks {{"))!;
    for (const code of OTHER_LANGUAGES) {
      expect((localizeStepConfig(callback.step_config, code) as { text: string }).text).toContain("{{vars.customer_name}}");
    }
  });

  it("sends the duplicate and not-open replies in the contact's language", () => {
    const settings = SHARE_A_COKE_CAMPAIGN.settings;
    expect(localizedCampaignMessage(settings, "duplicate_message", "zu")).toMatch(/^Usuyingenele/);
    expect(localizedCampaignMessage(settings, "closed_message", "af")).toMatch(/^Dankie/);
    expect(localizedCampaignMessage(settings, "duplicate_message", "en")).toBe(settings.duplicate_message);
    expect(localizedCampaignMessage(settings, "duplicate_message", null)).toBe(settings.duplicate_message);
    // A translation alone never switches a reply on.
    expect(localizedCampaignMessage({ translations: { zu: { closed_message: "x" } } }, "closed_message", "zu")).toBeNull();
  });

  it("greets back in every language", () => {
    for (const word of ["hi", "hallo", "sawubona", "molo", "dumela"]) {
      expect(GREETING_MENU.keywords).toContain(word);
    }
  });
});

import { describe, expect, it } from "vitest";
import { closingStepConfig } from "./translations";
import {
  BMW_FIELDS,
  CAMPAIGN_CLOSING,
  CAMPAIGN_FLOWS,
  UNIVERSAL_WELCOME_BODY,
  UNIVERSAL_WELCOME_BODY_TRANSLATIONS,
  UNIVERSAL_WELCOME_BUTTONS,
  LANGUAGE_PICKER,
  PICKER_LANGUAGES,
  bmwSteps,
  changeLanguageSteps,
  changeLanguageTriggerConfig,
  greetingMenuSteps,
  greetingMenuTriggerConfig,
  languageChosenSteps,
  languageChosenTriggerConfig,
  universalWelcomeSteps,
  bmwTriggerConfig,
  type PresetStep,
} from "./spoton-campaigns";
import { OUTSURANCE_MESSAGES, OUTSURANCE_NAME_VAR, outsuranceTriggerConfig } from "./outsurance";
import { shareACokeTriggerConfig } from "./share-a-coke";
import { validateStepsForActivation, validateTriggerForActivation } from "@/lib/automations/validate";
import { keywordTextMatches } from "@/lib/automations/keyword-match";
import { validateFlowForActivation } from "@/lib/flows/validate";
import { LANGUAGES, localizeStepConfig, normalizeLanguage } from "@/lib/automations/language";

const CAMPAIGN = "camp-bmw";
const steps = bmwSteps(CAMPAIGN);

/** Every path from the root to a leaf, as step lists. */
function paths(tree: PresetStep[], prefix: PresetStep[] = []): PresetStep[][] {
  const out: PresetStep[][] = [];
  for (let i = 0; i < tree.length; i++) {
    const s = tree[i];
    if (s.branches) {
      const before = [...prefix, ...tree.slice(0, i + 1)];
      for (const b of [s.branches.yes ?? [], s.branches.no ?? []]) out.push(...paths(b, before));
      return out;
    }
  }
  return [[...prefix, ...tree]];
}

describe("standard closing", () => {
  it("is the exact SPOT ON channel message, and OUTsurance uses the same text", () => {
    expect(CAMPAIGN_CLOSING).toBe(
      "Thanks for entering! 🎉\nWant to stay up to date with more competitions, news and opportunities?\nJoin the SPOT ON channel: https://whatsapp.com/channel/0029VbCkl4K3mFYD5DXE8g1r",
    );
    expect(OUTSURANCE_MESSAGES.closing).toBe(CAMPAIGN_CLOSING);
  });
});

describe("BMW test-drive automation", () => {
  it("passes the activation checks the API runs", () => {
    expect(validateTriggerForActivation("keyword_match", bmwTriggerConfig(CAMPAIGN))).toEqual([]);
    expect(validateStepsForActivation(steps)).toEqual([]);
  });

  it("fires on BMWTEST2026 or BMW as the message or its first word only", () => {
    const t = bmwTriggerConfig(CAMPAIGN);
    for (const yes of ["BMWTEST2026", "bmw", "BMW please"]) expect(keywordTextMatches(t, yes)).toBe(true);
    for (const no of ["my BMW broke", "BMWX5"]) expect(keywordTextMatches(t, no)).toBe(false);
  });

  it("adds the entry first", () => {
    expect(steps[0]).toEqual({ step_type: "campaign_add_entry", step_config: { campaign_id: CAMPAIGN } });
  });

  it("every path completes the entry and ends with the closing", () => {
    const all = paths(steps);
    expect(all).toHaveLength(3);
    for (const p of all) {
      expect(p.at(-2)).toEqual({ step_type: "campaign_set_status", step_config: { campaign_id: CAMPAIGN, status: "completed" } });
      expect(p.at(-1)).toEqual({ step_type: "send_message", step_config: closingStepConfig(CAMPAIGN_CLOSING) });
    }
  });

  it("records every value it writes in a defined campaign field", () => {
    const keys = new Set(BMW_FIELDS.map((f) => f.key));
    const written = paths(steps)
      .flat()
      .filter((s) => s.step_type === "campaign_set_field")
      .map((s) => String(s.step_config.field_key));
    for (const k of written) expect(keys.has(k)).toBe(true);
  });
});

describe("campaign flows", () => {
  it.each(CAMPAIGN_FLOWS.map((f) => [f.name, f] as const))("%s passes flow activation checks", (_name, flow) => {
    const errors = validateFlowForActivation(flow, flow.nodes).filter((i) => i.severity === "error");
    expect(errors).toEqual([]);
  });

  it("are manual-trigger, so they can't intercept a campaign keyword", () => {
    for (const f of CAMPAIGN_FLOWS) expect(f.trigger_type).toBe("manual");
  });

  it("every flow sends the closing as its last message", () => {
    for (const f of CAMPAIGN_FLOWS) {
      const closing = f.nodes.find((n) => n.node_key === "closing")!;
      expect(closing.config.text).toBe(CAMPAIGN_CLOSING);
      const next = f.nodes.find((n) => n.node_key === closing.config.next_node_key)!;
      expect(["end", "handoff"]).toContain(next.node_type);
    }
  });
});

describe("OUTsurance flow", () => {
  it("asks only for their name, then sends the same callback message as the automation", () => {
    const flow = CAMPAIGN_FLOWS.find((f) => f.campaign_code === "OUTSURANCE")!;
    const asks = flow.nodes.filter((n) => n.node_type === "collect_input");
    expect(asks.map((n) => n.config.var_key)).toEqual([OUTSURANCE_NAME_VAR]);
    expect(flow.nodes.find((n) => n.node_key === "callback")!.config.text).toBe(OUTSURANCE_MESSAGES.callback);
  });
});

describe("Universal Welcome + language choice", () => {
  const welcome = universalWelcomeSteps("tag-welcomed");
  const chosen = languageChosenSteps("tag-welcomed", "tag-lang");
  const change = changeLanguageSteps();
  const greeting = greetingMenuSteps("tag-welcomed", "tag-lang");
  // Live trigger configs of the campaign automations the buttons point at.
  const triggers = {
    SAVE: outsuranceTriggerConfig("camp-o"),
    SHARE: shareACokeTriggerConfig("camp-c"),
    BMW: bmwTriggerConfig("camp-b"),
  };
  const allSteps = (steps: PresetStep[]): PresetStep[] =>
    steps.flatMap((s) => [s, ...allSteps(s.branches?.yes ?? []), ...allSteps(s.branches?.no ?? [])]);

  it("all four pass the activation checks", () => {
    expect(validateTriggerForActivation("new_message_received", {})).toEqual([]);
    expect(validateTriggerForActivation("interactive_reply", languageChosenTriggerConfig())).toEqual([]);
    expect(validateTriggerForActivation("keyword_match", changeLanguageTriggerConfig())).toEqual([]);
    expect(validateStepsForActivation(welcome)).toEqual([]);
    expect(validateStepsForActivation(chosen)).toEqual([]);
    expect(validateStepsForActivation(change)).toEqual([]);
    expect(validateTriggerForActivation("keyword_match", greetingMenuTriggerConfig())).toEqual([]);
    expect(validateStepsForActivation(greeting)).toEqual([]);
  });

  it("never waits for a reply, so a typed keyword is never swallowed", () => {
    for (const s of allSteps([...welcome, ...chosen, ...change, ...greeting])) {
      expect(s.step_config).not.toHaveProperty("wait_for_reply");
      expect(s.step_type).not.toBe("ask_question");
    }
  });

  it("welcome asks for a language once per contact", () => {
    const cond = welcome[0];
    expect(cond.step_config).toEqual({ subject: "tag_presence", operand: "tag-welcomed" });
    expect(cond.branches!.yes!.map((s) => s.step_type)).toEqual(["end"]);
    expect(cond.branches!.no!.map((s) => s.step_type)).toEqual(["send_list", "add_tag"]);
  });

  it("offers the same languages the engine understands, and every row resolves", () => {
    expect(PICKER_LANGUAGES).toEqual(LANGUAGES.map(({ code, name }) => ({ code, name })));
    const rows = LANGUAGE_PICKER.sections.flatMap((s) => s.rows);
    expect(rows.map((r) => r.id)).toEqual(languageChosenTriggerConfig().reply_ids);
    for (const r of rows) {
      expect(normalizeLanguage(r.title)).toBe(r.id.replace("lang_", ""));
      expect(r.title.length).toBeLessThanOrEqual(24);
    }
  });

  it("a tapped language is saved, then the menu goes out in that language", () => {
    expect(chosen.map((s) => s.step_type)).toEqual(["set_language", "add_tag", "add_tag", "send_buttons"]);
    expect(chosen[0].step_config.value).toBe("{{message.text}}");
    expect(chosen[2].step_config.tag_id).toBe("tag-lang");
    const menu = chosen[3].step_config;
    for (const [code, body] of Object.entries(UNIVERSAL_WELCOME_BODY_TRANSLATIONS)) {
      const sent = localizeStepConfig(menu, code) as Record<string, unknown>;
      expect(sent.body).toBe(body);
      expect(sent.buttons).toEqual(menu.buttons);
      expect(sent).not.toHaveProperty("translations");
    }
    expect((localizeStepConfig(menu, "en") as Record<string, unknown>).body).toBe(UNIVERSAL_WELCOME_BODY);
  });

  it("hi / hello: the language list until one is chosen, then the menu", () => {
    const cond = greeting[0];
    expect(cond.step_config).toEqual({ subject: "tag_presence", operand: "tag-lang" });
    expect(cond.branches!.yes!.map((s) => s.step_type)).toEqual(["send_buttons", "add_tag"]);
    expect(cond.branches!.yes![0]).toEqual(chosen[3]);
    expect(cond.branches!.no!.map((s) => s.step_type)).toEqual(["send_list", "add_tag"]);
    expect(cond.branches!.no![0]).toEqual(welcome[0].branches!.no![0]);
    const t = greetingMenuTriggerConfig();
    for (const yes of ["Hi", "hello there", "HALLO", "menu"]) expect(keywordTextMatches(t, yes)).toBe(true);
    for (const no of ["his", "this is great", "SAVE", "isiZulu"]) expect(keywordTextMatches(t, no)).toBe(false);
  });

  it("change-language keywords don't collide with a campaign keyword", () => {
    for (const k of changeLanguageTriggerConfig().keywords) {
      for (const trigger of Object.values(triggers)) expect(keywordTextMatches(trigger, k)).toBe(false);
    }
  });

  it("each menu button fires its own campaign's automation and no other", () => {
    for (const b of UNIVERSAL_WELCOME_BUTTONS) {
      expect(b.title.length).toBeLessThanOrEqual(20);
      for (const [keyword, trigger] of Object.entries(triggers)) {
        expect(keywordTextMatches(trigger, b.title)).toBe(keyword === b.keyword);
      }
    }
  });

  it("has no dead instructions or campaign-entry claims", () => {
    expect(UNIVERSAL_WELCOME_BODY).not.toMatch(/START|officially in|Red Cherry/);
  });
});

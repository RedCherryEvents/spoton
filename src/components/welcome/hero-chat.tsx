import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import styles from "./hero-chat.module.css";

type Bubble =
  | { kind: "in"; text: string; time: string; buttons?: string[] }
  | { kind: "out"; text: string; time: string; tapped?: boolean };

// Seconds between one bubble appearing and the next.
const STAGGER = 0.45;
const FIRST_DELAY = 0.35;

/**
 * Landing-page hero photo with WhatsApp chats around her: she enters the
 * live campaigns (Share a Coke, OUTsurance, BMW Test Drive) and SPOT ON
 * replies. From `lg` the two chat stacks sit over the photo's grey
 * backdrop on either side of her; below that they flow under the photo.
 */
export async function HeroChat() {
  const t = await getTranslations("WelcomePage");

  const left: Bubble[] = [
    {
      kind: "in",
      text: t("chatMenu"),
      time: "09:41",
      buttons: [t("chatMenuSave"), t("chatMenuShare"), t("chatMenuBmw")],
    },
    { kind: "out", text: t("chatShareSend"), time: "09:41" },
    { kind: "in", text: t("chatShareReply"), time: "09:41" },
    { kind: "in", text: t("chatThanks"), time: "09:42" },
  ];
  const right: Bubble[] = [
    { kind: "out", text: t("chatMenuSave"), time: "09:43", tapped: true },
    { kind: "in", text: t("chatSaveReply"), time: "09:43" },
    { kind: "out", text: t("chatMenuBmw"), time: "09:44", tapped: true },
    { kind: "in", text: t("chatBmwReply"), time: "09:44" },
  ];

  return (
    <figure className="relative mt-14 w-full">
      <div className={cn(styles.photo, "overflow-hidden rounded-3xl")}>
        {/* Plain <img>, like BrandLogo: the JPEG is pre-compressed, and
            next/image's dev cache on the ExFAT drive serves macOS `._`
            sidecar files instead of the image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/hero-woman.jpg"
          alt={t("heroPhotoAlt")}
          width={2000}
          height={1333}
          fetchPriority="high"
          decoding="async"
          className="aspect-[4/5] w-full object-cover sm:aspect-[3/2]"
        />
      </div>

      <figcaption className="sr-only">{t("chatCaption")}</figcaption>

      <div className="mt-6 grid gap-2.5 sm:grid-cols-2 sm:gap-6 lg:contents">
        <ChatStack
          bubbles={left}
          startIndex={0}
          sender={t("brand")}
          className="lg:absolute lg:inset-y-[5%] lg:left-[3%] lg:w-[25%] lg:justify-center"
        />
        <ChatStack
          bubbles={right}
          startIndex={left.length}
          sender={t("brand")}
          alt
          className="lg:absolute lg:inset-y-[5%] lg:right-[3%] lg:w-[25%] lg:justify-center"
        />
      </div>
    </figure>
  );
}

function ChatStack({
  bubbles,
  startIndex,
  sender,
  alt = false,
  className,
}: {
  bubbles: Bubble[];
  startIndex: number;
  sender: string;
  alt?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        styles.stack,
        alt && styles.stackAlt,
        "flex flex-col gap-2.5 px-2 sm:px-0",
        className,
      )}
    >
      {bubbles.map((bubble, i) => (
        <ChatBubble
          key={i}
          bubble={bubble}
          sender={sender}
          delay={FIRST_DELAY + (startIndex + i) * STAGGER}
        />
      ))}
    </div>
  );
}

function ChatBubble({
  bubble,
  sender,
  delay,
}: {
  bubble: Bubble;
  sender: string;
  delay: number;
}) {
  const meta = (
    <span className={styles.meta}>
      {bubble.time}
      {bubble.kind === "out" ? <ReadTicks /> : null}
    </span>
  );

  if (bubble.kind === "out") {
    return (
      <div
        className={cn(styles.bubble, styles.outgoing)}
        style={{ animationDelay: `${delay}s` }}
      >
        {bubble.tapped ? (
          <span className={styles.tapped}>
            <ReplyIcon />
            {bubble.text}
          </span>
        ) : (
          bubble.text
        )}
        {meta}
      </div>
    );
  }

  return (
    <div
      className={cn(styles.bubble, styles.incoming)}
      style={{ animationDelay: `${delay}s` }}
    >
      <span className={styles.sender}>{sender}</span>
      {bubble.text}
      {meta}
      {bubble.buttons ? (
        <span className={styles.buttons}>
          {bubble.buttons.map((label) => (
            <span key={label} className={styles.button}>
              {label}
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

function ReadTicks() {
  return (
    <svg
      className={styles.ticks}
      width="16"
      height="11"
      viewBox="0 0 16 11"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M1 6l3 3 6-7M6 9l1 1 7-8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ReplyIcon() {
  return (
    <svg
      className={styles.tappedIcon}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

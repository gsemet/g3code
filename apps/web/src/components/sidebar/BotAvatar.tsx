import type { ReactNode } from "react";

import type { BotAvatar as BotAvatarValue, BotAvatarFace } from "../../botThreadStore";
import { cn } from "~/lib/utils";
import { projectIconColorClassName } from "../../projectIconColors";

const INK = "var(--color-neutral-800)";
const LIGHT = "var(--color-white)";

const eyes = (y: number, fill = INK) => (
  <>
    <ellipse cx="19" cy={y} rx="2" ry="3" fill={fill} />
    <ellipse cx="29" cy={y} rx="2" ry="3" fill={fill} />
  </>
);
const stroke = {
  fill: "none",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};
const smile = (y: number) => (
  <path d={`M21 ${y}q3 2.6 6 0`} stroke={INK} strokeWidth="1.6" {...stroke} />
);

/** Clothes take the bot's color; skin and hair belong to the face. */
function human(skin: string, back: ReactNode, front: ReactNode): ReactNode {
  return (
    <>
      {back}
      <path d="M7 45c0-8 7-12 17-12s17 4 17 12z" fill="currentColor" />
      <path d="M20 29h8v6a4 4 0 0 1-8 0z" fill={skin} />
      <circle cx="24" cy="21" r="10.5" fill={skin} />
      <ellipse cx="20" cy="21.5" rx="1.4" ry="2" fill={INK} />
      <ellipse cx="28" cy="21.5" rx="1.4" ry="2" fill={INK} />
      <path d="M21.5 26q2.5 2 5 0" stroke={INK} strokeWidth="1.4" {...stroke} />
      {front}
    </>
  );
}

const FACES: Record<BotAvatarFace, ReactNode> = {
  "robot-classic": (
    <g fill="currentColor">
      <path d="M24 12V6" stroke="currentColor" strokeWidth="2.5" {...stroke} />
      <circle cx="24" cy="5.5" r="3" />
      <rect x="3" y="21" width="5" height="11" rx="2.5" />
      <rect x="40" y="21" width="5" height="11" rx="2.5" />
      <rect x="8" y="11" width="32" height="31" rx="9" />
      {eyes(24)}
      {smile(32)}
    </g>
  ),
  "robot-dome": (
    <g fill="currentColor">
      <path d="M6 42V25a18 18 0 0 1 36 0v17a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" />
      <rect x="11" y="20" width="26" height="13" rx="6.5" fill={INK} />
      {eyes(26.5, LIGHT)}
    </g>
  ),
  "robot-screen": (
    <g fill="currentColor">
      <path d="M17 5l5 6M31 5l-5 6" stroke="currentColor" strokeWidth="2.5" {...stroke} />
      <rect x="4" y="10" width="40" height="29" rx="6" />
      <path d="M17 39h14l2 5H15z" />
      <rect x="9" y="15" width="30" height="19" rx="3" fill={INK} />
      <path d="M15 25q3-4 6 0M27 25q3-4 6 0" stroke={LIGHT} strokeWidth="2" {...stroke} />
    </g>
  ),
  "robot-lens": (
    <g fill="currentColor">
      <circle cx="24" cy="25" r="19" />
      <rect x="21" y="2" width="6" height="6" rx="2" />
      <circle cx="24" cy="24" r="10" fill={LIGHT} />
      <circle cx="24" cy="24" r="5.5" fill={INK} />
      <circle cx="26" cy="22" r="1.8" fill={LIGHT} />
    </g>
  ),
  "robot-box": (
    <g fill="currentColor">
      <path d="M15 12V5M33 12V5" stroke="currentColor" strokeWidth="2.5" {...stroke} />
      <circle cx="15" cy="5" r="2.5" />
      <circle cx="33" cy="5" r="2.5" />
      <rect x="6" y="11" width="36" height="32" rx="4" />
      <circle cx="17" cy="23" r="4.5" fill={LIGHT} />
      <circle cx="31" cy="23" r="4.5" fill={LIGHT} />
      <circle cx="17" cy="23" r="2" fill={INK} />
      <circle cx="31" cy="23" r="2" fill={INK} />
      <rect x="15" y="32" width="18" height="6" rx="1.5" fill={INK} />
      <path d="M21 32v6M27 32v6" stroke="currentColor" strokeWidth="1.5" />
    </g>
  ),
  "robot-visor": (
    <g fill="currentColor">
      <rect x="10" y="4" width="28" height="40" rx="14" />
      <rect x="4" y="19" width="40" height="11" rx="5.5" />
      <rect x="8" y="17" width="32" height="13" rx="6.5" fill={INK} />
      <rect x="15" y="22" width="6" height="3" rx="1.5" fill={LIGHT} />
      <rect x="27" y="22" width="6" height="3" rx="1.5" fill={LIGHT} />
      {smile(36)}
    </g>
  ),
  "human-short": human(
    "var(--color-orange-200)",
    null,
    <path
      d="M13 20c-1-9 5-14 12-14 8 0 12 6 10 14-2-4-5-6-9-6-5 0-9 1-13 6z"
      fill="var(--color-amber-900)"
    />,
  ),
  "human-long": human(
    "var(--color-orange-300)",
    <path d="M11 37V20a13 13 0 0 1 26 0v17z" fill="var(--color-stone-800)" />,
    <path
      d="M13 20c0-8 5-12 11-12s11 4 11 12c-5-1-9-3-12-6-2 3-6 5-10 6z"
      fill="var(--color-stone-800)"
    />,
  ),
  "human-bun": human(
    "var(--color-orange-100)",
    <circle cx="24" cy="6.5" r="5" fill="var(--color-orange-700)" />,
    <path
      d="M13 20c0-8 5-11 11-11s11 3 11 11c-3-4-7-6-11-6s-8 2-11 6z"
      fill="var(--color-orange-700)"
    />,
  ),
  "human-curly": human(
    "var(--color-amber-800)",
    <g fill="var(--color-stone-900)">
      <circle cx="14" cy="16" r="6.5" />
      <circle cx="34" cy="16" r="6.5" />
      <circle cx="19" cy="10" r="6.5" />
      <circle cx="29" cy="10" r="6.5" />
    </g>,
    <path
      d="M14 18c2-5 6-6 10-6s8 1 10 6c-3-2-6-3-10-3s-7 1-10 3z"
      fill="var(--color-stone-900)"
    />,
  ),
  "human-beard": human(
    "var(--color-orange-300)",
    null,
    <>
      <path
        d="M13.5 21c0 9 4 13 10.5 13s10.5-4 10.5-13c-2 3-4 3.5-5 3.5-3-1.5-8-1.5-11 0-1 0-3-.5-5-3.5z"
        fill="var(--color-stone-700)"
      />
      <path d="M21.5 27.5q2.5 1.5 5 0" stroke={LIGHT} strokeWidth="1.4" {...stroke} />
    </>,
  ),
  "human-scarf": human(
    "var(--color-orange-200)",
    <path d="M10 38V21a14 14 0 0 1 28 0v17z" fill="currentColor" />,
    <path d="M12 23C11 13 16 7 24 7s13 6 12 16c-1-7-5-11-12-11s-11 4-12 11z" fill="currentColor" />,
  ),
};

/** A person or a robot, drawn in the bot's color. */
export function BotAvatar(props: { avatar: BotAvatarValue; className?: string | undefined }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden
      className={cn("shrink-0", projectIconColorClassName(props.avatar.color), props.className)}
    >
      {FACES[props.avatar.face]}
    </svg>
  );
}

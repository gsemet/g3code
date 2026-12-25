import { arrayMove } from "@dnd-kit/sortable";
import { ProjectIconColor } from "@t3tools/contracts/project";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import { pinnedThreadIconMenuState } from "./pinnedThreadStyleStore";
import { PROJECT_ICON_COLORS } from "./projectIconColors";

// Threads shown as bots, kept on this device: the server the app installed never learns of it. To
// that server a bot is a pinned thread, so auto-settle leaves it alone and other clients pin it.
const BOT_THREADS_STORAGE_KEY = "t3code:bot-threads:v1";

export const BOT_AVATAR_FACES = [
  "robot-classic",
  "robot-dome",
  "robot-screen",
  "robot-lens",
  "robot-box",
  "robot-visor",
  "human-short",
  "human-long",
  "human-bun",
  "human-curly",
  "human-beard",
  "human-scarf",
] as const;
export type BotAvatarFace = (typeof BOT_AVATAR_FACES)[number];

const BotAvatar = Schema.Struct({
  face: Schema.Literals(BOT_AVATAR_FACES),
  color: ProjectIconColor,
});
export type BotAvatar = typeof BotAvatar.Type;

interface BotThreadState {
  readonly enabled: boolean;
  /** Avatars by thread key, in the order they show: a new bot comes last. */
  readonly bots: Readonly<Record<string, BotAvatar>>;
}

const isAvatar = Schema.is(BotAvatar);
const ROBOT_FACES = BOT_AVATAR_FACES.filter((face) => face.startsWith("robot-"));

export const useBotThreadStore = create<BotThreadState>()(
  persist((): BotThreadState => ({ enabled: true, bots: {} }), {
    name: BOT_THREADS_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    // Drops each invalid value alone, so one bad avatar cannot reset the rest.
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<BotThreadState>;
      return {
        ...current,
        enabled: stored.enabled !== false,
        bots: Object.fromEntries(
          Object.entries(stored.bots ?? {}).filter(([, avatar]) => isAvatar(avatar)),
        ),
      };
    },
  }),
);

const NO_BOTS: BotThreadState["bots"] = {};

/** Keys of the threads shown as bots, in their order; none while bots are turned off. */
export function useBotThreadKeys(): ReadonlyArray<string> {
  return Object.keys(useBotThreadStore((state) => (state.enabled ? state.bots : NO_BOTS)));
}

export function setBotThreadsEnabled(enabled: boolean): void {
  useBotThreadStore.setState({ enabled });
}

export function setBotAvatar(threadKey: string, avatar: BotAvatar): void {
  useBotThreadStore.setState((state) => ({ bots: { ...state.bots, [threadKey]: avatar } }));
}

/** Puts a bot in the place of another one. Bots of other realms keep their order. */
export function moveBot(threadKey: string, overThreadKey: string): void {
  useBotThreadStore.setState((state) => {
    const entries = Object.entries(state.bots);
    const from = entries.findIndex(([key]) => key === threadKey);
    const to = entries.findIndex(([key]) => key === overThreadKey);
    if (from === -1 || to === -1 || from === to) return state;
    return { bots: Object.fromEntries(arrayMove(entries, from, to)) };
  });
}

/** Marks a pinned thread as a bot. A new one gets a robot and a color of its own. */
export function markThreadAsBot(threadKey: string): void {
  if (useBotThreadStore.getState().bots[threadKey] !== undefined) return;
  let hash = 0;
  for (const char of threadKey) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  setBotAvatar(threadKey, {
    face: ROBOT_FACES[hash % ROBOT_FACES.length]!,
    // Gray, the first color, reads as a disabled bot.
    color: PROJECT_ICON_COLORS[1 + (hash % (PROJECT_ICON_COLORS.length - 1))]!.value,
  });
}

/** The thread stays pinned, and moves to the pinned threads. */
export function unmarkBotThread(threadKey: string): void {
  useBotThreadStore.setState((state) => {
    if (state.bots[threadKey] === undefined) return state;
    const { [threadKey]: _removed, ...bots } = state.bots;
    return { bots };
  });
}

/** What the thread menu offers for a thread's icon: a bot has an avatar in place of it. */
export function pinnedStyleMenuState(threadKey: string, pinned: boolean) {
  const { enabled, bots } = useBotThreadStore.getState();
  const isBot = enabled && pinned && bots[threadKey] !== undefined;
  return {
    isBot: enabled ? isBot : undefined,
    pinnedIcon: isBot ? undefined : pinnedThreadIconMenuState(threadKey, pinned),
  };
}

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === BOT_THREADS_STORAGE_KEY) void useBotThreadStore.persist.rehydrate();
  });
}

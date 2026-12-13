import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

// The pastel color of each thread group, kept on this device like the other fork settings.
const THREAD_GROUP_COLOR_STORAGE_KEY = "t3code:thread-group-colors:v1";

export const THREAD_GROUP_COLORS = [
  "rose",
  "orange",
  "amber",
  "lime",
  "emerald",
  "sky",
  "violet",
  "fuchsia",
] as const;
export type ThreadGroupColor = (typeof THREAD_GROUP_COLORS)[number];

interface ThreadGroupColorState {
  readonly enabled: boolean;
  /** By group id, which a group keeps across machines and renames. */
  readonly colors: Readonly<Record<string, ThreadGroupColor>>;
}

const DEFAULT_STATE: ThreadGroupColorState = { enabled: false, colors: {} };

const isColor = (value: unknown): value is ThreadGroupColor =>
  THREAD_GROUP_COLORS.some((color) => color === value);

export const useThreadGroupColorStore = create<ThreadGroupColorState>()(
  persist(() => DEFAULT_STATE, {
    name: THREAD_GROUP_COLOR_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<ThreadGroupColorState>;
      return {
        ...current,
        enabled: stored.enabled === true,
        colors: Object.fromEntries(
          Object.entries(stored.colors ?? {}).filter(([, color]) => isColor(color)),
        ),
      };
    },
  }),
);

export function setThreadGroupColorsEnabled(enabled: boolean): void {
  useThreadGroupColorStore.setState({ enabled });
}

/** Anything but a palette color returns the group to the theme. */
export function setThreadGroupColor(groupId: string, color: unknown): void {
  useThreadGroupColorStore.setState((state) => {
    const { [groupId]: _previous, ...others } = state.colors;
    return { colors: isColor(color) ? { ...others, [groupId]: color } : others };
  });
}

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === THREAD_GROUP_COLOR_STORAGE_KEY) {
      void useThreadGroupColorStore.persist.rehydrate();
    }
  });
}

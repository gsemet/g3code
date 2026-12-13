import { ProjectIconOverride } from "@t3tools/contracts/project";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

// How pinned threads look, kept on this device: the server the app installed never learns of it.
const PINNED_THREAD_STYLE_STORAGE_KEY = "t3code:pinned-thread-style:v1";

interface PinnedThreadStyleState {
  readonly enabled: boolean;
  readonly largeIcon: boolean;
  /** Icons chosen per thread key. Unpinning keeps one, so pinning again brings it back. */
  readonly icons: Readonly<Record<string, ProjectIconOverride>>;
}

const DEFAULT_STATE: PinnedThreadStyleState = { enabled: false, largeIcon: false, icons: {} };

const isIcon = Schema.is(ProjectIconOverride);

export const usePinnedThreadStyleStore = create<PinnedThreadStyleState>()(
  persist(() => DEFAULT_STATE, {
    name: PINNED_THREAD_STYLE_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    // Drops each invalid value alone, so one bad icon cannot reset the rest.
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<PinnedThreadStyleState>;
      return {
        ...current,
        enabled: stored.enabled === true,
        largeIcon: stored.largeIcon === true,
        icons: Object.fromEntries(
          Object.entries(stored.icons ?? {}).filter(([, icon]) => isIcon(icon)),
        ),
      };
    },
  }),
);

export function setPinnedThreadStyle(
  patch: Partial<Pick<PinnedThreadStyleState, "enabled" | "largeIcon">>,
): void {
  usePinnedThreadStyleStore.setState(patch);
}

/** `null` returns the thread to its project's icon. */
export function setPinnedThreadIcon(threadKey: string, icon: ProjectIconOverride | null): void {
  usePinnedThreadStyleStore.setState((state) => {
    const { [threadKey]: _previous, ...others } = state.icons;
    return { icons: icon === null ? others : { ...others, [threadKey]: icon } };
  });
}

/** What the thread menu offers: nothing unless this pinned thread can take its own icon. */
export function pinnedThreadIconMenuState(
  threadKey: string,
  pinned: boolean,
): { readonly custom: boolean } | undefined {
  const { enabled, icons } = usePinnedThreadStyleStore.getState();
  return enabled && pinned ? { custom: icons[threadKey] !== undefined } : undefined;
}

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === PINNED_THREAD_STYLE_STORAGE_KEY) {
      void usePinnedThreadStyleStore.persist.rehydrate();
    }
  });
}

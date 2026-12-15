import type {
  PreviewAppearancePreference,
  PreviewSessionSnapshot,
  PreviewViewportSetting,
  PreviewZoomFactor,
} from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

// Browser tabs pinned per thread, kept on this device (and mirrored by the G3code data server).
const PINNED_BROWSER_STORAGE_KEY = "t3code:pinned-browsers:v1";

export interface PinnedBrowser {
  /** Live tab id; rebound each time the tab is reopened after a restart. */
  readonly tabId: string;
  readonly url: string;
  readonly profileId?: string;
  readonly viewport?: PreviewViewportSetting;
  readonly zoomFactor?: PreviewZoomFactor;
  readonly colorScheme?: PreviewAppearancePreference;
  /** Position among the thread's right panel tabs. */
  readonly index: number;
}

interface PinnedBrowserState {
  readonly byThreadKey: Readonly<Record<string, readonly PinnedBrowser[]>>;
}

export const usePinnedBrowserStore = create<PinnedBrowserState>()(
  persist(() => ({ byThreadKey: {} }), {
    name: PINNED_BROWSER_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<PinnedBrowserState>;
      const entries = Object.entries(stored.byThreadKey ?? {}).flatMap(([key, list]) => {
        const valid = (Array.isArray(list) ? list : []).filter(
          (pin) => typeof pin?.tabId === "string" && typeof pin.url === "string",
        );
        return valid.length > 0 ? [[key, valid] as const] : [];
      });
      return { ...current, byThreadKey: Object.fromEntries(entries) };
    },
  }),
);

const sameTab = (pin: PinnedBrowser, tabId: string) => pin.tabId === tabId;

function updateThread(
  threadKey: string,
  update: (list: readonly PinnedBrowser[]) => readonly PinnedBrowser[],
): void {
  usePinnedBrowserStore.setState((state) => {
    const current = state.byThreadKey[threadKey] ?? [];
    const next = update(current);
    if (next === current) return state;
    const { [threadKey]: _previous, ...others } = state.byThreadKey;
    return { byThreadKey: next.length === 0 ? others : { ...others, [threadKey]: next } };
  });
}

export function isBrowserTabPinned(state: PinnedBrowserState, tabId: string): boolean {
  return Object.values(state.byThreadKey).some((list) => list.some((pin) => sameTab(pin, tabId)));
}

export function pinBrowserTab(
  threadKey: string,
  session: PreviewSessionSnapshot,
  index: number,
): void {
  if (session.navStatus._tag === "Idle") return;
  const pin: PinnedBrowser = {
    tabId: session.tabId,
    url: session.navStatus.url,
    index,
    ...(session.profileId === undefined ? {} : { profileId: session.profileId }),
    ...(session.viewport === undefined ? {} : { viewport: session.viewport }),
    ...(session.zoomFactor === undefined ? {} : { zoomFactor: session.zoomFactor }),
    ...(session.colorScheme === undefined ? {} : { colorScheme: session.colorScheme }),
  };
  updateThread(threadKey, (list) => [...list.filter((entry) => !sameTab(entry, pin.tabId)), pin]);
}

export function unpinBrowserTab(threadKey: string, tabId: string): void {
  updateThread(threadKey, (list) =>
    list.some((pin) => sameTab(pin, tabId)) ? list.filter((pin) => !sameTab(pin, tabId)) : list,
  );
}

export function patchPinnedBrowser(
  threadKey: string,
  tabId: string,
  patch: Partial<Pick<PinnedBrowser, "url" | "index" | "tabId">>,
): void {
  updateThread(threadKey, (list) => {
    const found = list.find((pin) => sameTab(pin, tabId));
    if (!found) return list;
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
      (key) => patch[key] !== found[key],
    );
    return changed ? list.map((pin) => (pin === found ? { ...pin, ...patch } : pin)) : list;
  });
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === PINNED_BROWSER_STORAGE_KEY) {
      void usePinnedBrowserStore.persist.rehydrate();
    }
  });
}

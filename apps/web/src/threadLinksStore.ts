import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  defaultThreadLinkName,
  isThreadLinkUrl,
  THREAD_LINKS_MAX_PER_THREAD,
  type ThreadLink,
} from "./lib/threadResources";
import { resolveStorage } from "./lib/storage";

// Links attached to a conversation, kept on this device beside the server's data: the server
// stays the one the app installed, and never learns about them.
const THREAD_LINKS_STORAGE_KEY = "t3code:thread-links:v1";

const isLink = (value: unknown): value is ThreadLink =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as ThreadLink).url === "string" &&
  isThreadLinkUrl((value as ThreadLink).url) &&
  typeof (value as ThreadLink).name === "string" &&
  typeof (value as ThreadLink).addedAt === "string";

interface ThreadLinksState {
  readonly enabled: boolean;
  readonly linksByThread: Readonly<Record<string, ReadonlyArray<ThreadLink>>>;
}

export const useThreadLinksStore = create<ThreadLinksState>()(
  persist((): ThreadLinksState => ({ enabled: false, linksByThread: {} }), {
    name: THREAD_LINKS_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    merge: (persisted, current) => {
      const saved = persisted as Partial<ThreadLinksState> | null;
      const enabled = saved?.enabled === true;
      const stored = saved?.linksByThread;
      if (typeof stored !== "object" || stored === null) return { ...current, enabled };
      return {
        ...current,
        enabled,
        linksByThread: Object.fromEntries(
          Object.entries(stored).map(([key, links]) => [
            key,
            Array.isArray(links) ? links.filter(isLink) : [],
          ]),
        ),
      };
    },
  }),
);

const NO_LINKS: ReadonlyArray<ThreadLink> = [];

export function selectThreadLinks(threadKey: string) {
  return (state: ThreadLinksState) => state.linksByThread[threadKey] ?? NO_LINKS;
}

export function setThreadResourcesEnabled(enabled: boolean): void {
  useThreadLinksStore.setState({ enabled });
}

/** Adding a URL or name that is already linked replaces that link. */
export function addThreadLink(threadKey: string, url: string, name?: string): void {
  const linkName = name ?? defaultThreadLinkName(url);
  useThreadLinksStore.setState((state) => {
    const kept = (state.linksByThread[threadKey] ?? NO_LINKS).filter(
      (link) => link.url !== url && link.name !== linkName,
    );
    const next = [...kept, { url, name: linkName, addedAt: new Date().toISOString() }];
    return {
      linksByThread: {
        ...state.linksByThread,
        [threadKey]: next.slice(-THREAD_LINKS_MAX_PER_THREAD),
      },
    };
  });
}

export function removeThreadLink(threadKey: string, url: string): void {
  useThreadLinksStore.setState((state) => ({
    linksByThread: {
      ...state.linksByThread,
      [threadKey]: (state.linksByThread[threadKey] ?? NO_LINKS).filter((link) => link.url !== url),
    },
  }));
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === THREAD_LINKS_STORAGE_KEY) void useThreadLinksStore.persist.rehydrate();
  });
}

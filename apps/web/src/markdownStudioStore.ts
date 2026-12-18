import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

// The Markdown Studio view, kept on this device: the server the app installed never learns of it.
const MARKDOWN_STUDIO_STORAGE_KEY = "g3code:markdown-studio:v1";

interface MarkdownStudioState {
  /** The Labs switch: offers the Studio view on Markdown files. */
  readonly enabled: boolean;
  /** The reader last chose the Studio view over the source and the rendered view. */
  readonly preferred: boolean;
  /** "readwrite" edits the document; "limited" only comments (and ticks boxes). */
  readonly mode: StudioEditMode;
  /** A new comment in the Studio sends a message to the thread the file was opened from. */
  readonly notifyAgent: boolean;
  /** Signs new comments; empty for the name in the git config. */
  readonly userName: string;
}

export type StudioEditMode = "readwrite" | "limited";

const DEFAULT_STATE: MarkdownStudioState = {
  enabled: false,
  preferred: false,
  mode: "readwrite",
  notifyAgent: false,
  userName: "",
};

export const useMarkdownStudioStore = create<MarkdownStudioState>()(
  persist(() => DEFAULT_STATE, {
    name: MARKDOWN_STUDIO_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<MarkdownStudioState>;
      return {
        ...current,
        enabled: stored.enabled === true,
        preferred: stored.preferred === true,
        mode: stored.mode === "limited" ? "limited" : "readwrite",
        notifyAgent: stored.notifyAgent === true,
        userName: typeof stored.userName === "string" ? stored.userName : "",
      };
    },
  }),
);

export function setMarkdownStudioEnabled(enabled: boolean): void {
  useMarkdownStudioStore.setState({ enabled });
}

export function setMarkdownStudioPreferred(preferred: boolean): void {
  useMarkdownStudioStore.setState({ preferred });
}

export function setMarkdownStudioMode(mode: StudioEditMode): void {
  useMarkdownStudioStore.setState({ mode });
}

export function setMarkdownStudioNotifyAgent(notifyAgent: boolean): void {
  useMarkdownStudioStore.setState({ notifyAgent });
}

export function setMarkdownStudioUserName(userName: string): void {
  useMarkdownStudioStore.setState({ userName: userName.trim() });
}

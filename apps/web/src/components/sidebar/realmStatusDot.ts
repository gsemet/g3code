import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";

/** Dot colors of the Realms sidebar: the same hues as the status badges on T3 Code's thread rows. */
export const REALM_STATUS_DOT_CLASS_NAME: Record<ProjectFolderDot, string> = {
  attention: "bg-indigo-500 dark:bg-indigo-300",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
};

/** The attention hue for an icon in place of the dot. */
export const REALM_ATTENTION_ICON_CLASS_NAME = "text-indigo-500 dark:text-indigo-300";

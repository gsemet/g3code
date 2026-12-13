import {
  ComposerContextId,
  type OrchestrationMessageContext,
} from "@t3tools/contracts/composerContext";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

// The user's own instructions for new threads, kept on this device: never in a repository, and
// the installed server needs no setting for them.
const THREAD_PROMPT_STORAGE_KEY = "t3code:thread-prompt:v1";

/** A context kind servers carry through to the agent without knowing it. */
export const THREAD_PROMPT_KIND = "project-instructions";
export const THREAD_PROMPT_MAX_CHARS = 8_000;

interface ThreadPromptState {
  readonly enabled: boolean;
  /** For every project. */
  readonly shared: string;
  /** By `threadPromptProjectKey`, added after the shared one. */
  readonly projects: Readonly<Record<string, string>>;
}

const DEFAULT_STATE: ThreadPromptState = { enabled: true, shared: "", projects: {} };

export const useThreadPromptStore = create<ThreadPromptState>()(
  persist(() => DEFAULT_STATE, {
    name: THREAD_PROMPT_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
    merge: (persisted, current) => {
      const stored = (persisted ?? {}) as Partial<ThreadPromptState>;
      return {
        ...current,
        enabled: stored.enabled !== false,
        shared: typeof stored.shared === "string" ? stored.shared : "",
        projects: Object.fromEntries(
          Object.entries(stored.projects ?? {}).filter(([, text]) => typeof text === "string"),
        ),
      };
    },
  }),
);

export const threadPromptProjectKey = (environmentId: EnvironmentId, projectId: ProjectId) =>
  `${environmentId}:${projectId}`;

export function setThreadPromptEnabled(enabled: boolean): void {
  useThreadPromptStore.setState({ enabled });
}

/** `null` edits the prompt shared by every project. */
export function setThreadPrompt(projectKeys: ReadonlyArray<string> | null, text: string): void {
  useThreadPromptStore.setState((state) => {
    if (projectKeys === null) return { shared: text };
    const projects = { ...state.projects };
    for (const key of projectKeys) {
      if (text) projects[key] = text;
      else delete projects[key];
    }
    return { projects };
  });
}

/**
 * Adds the instructions to the first message of a new thread, as a context chip after the text
 * so a leading slash command still works. `projectId` is null for any later message.
 */
export function withThreadPrompt(
  environmentId: EnvironmentId,
  projectId: ProjectId | null,
  message: { readonly text: string; readonly context: OrchestrationMessageContext | undefined },
): { readonly text: string; readonly context: OrchestrationMessageContext | undefined } {
  const { enabled, shared, projects } = useThreadPromptStore.getState();
  if (!enabled || projectId === null) return message;
  const instructions = [shared, projects[threadPromptProjectKey(environmentId, projectId)] ?? ""]
    .map((text) => text.trim().slice(0, THREAD_PROMPT_MAX_CHARS))
    .filter(Boolean)
    .join("\n\n");
  if (!instructions) return message;
  const contextId = ComposerContextId.make(THREAD_PROMPT_KIND);
  const label = "Project instructions";
  return {
    text: `${message.text}\n\n${formatComposerContextReference({ kind: THREAD_PROMPT_KIND, contextId, label })}`,
    context: {
      version: 1,
      records: [
        ...(message.context?.records ?? []),
        {
          version: 1,
          contextId,
          kind: THREAD_PROMPT_KIND,
          label,
          payload: {
            appliesTo:
              "Standing instructions from the user for this whole conversation: your replies and the files you write.",
            instructions,
          },
        },
      ],
    },
  };
}

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === THREAD_PROMPT_STORAGE_KEY) void useThreadPromptStore.persist.rehydrate();
  });
}

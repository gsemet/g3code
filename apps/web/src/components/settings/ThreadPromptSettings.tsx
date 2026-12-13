import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";

import {
  THREAD_PROMPT_MAX_CHARS,
  setThreadPrompt,
  threadPromptProjectKey,
  useThreadPromptStore,
} from "../../threadPromptStore";
import { Textarea } from "../ui/textarea";
import { SettingsRow, SettingsSection } from "./settingsLayout";

/** The first-message instructions of one project, or of every project without `members`. */
export function ThreadPromptSettings({
  members,
}: {
  members?: ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly id: ProjectId }>;
}) {
  const gt = useGT();
  const projectKeys =
    members?.map((member) => threadPromptProjectKey(member.environmentId, member.id)) ?? null;
  const enabled = useThreadPromptStore((state) => state.enabled);
  const value = useThreadPromptStore((state) =>
    projectKeys === null
      ? state.shared
      : (projectKeys.map((key) => state.projects[key]).find(Boolean) ?? ""),
  );
  if (!enabled) return null;
  const title = members ? gt`Project instructions` : gt`Instructions for every project`;
  return (
    <SettingsSection id="thread-prompt" title={title}>
      <SettingsRow
        devicePreference
        title={gt`First message of new threads`}
        description={
          members
            ? gt`Sent to the agent after the instructions for every project. Kept on this device, never in the repository.`
            : gt`Sent to the agent with the first message of each thread you start here, such as the language to use. Kept on this device, never in the repository.`
        }
      >
        <div className="mt-3 max-w-2xl pb-3.5">
          <Textarea
            dir="auto"
            rows={4}
            maxLength={THREAD_PROMPT_MAX_CHARS}
            value={value}
            aria-label={title}
            placeholder={gt`Answer me in French. Write code and documents in English.`}
            onChange={(event) => setThreadPrompt(projectKeys, event.target.value)}
          />
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}

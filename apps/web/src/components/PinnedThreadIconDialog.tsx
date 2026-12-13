import { msg, useGT } from "gt-react";
import { lazy, Suspense } from "react";
import { create } from "zustand";

import { setPinnedThreadIcon, usePinnedThreadStyleStore } from "../pinnedThreadStyleStore";

const ProjectIconPickerDialog = lazy(() =>
  import("./settings/ProjectIconPickerDialog").then((module) => ({
    default: module.ProjectIconPickerDialog,
  })),
);

const PEOPLE_EMOJIS = [
  { emoji: "🧑‍💻", label: msg({ context: "emoji name, thread icon" })`Developer` },
  { emoji: "🧑‍💼", label: msg({ context: "emoji name, thread icon" })`Manager` },
  { emoji: "🧑‍🔬", label: msg({ context: "emoji name, thread icon" })`Scientist` },
  { emoji: "🧑‍🎨", label: msg({ context: "emoji name, thread icon" })`Designer` },
  { emoji: "🕵️", label: msg({ context: "emoji name, thread icon" })`Detective` },
  { emoji: "🧑‍🏫", label: msg({ context: "emoji name, thread icon" })`Teacher` },
  { emoji: "🧑‍🎓", label: msg({ context: "emoji name, thread icon" })`Student` },
  { emoji: "🧑‍⚖️", label: msg({ context: "emoji name, thread icon" })`Judge` },
  { emoji: "🧑‍⚕️", label: msg({ context: "emoji name, thread icon" })`Doctor` },
  { emoji: "🧑‍🔧", label: msg({ context: "emoji name, thread icon" })`Mechanic` },
  { emoji: "👷", label: msg({ context: "emoji name, thread icon" })`Builder` },
  { emoji: "🧑‍🏭", label: msg({ context: "emoji name, thread icon" })`Factory worker` },
  { emoji: "🧑‍🍳", label: msg({ context: "emoji name, thread icon" })`Cook` },
  { emoji: "🧑‍🌾", label: msg({ context: "emoji name, thread icon" })`Farmer` },
  { emoji: "🧑‍✈️", label: msg({ context: "emoji name, thread icon" })`Pilot` },
  { emoji: "🧑‍🚀", label: msg({ context: "emoji name, thread icon" })`Astronaut` },
  { emoji: "🧑‍🚒", label: msg({ context: "emoji name, thread icon" })`Firefighter` },
  { emoji: "👮", label: msg({ context: "emoji name, thread icon" })`Police officer` },
  { emoji: "💂", label: msg({ context: "emoji name, thread icon" })`Guard` },
  { emoji: "🤵", label: msg({ context: "emoji name, thread icon" })`Butler` },
  { emoji: "🧑‍🎤", label: msg({ context: "emoji name, thread icon" })`Singer` },
  { emoji: "🤹", label: msg({ context: "emoji name, thread icon" })`Juggler` },
  { emoji: "🧙", label: msg({ context: "emoji name, thread icon" })`Wizard` },
  { emoji: "🦸", label: msg({ context: "emoji name, thread icon" })`Superhero` },
  { emoji: "🥷", label: msg({ context: "emoji name, thread icon" })`Ninja` },
  { emoji: "🫅", label: msg({ context: "emoji name, thread icon" })`Monarch` },
  { emoji: "👤", label: msg({ context: "emoji name, thread icon" })`Person` },
  { emoji: "👥", label: msg({ context: "emoji name, thread icon" })`Team` },
];

interface IconDialogRequest {
  readonly threadKey: string;
  readonly title: string;
}

const useIconDialogStore = create<{ request: IconDialogRequest | null }>(() => ({
  request: null,
}));

export function openPinnedThreadIconDialog(threadKey: string, title: string): void {
  useIconDialogStore.setState({ request: { threadKey, title } });
}

export function PinnedThreadIconDialogHost() {
  const gt = useGT();
  const request = useIconDialogStore((state) => state.request);
  const current = usePinnedThreadStyleStore((state) =>
    request ? (state.icons[request.threadKey] ?? null) : null,
  );
  if (request === null) return null;
  return (
    <Suspense>
      <ProjectIconPickerDialog
        open
        current={current}
        projectName={request.title}
        title={gt`Choose thread icon`}
        leadingEmojis={PEOPLE_EMOJIS}
        onOpenChange={(open) => {
          if (!open) useIconDialogStore.setState({ request: null });
        }}
        onSelect={(icon) => setPinnedThreadIcon(request.threadKey, icon)}
      />
    </Suspense>
  );
}

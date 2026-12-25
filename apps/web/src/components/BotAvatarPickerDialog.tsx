import { msg, T, useGT, useMessages } from "gt-react";

import {
  BOT_AVATAR_FACES,
  setBotAvatar,
  type BotAvatar as BotAvatarValue,
  type BotAvatarFace,
} from "../botThreadStore";
import { cn } from "~/lib/utils";
import { PROJECT_ICON_COLORS } from "../projectIconColors";
import { BotAvatar } from "./sidebar/BotAvatar";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";

const FACE_LABELS = {
  "robot-classic": msg({ context: "bot avatar" })`Robot with an antenna`,
  "robot-dome": msg({ context: "bot avatar" })`Dome robot`,
  "robot-screen": msg({ context: "bot avatar" })`Screen robot`,
  "robot-lens": msg({ context: "bot avatar" })`One-eyed robot`,
  "robot-box": msg({ context: "bot avatar" })`Square robot`,
  "robot-visor": msg({ context: "bot avatar" })`Robot with a visor`,
  "human-short": msg({ context: "bot avatar" })`Person with short hair`,
  "human-long": msg({ context: "bot avatar" })`Person with long hair`,
  "human-bun": msg({ context: "bot avatar" })`Person with a bun`,
  "human-curly": msg({ context: "bot avatar" })`Person with curly hair`,
  "human-beard": msg({ context: "bot avatar" })`Person with a beard`,
  "human-scarf": msg({ context: "bot avatar" })`Person with a headscarf`,
} satisfies Record<BotAvatarFace, unknown>;

export default function BotAvatarPickerDialog(props: {
  readonly threadKey: string;
  readonly avatar: BotAvatarValue;
  readonly onClose: () => void;
}) {
  const { threadKey, avatar, onClose } = props;
  const gt = useGT();
  const m = useMessages();
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            <T>Choose avatar</T>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <div role="group" aria-label={gt`Avatar`} className="grid grid-cols-6 gap-1">
              {BOT_AVATAR_FACES.map((face) => (
                <button
                  key={face}
                  type="button"
                  aria-label={m(FACE_LABELS[face])}
                  aria-pressed={avatar.face === face}
                  onClick={() => setBotAvatar(threadKey, { ...avatar, face })}
                  className={cn(
                    "flex aspect-square cursor-pointer items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    avatar.face === face && "bg-accent ring-1 ring-inset ring-foreground/40",
                  )}
                >
                  <BotAvatar avatar={{ ...avatar, face }} className="size-9" />
                </button>
              ))}
            </div>
            <div
              role="group"
              aria-label={gt`Color`}
              className="flex flex-wrap items-center gap-1.5"
            >
              {PROJECT_ICON_COLORS.map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  aria-label={m(entry.label)}
                  aria-pressed={avatar.color === entry.value}
                  onClick={() => setBotAvatar(threadKey, { ...avatar, color: entry.value })}
                  className={cn(
                    "flex size-6 cursor-pointer items-center justify-center rounded-full border border-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    avatar.color === entry.value && "border-foreground/64",
                  )}
                >
                  <span className={cn("size-4 rounded-full", entry.swatchClassName)} />
                </button>
              ))}
            </div>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button onClick={onClose}>
            <T>Done</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

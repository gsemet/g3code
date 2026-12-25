import { lazy, Suspense } from "react";
import { create } from "zustand";

import { useBotThreadStore } from "../botThreadStore";

const BotAvatarPickerDialog = lazy(() => import("./BotAvatarPickerDialog"));

const useBotAvatarDialogStore = create<{ threadKey: string | null }>(() => ({ threadKey: null }));

export function openBotAvatarDialog(threadKey: string): void {
  useBotAvatarDialogStore.setState({ threadKey });
}

export function BotAvatarDialogHost() {
  const threadKey = useBotAvatarDialogStore((state) => state.threadKey);
  const avatar = useBotThreadStore((state) => (threadKey ? state.bots[threadKey] : undefined));
  if (threadKey === null || avatar === undefined) return null;
  return (
    <Suspense>
      <BotAvatarPickerDialog
        threadKey={threadKey}
        avatar={avatar}
        onClose={() => useBotAvatarDialogStore.setState({ threadKey: null })}
      />
    </Suspense>
  );
}

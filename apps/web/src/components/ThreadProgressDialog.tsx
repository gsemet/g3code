import { lazy, Suspense } from "react";

import { useThreadProgressDialogStore } from "../threadProgressStore";

const ThreadProgressPickerDialog = lazy(() => import("./ThreadProgressPickerDialog"));

export function ThreadProgressDialogHost() {
  const threadKey = useThreadProgressDialogStore((state) => state.threadKey);
  if (threadKey === null) return null;
  return (
    <Suspense>
      <ThreadProgressPickerDialog key={threadKey} threadKey={threadKey} />
    </Suspense>
  );
}

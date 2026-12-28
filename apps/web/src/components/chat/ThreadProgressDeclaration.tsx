import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { msg, T, useGT, useMessages } from "gt-react";
import { useEffect } from "react";

import type { ProgressDeclaration } from "../../lib/threadProgress";
import {
  followAgain,
  noticeDeclaration,
  stopFollowing,
  useThreadProgress,
  useThreadProgressStore,
  type BoardFailure,
} from "../../threadProgressStore";
import { ProgressRing, useThreadProgressView } from "../sidebar/ThreadProgress";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const FAILURES = {
  "not-a-board": msg("this address does not answer like a Chantier Board"),
  "can-act": msg("this key can also act on the board; the read-only one is needed"),
  refused: msg("the board refused this key"),
  blocked: msg("this page is on HTTPS, so the browser blocks a board on HTTP"),
  unreachable: msg("the board does not answer from this device"),
} satisfies Record<BoardFailure, unknown>;

/** Where an agent declared its progress, shown as the live progress instead of an address. */
export function ThreadProgressDeclaration(props: {
  readonly threadRef: ScopedThreadRef;
  readonly declaration: ProgressDeclaration;
}) {
  const { board, key, project } = props.declaration;
  const gt = useGT();
  const m = useMessages();
  const threadKey = scopedThreadKey(props.threadRef);
  const view = useThreadProgressView(threadKey);
  const failure = useThreadProgress(threadKey)?.failure ?? null;
  const stopped = useThreadProgressStore((state) => state.stopped[threadKey] === true);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts reading an outside board once its address is on screen.
  useEffect(() => {
    noticeDeclaration(threadKey, { board, key, project });
  }, [threadKey, board, key, project]);
  const name = project ?? gt`All projects`;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 align-middle text-sm">
      {stopped ? (
        <>
          <span className="text-muted-foreground">{name}</span>
          <Button
            variant="outline"
            size="xs"
            onClick={() => followAgain(threadKey, props.declaration)}
          >
            <T>Follow progress</T>
          </Button>
        </>
      ) : view ? (
        <SharedTooltipTrigger
          label={view.details}
          render={<span className="inline-flex items-center gap-1.5 tabular-nums" />}
        >
          <ProgressRing summary={view.summary} strokeWidth={16} className="size-4" />
          {name} · {view.summary.percent}% · {view.summary.done}/{view.summary.total}
        </SharedTooltipTrigger>
      ) : (
        <span className="text-muted-foreground">
          {failure
            ? gt`${{ name }}: ${{ reason: m(FAILURES[failure]) }}`
            : gt`${{ name }}: no batch in progress`}
        </span>
      )}
      {stopped ? null : (
        <Button variant="ghost" size="xs" onClick={() => stopFollowing(threadKey)}>
          <T>Stop following</T>
        </Button>
      )}
    </span>
  );
}

import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { msg, T, useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";

import { summarizeProgress, type BoardProject, type ProgressItem } from "../lib/threadProgress";
import { readProject, readThreadShell } from "../state/entities";
import {
  addBoard,
  boardItems,
  closeThreadProgressDialog,
  followProgress,
  forgetBoard,
  useBoardSnapshotStore,
  useThreadProgressStore,
} from "../threadProgressStore";
import { cn } from "~/lib/utils";
import { ProgressRing } from "./sidebar/ThreadProgress";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";

const FAILURES = {
  "not-a-link": msg("This is not a board link. It looks like http://address:8765/?k=…"),
  "not-a-board": msg("This address does not answer like a Chantier Board."),
  "can-act": msg("This link can also act on the board. Paste its read-only link instead."),
  refused: msg("The board refused this key. Paste its current read-only link."),
  blocked: msg("This page is on HTTPS, so the browser blocks a board on HTTP."),
  unreachable: msg("The board does not answer from this device."),
} as const;

const comparablePath = (path: string) =>
  path.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();

function Choice(props: {
  readonly name: ReactNode;
  readonly detail: string;
  readonly items: ReadonlyArray<ProgressItem>;
  readonly now: number;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const summary = summarizeProgress(props.items, props.now);
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onSelect}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.selected && "bg-accent ring-1 ring-inset ring-foreground/40",
      )}
    >
      {summary ? (
        <ProgressRing summary={summary} strokeWidth={14} className="size-6" />
      ) : (
        <span className="size-6 shrink-0 rounded-full border border-dashed" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{props.name}</span>
        <span className="truncate text-xs text-muted-foreground">{props.detail}</span>
      </span>
      {summary ? (
        <span className="shrink-0 text-sm tabular-nums">
          {summary.percent}% · {summary.done}/{summary.total}
        </span>
      ) : null}
    </button>
  );
}

function BoardChoices(props: {
  readonly board: string;
  readonly threadKey: string;
  readonly projectRoot: string | undefined;
}) {
  const { board, threadKey, projectRoot } = props;
  const gt = useGT();
  const m = useMessages();
  const snapshot = useBoardSnapshotStore((state) => state.snapshots[board]);
  const batchStarts = useThreadProgressStore((state) => state.batchStarts);
  const followed = useThreadProgressStore((state) => state.followed[threadKey]);
  const isOwn = (project: BoardProject) =>
    projectRoot !== undefined &&
    project.codePath !== undefined &&
    comparablePath(project.codePath) === comparablePath(projectRoot);
  // The thread's own project first, then those at work.
  const projects = (snapshot?.projects ?? []).toSorted(
    (left, right) =>
      Number(isOwn(right)) - Number(isOwn(left)) ||
      Number(right.item !== null) - Number(left.item !== null),
  );
  const isFollowed = (project: string | null) =>
    followed?.board === board && followed.project === project;
  const items = boardItems(board, projects, batchStarts);
  return (
    <section aria-label={new URL(board).host} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 px-2.5">
        <h3 className="truncate text-xs text-muted-foreground">{new URL(board).host}</h3>
        <Button variant="ghost" size="xs" onClick={() => forgetBoard(board)}>
          <T context="button that removes a saved board">Forget</T>
        </Button>
      </div>
      {snapshot?.failure ? (
        <p role="alert" className="px-2.5 text-xs text-destructive">
          {m(FAILURES[snapshot.failure])}
        </p>
      ) : null}
      {snapshot ? null : (
        <p role="status" className="px-2.5 text-xs text-muted-foreground">
          <T>Asking the board…</T>
        </p>
      )}
      {snapshot && projects.length > 1 ? (
        <Choice
          name={<T>All projects</T>}
          detail={items.map((item) => item.project).join(", ")}
          items={items}
          now={snapshot.readAt}
          selected={isFollowed(null)}
          onSelect={() => followProgress(threadKey, { board, project: null })}
        />
      ) : null}
      {snapshot
        ? projects.map((project) => (
            <Choice
              key={project.id}
              name={project.id}
              detail={project.item?.batch ?? gt`Nothing in progress`}
              items={project.item ? [project.item] : []}
              now={snapshot.readAt}
              selected={isFollowed(project.id)}
              onSelect={() => followProgress(threadKey, { board, project: project.id })}
            />
          ))
        : null}
    </section>
  );
}

export default function ThreadProgressPickerDialog({ threadKey }: { readonly threadKey: string }) {
  const gt = useGT();
  const m = useMessages();
  const boards = Object.keys(useThreadProgressStore((state) => state.boards));
  const isFollowing = useThreadProgressStore((state) => state.followed[threadKey] !== undefined);
  const [link, setLink] = useState("");
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<keyof typeof FAILURES | null>(null);
  const ref = parseScopedThreadKey(threadKey);
  const projectId = ref ? readThreadShell(ref)?.projectId : undefined;
  const project =
    ref && projectId ? readProject({ environmentId: ref.environmentId, projectId }) : null;
  const add = async () => {
    setAsking(true);
    const failed = await addBoard(link);
    setAsking(false);
    setFailure(failed);
    if (failed === null) setLink("");
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : closeThreadProgressDialog())}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>Follow progress</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Shows how far the batch of a Chantier Board is, next to this thread: one project, or
              the total of them all.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-3">
            {boards.map((board) => (
              <BoardChoices
                key={board}
                board={board}
                threadKey={threadKey}
                projectRoot={project?.workspaceRoot}
              />
            ))}
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (link.trim() && !asking) void add();
              }}
            >
              <Input
                value={link}
                onChange={(event) => setLink(event.target.value)}
                aria-label={gt`Read-only link of the board`}
                placeholder={gt`Read-only link of the board`}
                autoComplete="off"
                spellCheck={false}
              />
              <Button type="submit" variant="outline" disabled={!link.trim() || asking}>
                {asking ? <T>Asking…</T> : <T>Add board</T>}
              </Button>
            </form>
            {failure !== null ? (
              <p role="alert" className="text-xs text-destructive">
                {m(FAILURES[failure])}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          {isFollowing ? (
            <Button variant="outline" onClick={() => followProgress(threadKey, null)}>
              <T>Stop following</T>
            </Button>
          ) : null}
          <Button onClick={closeThreadProgressDialog}>
            <T>Done</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

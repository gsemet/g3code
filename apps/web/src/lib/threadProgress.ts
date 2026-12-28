import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { isLocalLoopbackHost, isPrivateNetworkHost } from "@t3tools/shared/hostClassification";

/** The batch of one project, whatever tool runs it. A board's answer becomes these. */
export interface ProgressItem {
  readonly project: string;
  readonly batch: string;
  readonly running: boolean;
  readonly done: number;
  readonly total: number;
  readonly unit: string;
  readonly active: number;
  /** Waits for the user, such as a pull request to merge. */
  readonly review: number;
  readonly blocked: number;
  /** Not started, or finished and in line behind others. */
  readonly waiting: number;
  readonly startedAt?: string | undefined;
  readonly updatedAt?: string | undefined;
}

export interface BoardProject {
  readonly id: string;
  readonly item: ProgressItem | null;
}

export interface ProgressSummary extends Pick<
  ProgressItem,
  "done" | "total" | "unit" | "active" | "review" | "blocked" | "waiting" | "updatedAt"
> {
  readonly percent: number;
  readonly remainingMs: number | null;
  /** Some batch cannot tell its time left, so the whole may take longer. */
  readonly remainingIsFloor: boolean;
  readonly stale: boolean;
}

/** A step can take hours without an event: only a long silence is suspect. */
const STALE_AFTER_MS = 6 * 60 * 60_000;
/** One finished piece says too little about the pace. */
const MIN_DONE_FOR_PACE = 2;

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const OptionalText = Schema.optional(Schema.NullOr(Schema.String));

// Only what the display reads, so fields a newer Board adds or drops elsewhere change nothing.
const BoardAnswer = Schema.Struct({
  data: Schema.Struct({
    projects: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        batch: Schema.NullOr(Schema.Struct({ id: Schema.String })),
        running: Schema.Boolean,
        merged: Count,
        total: Count,
        working: Schema.Array(Schema.Unknown),
        blocked: Schema.Array(Schema.Unknown),
        to_review: Schema.Array(Schema.Unknown),
        last_event_at: OptionalText,
        heartbeat: OptionalText,
      }),
    ),
  }),
});
const BatchStartAnswer = Schema.Struct({
  data: Schema.Struct({
    batch: Schema.NullOr(Schema.Struct({ id: Schema.String, created: OptionalText })),
  }),
});

const decodeBoard = Schema.decodeUnknownOption(BoardAnswer);
const decodeBatchStart = Schema.decodeUnknownOption(BatchStartAnswer);

const latest = (times: ReadonlyArray<string | null | undefined>) =>
  times
    .filter((time) => time != null)
    .toSorted()
    .at(-1);

/** The projects of a Chantier Board's `board.get` answer, or null when it is something else. */
export function parseBoard(answer: unknown): ReadonlyArray<BoardProject> | null {
  const board = Option.getOrNull(decodeBoard(answer));
  if (!board) return null;
  return board.data.projects.map((project) => {
    const active = project.working.length;
    const review = project.to_review.length;
    const blocked = project.blocked.length;
    return {
      id: project.id,
      item: project.batch
        ? {
            project: project.id,
            batch: project.batch.id,
            running: project.running,
            done: project.merged,
            total: project.total,
            unit: "CR",
            active,
            review,
            blocked,
            waiting: Math.max(0, project.total - project.merged - active - review - blocked),
            updatedAt: latest([project.last_event_at, project.heartbeat]),
          }
        : null,
    };
  });
}

/** When a batch opened, from a `project.state` answer. */
export function parseBatchStart(answer: unknown, batch: string): string | undefined {
  const open = Option.getOrNull(decodeBatchStart(answer))?.data.batch;
  return open?.id === batch ? (open.created ?? undefined) : undefined;
}

/** The word that ends a declaration. One word, so the thread search finds it and little else. */
export const PROGRESS_WORD = "t3progress";

export interface ProgressDeclaration {
  /** The board's address, as its own machine names it. */
  readonly board: string;
  readonly key: string;
  /** Null for every project of the board. */
  readonly project: string | null;
}

const DECLARATION = new RegExp(`https?://[^\\s<>()"'\`]+#${PROGRESS_WORD}(?!\\w)`, "g");

/**
 * An agent declares its thread's progress by writing the address of the board's page in a message,
 * read-only key included: `http://host:8765/?k=<key>&p=<project, or *>#t3progress`. The last one of
 * a text counts. A public host is refused: what an agent writes must not make the app call out.
 */
export function findProgressDeclaration(text: string): ProgressDeclaration | null {
  const written = text.match(DECLARATION)?.at(-1);
  if (written === undefined || !URL.canParse(written)) return null;
  const link = new URL(written);
  const key = link.searchParams.get("k");
  const project = link.searchParams.get("p");
  if (!key || !project || !isPrivateNetworkHost(link.hostname)) return null;
  return {
    board: `${link.origin}${link.pathname.replace(/[^/]*$/, "")}`,
    key,
    project: project === "*" ? null : project,
  };
}

/**
 * Where to look for a board from this device: the declared address, and the host this device
 * already reaches the thread's machine by, which works away from that machine's network.
 */
export function boardAddresses(
  board: string,
  environmentUrl: string | undefined,
): ReadonlyArray<string> {
  const host = environmentUrl ? new URL(environmentUrl).hostname : undefined;
  if (host === undefined || !isPrivateNetworkHost(host)) return [board];
  const alternate = new URL(board);
  // A loopback address names the machine it was written on, which may not be this one.
  const declaredHere = !isLocalLoopbackHost(alternate.hostname) || isLocalLoopbackHost(host);
  alternate.hostname = host;
  return [...new Set([...(declaredHere ? [board] : []), alternate.href])];
}

/** The time left at the pace so far, or null when nothing honest can be said. */
function remainingMs(item: ProgressItem, now: number): number | null {
  const elapsed = now - Date.parse(item.startedAt ?? "");
  if (!item.running || item.active === 0 || item.done < MIN_DONE_FOR_PACE || !(elapsed > 0))
    return null;
  return (elapsed / item.done) * (item.total - item.done);
}

/** Adds up the running batches. Paused ones count only when there is nothing else. */
export function summarizeProgress(
  items: ReadonlyArray<ProgressItem>,
  now: number,
): ProgressSummary | null {
  const running = items.filter((item) => item.running);
  const counted = (running.length > 0 ? running : items).filter((item) => item.total > 0);
  if (counted.length === 0) return null;
  const sum = (pick: (item: ProgressItem) => number) =>
    counted.reduce((total, item) => total + pick(item), 0);
  const done = sum((item) => item.done);
  const total = sum((item) => item.total);
  // Batches run side by side, so the longest one tells the end.
  const remaining = counted
    .filter((item) => item.done < item.total)
    .map((item) => remainingMs(item, now));
  const known = remaining.filter((value) => value !== null);
  return {
    percent: Math.round((done / total) * 100),
    done,
    total,
    unit: counted[0]!.unit,
    active: sum((item) => item.active),
    review: sum((item) => item.review),
    blocked: sum((item) => item.blocked),
    waiting: sum((item) => item.waiting),
    remainingMs: known.length > 0 ? Math.max(...known) : null,
    remainingIsFloor: known.length < remaining.length,
    updatedAt: latest(counted.map((item) => item.updatedAt)),
    stale: counted.some(
      (item) => item.running && now - Date.parse(item.updatedAt ?? "") > STALE_AFTER_MS,
    ),
  };
}

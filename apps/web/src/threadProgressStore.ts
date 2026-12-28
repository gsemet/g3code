import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isLocalLoopbackHost } from "@t3tools/shared/hostClassification";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import {
  boardAddresses,
  findProgressDeclaration,
  parseBatchStart,
  parseBoard,
  PROGRESS_WORD,
  type BoardProject,
  type ProgressDeclaration,
  type ProgressItem,
} from "./lib/threadProgress";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { readProjects, readThreadShell } from "./state/entities";
import { orchestrationEnvironment } from "./state/orchestration";
import { readPreparedConnection } from "./state/session";

// What each thread declared about its progress, kept on this device with the board's read-only
// key. The browser asks the board itself, so the server the app installed is not involved.
const THREAD_PROGRESS_STORAGE_KEY = "t3code:thread-progress:v2";

// A busy board can take long to answer, and its figures move slowly.
const REQUEST_TIMEOUT_MS = 45_000;
const DISCOVERY_INTERVAL_MS = 5 * 60_000;

interface ThreadProgressState {
  /** What each thread declared last, by thread key. */
  readonly followed: Readonly<Record<string, ProgressDeclaration>>;
  /** Threads the user stopped following: what they declare is ignored. */
  readonly stopped: Readonly<Record<string, true>>;
  /** When each batch opened. It never changes, and only a large answer of the board tells it. */
  readonly batchStarts: Readonly<Record<string, string>>;
}

export const useThreadProgressStore = create<ThreadProgressState>()(
  persist((): ThreadProgressState => ({ followed: {}, stopped: {}, batchStarts: {} }), {
    name: THREAD_PROGRESS_STORAGE_KEY,
    storage: createJSONStorage(() =>
      resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
    ),
  }),
);

export type BoardFailure = "unreachable" | "refused" | "not-a-board" | "can-act" | "blocked";

interface BoardSnapshot {
  readonly projects: ReadonlyArray<BoardProject>;
  readonly readAt: number;
  /** Why the last read failed; the projects are then those of the read before. */
  readonly failure: BoardFailure | null;
}

/** By source: a thread may still hold a key the board has replaced, which must not hide the others. */
const useBoardSnapshotStore = create<{
  readonly snapshots: Readonly<Record<string, BoardSnapshot>>;
}>(() => ({ snapshots: {} }));

interface BoardSource {
  /** Two machines may both name a board by loopback. */
  readonly environmentId: EnvironmentId;
  readonly board: string;
  readonly boardKey: string;
}

const sourceKey = ({ environmentId, board, boardKey }: BoardSource) =>
  JSON.stringify([environmentId, board, boardKey]);
const batchKey = ({ environmentId, board }: BoardSource, item: ProgressItem) =>
  JSON.stringify([environmentId, board, item.project, item.batch]);

/** The work a thread follows, or null while there is none to show. */
export function useThreadProgress(threadKey: string) {
  const followed = useThreadProgressStore((state) => state.followed[threadKey]);
  const batchStarts = useThreadProgressStore((state) => state.batchStarts);
  const environmentId = followed ? parseScopedThreadKey(threadKey)?.environmentId : undefined;
  const source =
    followed && environmentId
      ? { environmentId, board: followed.board, boardKey: followed.key }
      : null;
  const snapshot = useBoardSnapshotStore((state) =>
    source === null ? undefined : state.snapshots[sourceKey(source)],
  );
  if (!followed || source === null || !snapshot) return null;
  return {
    items: snapshot.projects.flatMap(({ id, item }) =>
      item && (followed.project === null || id === followed.project)
        ? [{ ...item, startedAt: batchStarts[batchKey(source, item)] }]
        : [],
    ),
    readAt: snapshot.readAt,
    failure: snapshot.failure,
  };
}

async function askAddress(
  address: string,
  key: string,
  op: string,
  args: object,
): Promise<{ readonly answer: unknown } | BoardFailure> {
  const url = new URL(`api/v1/call/${op}`, address);
  // Browsers drop such a request without saying why.
  if (
    window.location.protocol === "https:" &&
    url.protocol === "http:" &&
    !isLocalLoopbackHost(url.hostname)
  )
    return "blocked";
  try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json", "X-Chantier-Board-Key": key },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401 || response.status === 403) return "refused";
    if (!response.ok) return response.status === 404 ? "not-a-board" : "unreachable";
    if (response.headers.get("X-Chantier-Access") === "write") return "can-act";
    return { answer: await response.json() };
  } catch (error) {
    return error instanceof SyntaxError ? "not-a-board" : "unreachable";
  }
}

/** The address that answered last, by source, so the others are not asked each minute. */
const goodAddresses = new Map<string, string>();

/** Asks every address the board may have from this device, and takes the first answer. */
async function askBoard(
  board: BoardSource,
  op: string,
  args: object,
): Promise<{ readonly answer: unknown } | BoardFailure> {
  const source = sourceKey(board);
  const good = goodAddresses.get(source);
  const addresses = good
    ? [good]
    : boardAddresses(board.board, readPreparedConnection(board.environmentId)?.httpBaseUrl);
  const asked = addresses.map(async (address) => {
    const read = await askAddress(address, board.boardKey, op, args);
    if (typeof read === "string") throw read;
    goodAddresses.set(source, address);
    return read;
  });
  try {
    return await Promise.any(asked);
  } catch (error) {
    goodAddresses.delete(source);
    const failures = (error as AggregateError).errors as ReadonlyArray<BoardFailure>;
    // A board that answered with a refusal says more than an address with nobody there.
    return failures.find((failure) => failure !== "unreachable") ?? "unreachable";
  }
}

const reading = new Set<string>();

async function refreshBoard(
  source: BoardSource,
  wanted: ReadonlySet<string | null>,
): Promise<void> {
  const key = sourceKey(source);
  if (reading.has(key)) return;
  reading.add(key);
  try {
    const read = await askBoard(source, "board.get", {});
    const projects = typeof read === "string" ? null : parseBoard(read.answer);
    const previous = useBoardSnapshotStore.getState().snapshots[key];
    const failure = typeof read === "string" ? read : projects ? null : "not-a-board";
    useBoardSnapshotStore.setState((state) => ({
      snapshots: {
        ...state.snapshots,
        [key]: projects
          ? { projects, readAt: Date.now(), failure }
          : {
              projects: previous?.projects ?? [],
              readAt: previous?.readAt ?? Date.now(),
              failure,
            },
      },
    }));
    for (const { id, item } of projects ?? []) {
      if (!item?.running || !(wanted.has(null) || wanted.has(id))) continue;
      const batch = batchKey(source, item);
      if (useThreadProgressStore.getState().batchStarts[batch] !== undefined) continue;
      const state = await askBoard(source, "project.state", { project: id });
      const created =
        typeof state === "string" ? undefined : parseBatchStart(state.answer, item.batch);
      if (created === undefined) continue;
      useThreadProgressStore.setState((current) => ({
        batchStarts: { ...current.batchStarts, [batch]: created },
      }));
    }
  } finally {
    reading.delete(key);
  }
}

/** Reads the boards of the loaded threads. A failed read keeps the figures already shown. */
async function refreshBoards(): Promise<void> {
  const sources = new Map<string, BoardSource & { readonly wanted: Set<string | null> }>();
  for (const [threadKey, entry] of Object.entries(useThreadProgressStore.getState().followed)) {
    const ref = parseScopedThreadKey(threadKey);
    if (!ref || readThreadShell(ref) === null) continue;
    const source = {
      environmentId: ref.environmentId,
      board: entry.board,
      boardKey: entry.key,
    };
    const known = sources.get(sourceKey(source));
    if (known) known.wanted.add(entry.project);
    else sources.set(sourceKey(source), { ...source, wanted: new Set([entry.project]) });
  }
  await Promise.all([...sources.values()].map((source) => refreshBoard(source, source.wanted)));
}

const sameDeclaration = (left: ProgressDeclaration | undefined, right: ProgressDeclaration) =>
  left?.board === right.board && left.key === right.key && left.project === right.project;

function follow(threadKey: string, declaration: ProgressDeclaration): boolean {
  const { followed, stopped } = useThreadProgressStore.getState();
  if (stopped[threadKey] || sameDeclaration(followed[threadKey], declaration)) return false;
  useThreadProgressStore.setState({ followed: { ...followed, [threadKey]: declaration } });
  return true;
}

const discoveredAt = new Map<EnvironmentId, number>();

/**
 * Finds what threads declared with the server's own message search, which gives the newest message
 * of each thread that holds the word: a thread need not be open, nor its history loaded.
 */
async function discoverDeclarations(): Promise<void> {
  const environmentIds = new Set(readProjects().map((project) => project.environmentId));
  await Promise.all(
    [...environmentIds].map(async (environmentId) => {
      const now = Date.now();
      if (now - (discoveredAt.get(environmentId) ?? 0) < DISCOVERY_INTERVAL_MS) return;
      discoveredAt.set(environmentId, now);
      const result = await executeAtomQuery(
        appAtomRegistry,
        orchestrationEnvironment.threadSearch({
          environmentId,
          // An excerpt starts at the first word searched, so ask for the start of the address too.
          input: { query: `http ${PROGRESS_WORD}`, limit: 50 },
        }),
        { refresh: true, reportFailure: false, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      if (!AsyncResult.isSuccess(result)) {
        discoveredAt.delete(environmentId);
        return;
      }
      for (const match of result.value.matches) {
        const ref = scopeThreadRef(environmentId, match.threadId);
        const declaration = findProgressDeclaration(match.snippet);
        // The thread list may still be loading; boards are only asked for loaded threads.
        if (declaration && !readThreadShell(ref)?.settledAt)
          follow(scopedThreadKey(ref), declaration);
      }
    }),
  );
}

export async function refreshThreadProgress(): Promise<void> {
  await discoverDeclarations();
  await refreshBoards();
}

/** A declaration came into view: follows it at once when the thread follows nothing yet. */
export function noticeDeclaration(threadKey: string, declaration: ProgressDeclaration): void {
  if (useThreadProgressStore.getState().followed[threadKey] !== undefined) return;
  if (follow(threadKey, declaration)) void refreshBoards();
}

export const followsProgress = (threadKey: string) =>
  useThreadProgressStore.getState().followed[threadKey] !== undefined;

export function stopFollowing(threadKey: string): void {
  useThreadProgressStore.setState((state) => {
    const { [threadKey]: _removed, ...followed } = state.followed;
    return { followed, stopped: { ...state.stopped, [threadKey]: true } };
  });
}

export function followAgain(threadKey: string, declaration: ProgressDeclaration): void {
  useThreadProgressStore.setState((state) => {
    const { [threadKey]: _removed, ...stopped } = state.stopped;
    return { stopped, followed: { ...state.followed, [threadKey]: declaration } };
  });
  void refreshBoards();
}

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === THREAD_PROGRESS_STORAGE_KEY) void useThreadProgressStore.persist.rehydrate();
  });
}

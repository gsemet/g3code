import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";
import {
  parseBatchStart,
  parseBoard,
  parseBoardLink,
  type BoardProject,
  type ProgressItem,
} from "./lib/threadProgress";

// Which board, and which of its projects, each thread shows. Kept on this device, with the board's
// read-only key: the browser asks the board itself, so the server the app installed is not involved.
const THREAD_PROGRESS_STORAGE_KEY = "t3code:thread-progress:v1";

// A busy board can take long to answer, and its figures move slowly.
const REQUEST_TIMEOUT_MS = 45_000;

interface FollowedProgress {
  /** The board's address, a key of `boards`. */
  readonly board: string;
  /** Null for every project of the board. */
  readonly project: string | null;
}

interface ThreadProgressState {
  /** Read-only key by board address. */
  readonly boards: Readonly<Record<string, string>>;
  /** What each thread follows, by thread key. */
  readonly followed: Readonly<Record<string, FollowedProgress>>;
  /** When each batch opened. It never changes, and only a large answer of the board tells it. */
  readonly batchStarts: Readonly<Record<string, string>>;
}

export const useThreadProgressStore = create<ThreadProgressState>()(
  persist((): ThreadProgressState => ({ boards: {}, followed: {}, batchStarts: {} }), {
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

export const useBoardSnapshotStore = create<{
  readonly snapshots: Readonly<Record<string, BoardSnapshot>>;
}>(() => ({ snapshots: {} }));

function saveSnapshot(board: string, snapshot: BoardSnapshot) {
  useBoardSnapshotStore.setState((state) => ({
    snapshots: { ...state.snapshots, [board]: snapshot },
  }));
}

const batchKey = (board: string, item: ProgressItem) =>
  JSON.stringify([board, item.project, item.batch]);

/** A project's work, with its start once known. */
export function boardItems(
  board: string,
  projects: ReadonlyArray<BoardProject>,
  batchStarts: ThreadProgressState["batchStarts"],
): ReadonlyArray<ProgressItem> {
  return projects.flatMap(({ item }) =>
    item ? [{ ...item, startedAt: batchStarts[batchKey(board, item)] }] : [],
  );
}

/** The work a thread follows, or null while there is none to show. */
export function useThreadProgress(threadKey: string) {
  const followed = useThreadProgressStore((state) => state.followed[threadKey]);
  const batchStarts = useThreadProgressStore((state) => state.batchStarts);
  const snapshot = useBoardSnapshotStore((state) =>
    followed ? state.snapshots[followed.board] : undefined,
  );
  if (!followed || !snapshot) return null;
  const projects = snapshot.projects.filter(
    (project) => followed.project === null || project.id === followed.project,
  );
  return {
    items: boardItems(followed.board, projects, batchStarts),
    readAt: snapshot.readAt,
    failure: snapshot.failure,
  };
}

const isLoopback = (hostname: string) =>
  hostname === "localhost" || hostname === "[::1]" || hostname.startsWith("127.");

async function askBoard(
  board: string,
  key: string,
  op: string,
  args: object,
): Promise<{ readonly answer: unknown } | BoardFailure> {
  const url = new URL(`api/v1/call/${op}`, board);
  // Browsers drop such a request without saying why.
  if (
    window.location.protocol === "https:" &&
    url.protocol === "http:" &&
    !isLoopback(url.hostname)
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

async function readBoard(
  board: string,
  key: string,
): Promise<ReadonlyArray<BoardProject> | BoardFailure> {
  const read = await askBoard(board, key, "board.get", {});
  if (typeof read === "string") return read;
  return parseBoard(read.answer) ?? "not-a-board";
}

/** Asks for the start of the followed batches that lack it, once per batch. */
async function readBatchStarts(
  board: string,
  key: string,
  projects: ReadonlyArray<BoardProject>,
): Promise<void> {
  const { followed } = useThreadProgressStore.getState();
  const wanted = new Set(
    Object.values(followed).flatMap((entry) => (entry.board === board ? [entry.project] : [])),
  );
  for (const { id, item } of projects) {
    if (!item?.running || !(wanted.has(null) || wanted.has(id))) continue;
    const start = batchKey(board, item);
    if (useThreadProgressStore.getState().batchStarts[start] !== undefined) continue;
    const read = await askBoard(board, key, "project.state", { project: id });
    const created = typeof read === "string" ? undefined : parseBatchStart(read.answer, item.batch);
    if (created === undefined) continue;
    useThreadProgressStore.setState((state) => ({
      batchStarts: { ...state.batchStarts, [start]: created },
    }));
  }
}

const reading = new Set<string>();

async function refreshBoard(board: string): Promise<void> {
  const key = useThreadProgressStore.getState().boards[board];
  if (key === undefined || reading.has(board)) return;
  reading.add(board);
  try {
    const read = await readBoard(board, key);
    if (typeof read !== "string") {
      saveSnapshot(board, { projects: read, readAt: Date.now(), failure: null });
      await readBatchStarts(board, key, read);
      return;
    }
    const previous = useBoardSnapshotStore.getState().snapshots[board];
    saveSnapshot(board, {
      projects: previous?.projects ?? [],
      readAt: previous?.readAt ?? Date.now(),
      failure: read,
    });
  } finally {
    reading.delete(board);
  }
}

/** Reads the boards that threads follow. A failed read keeps the figures already shown. */
export async function refreshThreadProgress(): Promise<void> {
  const boards = new Set(
    Object.values(useThreadProgressStore.getState().followed).map((entry) => entry.board),
  );
  await Promise.all([...boards].map(refreshBoard));
}

/** Adds the board of a pasted link, once it has answered. Returns why not otherwise. */
export async function addBoard(link: string): Promise<BoardFailure | "not-a-link" | null> {
  const parsed = parseBoardLink(link);
  if (!parsed) return "not-a-link";
  const read = await readBoard(parsed.url, parsed.key);
  if (typeof read === "string") return read;
  useThreadProgressStore.setState((state) => ({
    boards: { ...state.boards, [parsed.url]: parsed.key },
  }));
  saveSnapshot(parsed.url, { projects: read, readAt: Date.now(), failure: null });
  return null;
}

/** Drops a board and its key, for every thread that followed it. */
export function forgetBoard(board: string): void {
  useThreadProgressStore.setState((state) => ({
    boards: Object.fromEntries(Object.entries(state.boards).filter(([url]) => url !== board)),
    followed: Object.fromEntries(
      Object.entries(state.followed).filter(([, entry]) => entry.board !== board),
    ),
    batchStarts: Object.fromEntries(
      Object.entries(state.batchStarts).filter(
        ([key]) => !key.startsWith(`[${JSON.stringify(board)},`),
      ),
    ),
  }));
}

/** Null stops following. */
export function followProgress(threadKey: string, entry: FollowedProgress | null): void {
  useThreadProgressStore.setState((state) => {
    const { [threadKey]: _previous, ...followed } = state.followed;
    return { followed: entry ? { ...followed, [threadKey]: entry } : followed };
  });
  if (entry) void refreshBoard(entry.board);
}

export const useThreadProgressDialogStore = create<{ readonly threadKey: string | null }>(() => ({
  threadKey: null,
}));

export function openThreadProgressDialog(threadKey: string): void {
  useThreadProgressDialogStore.setState({ threadKey });
  for (const board of Object.keys(useThreadProgressStore.getState().boards))
    void refreshBoard(board);
}

export const closeThreadProgressDialog = () =>
  useThreadProgressDialogStore.setState({ threadKey: null });

// Pop-out windows share the storage, so pick up what another window saved.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if (event.key === THREAD_PROGRESS_STORAGE_KEY) void useThreadProgressStore.persist.rehydrate();
  });
}

import { describe, expect, it } from "vite-plus/test";

import { parseBatchStart, parseBoard, parseBoardLink, summarizeProgress } from "./threadProgress";

const NOW = Date.parse("2026-01-02T00:00:00Z");
const HOUR = 3_600_000;

const project = (id: string, fields: object = {}) => ({
  id,
  batch: { id: "batch-04", state: "running" },
  running: true,
  merged: 5,
  total: 10,
  working: [{ cr: "CR-1" }, { cr: "CR-2" }],
  blocked: [],
  to_review: [{ cr: "CR-3" }],
  last_event_at: "2026-01-01T23:50:00Z",
  heartbeat: null,
  repo_path: `C:/code/${id}`,
  ...fields,
});
const items = (...projects: ReadonlyArray<object>) =>
  parseBoard({ ok: true, data: { projects } })!.flatMap(({ item }) => (item ? [item] : []));

describe("thread progress", () => {
  it("reads a board, and gives the time left at the pace so far", () => {
    const [item] = items(project("app"));
    expect(summarizeProgress([{ ...item!, startedAt: "2026-01-01T14:00:00Z" }], NOW)).toMatchObject(
      {
        percent: 50,
        active: 2,
        review: 1,
        waiting: 2,
        // Five in ten hours leaves five more, so ten hours.
        remainingMs: 10 * HOUR,
        stale: false,
      },
    );
  });

  it("gives no time left without a start, or while nobody works", () => {
    const [item] = items(project("app", { working: [] }));
    expect(summarizeProgress(items(project("app")), NOW)?.remainingMs).toBeNull();
    expect(
      summarizeProgress([{ ...item!, startedAt: "2026-01-01T14:00:00Z" }], NOW)?.remainingMs,
    ).toBeNull();
  });

  it("totals the running batches, without the paused one or a project with no batch", () => {
    const all = items(
      project("app", { merged: 1, total: 4 }),
      project("api", { merged: 2, total: 6 }),
      project("docs", { merged: 0, total: 90, running: false }),
      project("cli", { batch: null, running: false, merged: 0, total: 0 }),
    );
    expect(summarizeProgress(all, NOW)).toMatchObject({ percent: 30, done: 3, total: 10 });
  });

  it("gives a floor for the total when one batch cannot tell its time left", () => {
    const [app, api] = items(project("app"), project("api", { merged: 0 }));
    const total = summarizeProgress([{ ...app!, startedAt: "2026-01-01T14:00:00Z" }, api!], NOW);
    expect(total).toMatchObject({ remainingMs: 10 * HOUR, remainingIsFloor: true });
  });

  it("marks a running batch as stale after a long silence", () => {
    expect(summarizeProgress(items(project("app")), NOW + 7 * HOUR)?.stale).toBe(true);
  });

  it("takes the start only from the same batch", () => {
    const answer = { data: { batch: { id: "batch-04", created: "2026-01-01T14:00:00Z" } } };
    expect(parseBatchStart(answer, "batch-04")).toBe("2026-01-01T14:00:00Z");
    expect(parseBatchStart(answer, "batch-05")).toBeUndefined();
  });

  it("reads a board link, behind a proxy path too, and refuses the rest", () => {
    expect(parseBoardLink(" http://10.0.0.5:8765/?k=abc ")).toEqual({
      url: "http://10.0.0.5:8765/",
      key: "abc",
    });
    expect(parseBoardLink("https://host/board/?p=all&k=abc")?.url).toBe("https://host/board/");
    expect(parseBoardLink("http://10.0.0.5:8765/")).toBeNull();
    expect(parseBoard({ data: {} })).toBeNull();
  });
});

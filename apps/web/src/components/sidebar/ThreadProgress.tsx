import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, type ReactNode } from "react";

import {
  summarizeProgress,
  type ProgressItem,
  type ProgressSummary,
} from "../../lib/threadProgress";
import { refreshThreadProgress, useThreadProgress } from "../../threadProgressStore";
import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const REFRESH_MS = 60_000;

/** Looks for what threads declare and asks their boards, while the window is in sight. */
export function ThreadProgressPoller() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls a board outside the app while its window is visible.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void refreshThreadProgress();
    };
    refresh();
    // Threads load after the first render, so the first look may find none.
    const first = setTimeout(refresh, 5_000);
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return null;
}

/** What a thread's progress adds up to, with the details its tooltip shows. */
export function useThreadProgressView(
  threadKey: string,
): { readonly summary: ProgressSummary; readonly details: ReactNode } | null {
  const progress = useThreadProgress(threadKey);
  if (!progress) return null;
  const { items, readAt, failure } = progress;
  const current = summarizeProgress(items, readAt);
  if (!current) return null;
  // Figures of a board that no longer answers look old, not wrong.
  const summary = failure ? { ...current, stale: true } : current;
  return {
    summary,
    details: (
      <ProgressDetails
        items={items}
        summary={summary}
        readAt={readAt}
        unreachable={failure !== null}
      />
    ),
  };
}

const toneClassName = (summary: ProgressSummary) =>
  summary.stale
    ? "text-muted-foreground/50"
    : summary.blocked > 0
      ? "text-warning"
      : "text-success";

/** A circle filled to the percentage, drawn from the top. */
export function ProgressRing(props: {
  readonly summary: ProgressSummary;
  readonly strokeWidth: number;
  readonly className?: string;
}) {
  const radius = 50 - props.strokeWidth / 2;
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      className={cn("-rotate-90 shrink-0", toneClassName(props.summary), props.className)}
    >
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={props.strokeWidth}
        className="opacity-20"
      />
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={props.strokeWidth}
        pathLength={100}
        strokeDasharray={`${props.summary.percent} 100`}
      />
    </svg>
  );
}

const itemLabel = (item: ProgressItem) => `${item.project} · ${item.batch}`;

function ProgressDetails(props: {
  readonly items: ReadonlyArray<ProgressItem>;
  readonly summary: ProgressSummary;
  readonly readAt: number;
  readonly unreachable: boolean;
}) {
  const { items, summary, readAt, unreachable } = props;
  const gt = useGT();
  const m = useMessages();
  const counts = [
    summary.active > 0 ? gt`${{ count: summary.active }} in progress` : null,
    summary.review > 0 ? gt`${{ count: summary.review }} to review` : null,
    summary.blocked > 0 ? gt`${{ count: summary.blocked }} blocked` : null,
    summary.waiting > 0 ? gt`${{ count: summary.waiting }} waiting` : null,
  ].filter((count) => count !== null);
  const doneOf = `${summary.done}/${summary.total} ${summary.unit}`;
  return (
    <div className="flex min-w-48 flex-col gap-1.5 py-0.5 text-xs">
      <div className="flex items-baseline justify-between gap-4 font-medium">
        <span>{items.length === 1 ? itemLabel(items[0]!) : <T>All projects</T>}</span>
        <span className="tabular-nums">
          {summary.percent}% · {doneOf}
        </span>
      </div>
      {items.length > 1 ? (
        <ul className="flex flex-col gap-1 border-t pt-1.5">
          {items.map((item) => {
            const own = summarizeProgress([item], readAt);
            return (
              <li
                key={item.project}
                className={cn("flex items-center gap-2", !item.running && "text-muted-foreground")}
              >
                {own ? <ProgressRing summary={own} strokeWidth={18} className="size-3" /> : null}
                <span className="min-w-0 flex-1 wrap-anywhere">{itemLabel(item)}</span>
                <span className="shrink-0 tabular-nums">
                  {!item.running
                    ? gt({ context: "work that is paused" })`paused`
                    : own?.remainingMs != null
                      ? `≈ ${formatDuration(own.remainingMs, m)}`
                      : null}
                </span>
                <span className="shrink-0 tabular-nums">
                  {item.done}/{item.total}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {counts.length > 0 ? <p className="text-muted-foreground">{counts.join(" · ")}</p> : null}
      {summary.remainingMs !== null ? (
        <p>
          {summary.remainingIsFloor
            ? gt`At least ${{ duration: formatDuration(summary.remainingMs, m) }} left at the pace so far`
            : gt`About ${{ duration: formatDuration(summary.remainingMs, m) }} left at the pace so far`}
        </p>
      ) : null}
      {unreachable ? (
        <p className="text-warning">
          {gt`The board does not answer. Figures from ${{ when: formatRelativeTimeLabel(new Date(readAt).toISOString(), m) }}`}
        </p>
      ) : summary.updatedAt ? (
        <p className={summary.stale ? "text-warning" : "text-muted-foreground"}>
          {summary.stale
            ? gt`No news for long, last event ${{ when: formatRelativeTimeLabel(summary.updatedAt, m) }}`
            : gt`Last event ${{ when: formatRelativeTimeLabel(summary.updatedAt, m) }}`}
        </p>
      ) : null}
    </div>
  );
}

/** The percentage beside a thread's time, for the threads that follow a board. */
export function ThreadProgressBadge(props: { readonly threadKey: string }) {
  const gt = useGT();
  const view = useThreadProgressView(props.threadKey);
  if (!view) return null;
  const { summary } = view;
  return (
    <SharedTooltipTrigger
      side="top"
      label={view.details}
      render={
        <span
          role="img"
          aria-label={gt`${{ percent: summary.percent }}% done`}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-xs tabular-nums",
            summary.stale ? "text-muted-foreground/60" : "text-secondary-label",
          )}
        />
      }
    >
      <ProgressRing summary={summary} strokeWidth={18} className="size-3" />
      {summary.percent}%
    </SharedTooltipTrigger>
  );
}

export const botProgressId = (threadKey: string) => `bot-progress-${threadKey}`;

/** A bot's avatar inside its progress ring, with the percentage over its lower edge. */
export function BotProgress(props: { readonly threadKey: string; readonly children: ReactNode }) {
  const gt = useGT();
  const view = useThreadProgressView(props.threadKey);
  if (!view) return props.children;
  const { summary } = view;
  return (
    <span className="relative mb-1 flex">
      {props.children}
      <ProgressRing summary={summary} strokeWidth={6} className="absolute -inset-1 size-12" />
      <span
        id={botProgressId(props.threadKey)}
        aria-label={gt`${{ percent: summary.percent }}% done`}
        role="img"
        className={cn(
          "absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-sidebar px-1 text-2xs leading-3.5 font-medium tabular-nums",
          summary.stale ? "text-muted-foreground/60" : "text-sidebar-foreground",
        )}
      >
        {summary.percent}%
      </span>
    </span>
  );
}

export function BotTooltip(props: { readonly threadKey: string; readonly title: string }) {
  const view = useThreadProgressView(props.threadKey);
  if (!view) return props.title;
  return (
    <div className="flex flex-col gap-1.5">
      <span>{props.title}</span>
      {view.details}
    </div>
  );
}

import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ProjectIconOverride } from "@t3tools/contracts";

import { cn } from "~/lib/utils";
import { usePinnedThreadStyleStore } from "../../pinnedThreadStyleStore";
import type { SidebarThreadSummary } from "../../types";
import { ProjectFavicon } from "../ProjectFavicon";

/** How one row draws itself; everything is off for unpinned threads and with the Labs switch off. */
export function usePinnedThreadStyle(threadKey: string, pinned: boolean) {
  const highlight = usePinnedThreadStyleStore((state) => state.enabled && pinned);
  const largeIcon = usePinnedThreadStyleStore(
    (state) => state.enabled && state.largeIcon && pinned,
  );
  const icon = usePinnedThreadStyleStore((state) =>
    state.enabled && pinned ? (state.icons[threadKey] ?? null) : null,
  );
  return { highlight, largeIcon, icon };
}

/** The thread's chosen icon, else its project's. */
export function PinnedThreadIcon(props: {
  icon: ProjectIconOverride | null;
  thread: SidebarThreadSummary;
  project: EnvironmentProject | null;
  fallbackProjects?: ReadonlyArray<EnvironmentProject> | undefined;
  className?: string | undefined;
}) {
  if (props.icon !== null) {
    // A chosen icon draws from itself alone, so a thread without a loaded project keeps it.
    return (
      <ProjectFavicon
        project={{
          environmentId: props.thread.environmentId,
          workspaceRoot: props.project?.workspaceRoot ?? "",
          title: props.thread.title,
          faviconPath: null,
          projectIcon: props.icon,
        }}
        className={props.className}
      />
    );
  }
  return props.project ? (
    <ProjectFavicon
      project={props.project}
      fallbackProjects={props.fallbackProjects ?? []}
      className={props.className}
    />
  ) : null;
}

/** The accent bar at a highlighted row's start edge. Its row must be positioned. */
export function PinnedThreadAccent() {
  return (
    <span
      aria-hidden
      data-testid="sidebar-pinned-accent"
      className="pointer-events-none absolute inset-y-1 start-0 w-0.75 rounded-full bg-primary"
    />
  );
}

export const pinnedThreadSurfaceClassName = cn(
  "bg-primary/8 text-sidebar-foreground hover:bg-primary/14",
);

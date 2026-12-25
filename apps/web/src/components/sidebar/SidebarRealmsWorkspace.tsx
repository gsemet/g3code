import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { THREAD_LIST_SETTLED_PAGE_COUNT } from "@t3tools/client-runtime/state/thread-list";
import type { ContextMenuItem, ContextMenuSource } from "@t3tools/contracts/ipc";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  MAX_REALM_FOLDERS,
  MAX_REALMS,
  type RealmConfig,
  type RealmFolderConfig,
} from "../../lib/realmSchema";
import { toastManager } from "../ui/toast";
import { stackedThreadToast } from "../ui/toastHelpers";
import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";
import { T, useGT } from "gt-react";
import {
  ArrowUpToLineIcon,
  ChevronDownIcon,
  FolderPlusIcon,
  LayersIcon,
  LocateFixedIcon,
  PencilIcon,
  PlusIcon,
} from "lucide-react";
import { type DragEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { contextMenuSourceOf } from "../../contextMenuSource";
import { updateRealmData, useRealmDataStore } from "../../realmDataStore";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  addFolderToList,
  assignProjectInFolderList,
  buildRealmHierarchyTree,
  computeInactiveRealmActivity,
  computeRealmFolderActivityCounts,
  computeRealmMenuStats,
  computeRealmProjectActivityCounts,
  deleteRealm,
  findThreadHierarchyPath,
  findRealmContainingThread,
  isThreadInRealm,
  isThreadUnassigned,
  isUnassignedRealmId,
  moveFolderInList,
  moveProjectBetweenRealms,
  partitionRealmActivityThreads,
  patchDeleteScopedFolder,
  patchReorderProject,
  patchReorderThread,
  patchScopedFolders,
  patchThreadFolderOverride,
  placeFolderInList,
  resolveActiveRealm,
  resolveFolderOwnerScope,
  resolveMergedRealmFolders,
  resolveRealmScopedProjectKeys,
  resolveRealmSwitchTargetThread,
  UNASSIGNED_REALM_ID,
  updateFolderInList,
  upsertRealm,
  type InactiveRealmActivity,
  type RealmActivityBuckets,
  type RealmFolderActivityCounts,
  type RealmFolderDropPlacement,
  type RealmHierarchyFolderNode,
  type RealmHierarchyProjectNode,
  type RealmHierarchyTree,
  type RealmMenuStats,
  type RealmProjectDropPlacement,
} from "../../lib/realms";
import { cn } from "../../lib/utils";
import { readLocalApi } from "../../localApi";
import { useRealmUiStore } from "../../realmUiStore";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useUiStateStore } from "../../uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { RealmPaneResizeHandle } from "./RealmPaneResizeHandle";
import { groupIconColor } from "../../projectIconColors";
import { useGroupTintEnabled } from "../../hooks/useGroupTint";
import { REALM_FOLDER_TINT_CLASS_NAMES } from "./realmFolderTint";
import { REALM_STATUS_DOT_CLASS_NAME } from "./realmStatusDot";
import {
  RealmEditorDialog,
  RealmFolderDialog,
  RealmFolderGlyph,
  type RealmFolderParentOption,
} from "./SidebarRealmsDialogs";

const REALM_DRAG_MIME = "application/x-t3-realm-drag";

function folderContainsId<
  TGroup extends SidebarProjectSnapshot,
  TThread extends EnvironmentThreadShell,
>(folder: RealmHierarchyFolderNode<TGroup, TThread>, candidateId: string): boolean {
  if (folder.id === candidateId) return true;
  return folder.folders.some((child) => folderContainsId(child, candidateId));
}

/** The part of a project shown outside its own folder: the threads moved there. */
interface ProjectSlice {
  readonly folderId: string | null;
  readonly threadKeys: ReadonlyArray<string>;
}

type RealmDragPayload =
  | { readonly kind: "project"; readonly projectKey: string }
  | { readonly kind: "folder"; readonly folderId: string }
  | {
      readonly kind: "thread";
      readonly threadKey: string;
      readonly projectKey: string;
      readonly containerFolderId: string | null;
    };

function writeRealmDragPayload(event: DragEvent<HTMLElement>, payload: RealmDragPayload): void {
  event.dataTransfer.effectAllowed = "move";
  try {
    event.dataTransfer.setData(REALM_DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData(
      "text/plain",
      payload.kind === "project"
        ? payload.projectKey
        : payload.kind === "folder"
          ? payload.folderId
          : payload.threadKey,
    );
  } catch {}
}

function readRealmDragPayload(
  event: DragEvent<HTMLElement>,
  fallback: RealmDragPayload | null,
): RealmDragPayload | null {
  try {
    const raw = event.dataTransfer.getData(REALM_DRAG_MIME);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RealmDragPayload>;
      if (parsed.kind === "project" && typeof parsed.projectKey === "string") {
        return { kind: "project", projectKey: parsed.projectKey };
      }
      if (parsed.kind === "folder" && typeof parsed.folderId === "string") {
        return { kind: "folder", folderId: parsed.folderId };
      }
      if (
        parsed.kind === "thread" &&
        typeof parsed.threadKey === "string" &&
        typeof parsed.projectKey === "string"
      ) {
        return {
          kind: "thread",
          threadKey: parsed.threadKey,
          projectKey: parsed.projectKey,
          containerFolderId:
            typeof parsed.containerFolderId === "string" ? parsed.containerFolderId : null,
        };
      }
    }
  } catch {}
  return fallback;
}

/** Rounded L-shaped tree connector matching Thread Groups' branch rail. */
function RealmTreeBranchConnector(props: {
  readonly isLast: boolean;
  readonly tinted?: boolean | undefined;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute start-3 -top-px bottom-0 w-2.5",
        props.tinted ? "text-(--folder-tint) opacity-70" : "text-sidebar-foreground opacity-20",
      )}
    >
      {props.isLast ? null : <span className="absolute inset-y-0 start-0 w-px bg-current" />}
      <span className="absolute start-0 top-0 h-[calc(--spacing(3)+1px)] w-full rounded-es border-s border-b border-current" />
    </span>
  );
}

function RealmActivityCountBadges(props: {
  readonly counts: RealmFolderActivityCounts;
  readonly testId?: string;
  readonly className?: string;
}) {
  const gt = useGT();
  if (props.counts.waiting === 0 && props.counts.working === 0) return null;
  const labelParts = [
    props.counts.needsInput > 0 ? gt`${{ count: props.counts.needsInput }} need input` : null,
    props.counts.unread > 0 ? gt`${{ count: props.counts.unread }} unread` : null,
    props.counts.working > 0 ? gt`${{ count: props.counts.working }} working` : null,
  ].filter((part): part is string => part !== null);

  const tooltip = (
    <div className="flex flex-col gap-0.5 text-2xs">
      {props.counts.needsInput > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn("size-1.5 shrink-0 rounded-full", REALM_STATUS_DOT_CLASS_NAME.attention)}
          />
          <span>{gt`${{ count: props.counts.needsInput }} need input`}</span>
        </span>
      ) : null}
      {props.counts.unread > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn("size-1.5 shrink-0 rounded-full", REALM_STATUS_DOT_CLASS_NAME.unread)}
          />
          <span>{gt`${{ count: props.counts.unread }} unread / ready`}</span>
        </span>
      ) : null}
      {props.counts.working > 0 ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn("size-1.5 shrink-0 rounded-full", REALM_STATUS_DOT_CLASS_NAME.working)}
          />
          <span>{gt`${{ count: props.counts.working }} working`}</span>
        </span>
      ) : null}
    </div>
  );

  return (
    <SharedTooltipTrigger
      render={
        <span
          data-testid={props.testId}
          aria-label={labelParts.join(" · ")}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 text-2xs font-normal tabular-nums text-sidebar-muted-foreground",
            props.className,
          )}
        />
      }
      label={tooltip}
    >
      {props.counts.waiting > 0 ? (
        <span className="inline-flex items-center gap-0.5">
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              REALM_STATUS_DOT_CLASS_NAME[props.counts.hasNeedsInput ? "attention" : "unread"],
            )}
          />
          <span>{props.counts.waiting}</span>
        </span>
      ) : null}
      {props.counts.working > 0 ? (
        <span className="inline-flex items-center gap-0.5">
          <span
            className={cn("size-1.5 shrink-0 rounded-full", REALM_STATUS_DOT_CLASS_NAME.working)}
          />
          <span>{props.counts.working}</span>
        </span>
      ) : null}
    </SharedTooltipTrigger>
  );
}

function RealmStatsTooltipContent(props: {
  readonly title: string;
  readonly stats: RealmMenuStats;
  readonly otherSummary?: InactiveRealmActivity | null;
}) {
  const gt = useGT();
  return (
    <div className="flex flex-col gap-1 text-2xs">
      <div className="font-medium text-foreground">{props.title}</div>
      <div className="text-muted-foreground">
        {gt`${{ total: props.stats.totalProjects }} projects · ${{ active: props.stats.activeProjects }} active · ${{ threads: props.stats.openThreads }} open threads`}
      </div>
      {props.stats.needsInput > 0 || props.stats.unread > 0 || props.stats.working > 0 ? (
        <div className="flex flex-col gap-0.5">
          {props.stats.needsInput > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  REALM_STATUS_DOT_CLASS_NAME.attention,
                )}
              />
              <span>{gt`${{ count: props.stats.needsInput }} need input`}</span>
            </span>
          ) : null}
          {props.stats.unread > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn("size-1.5 shrink-0 rounded-full", REALM_STATUS_DOT_CLASS_NAME.unread)}
              />
              <span>{gt`${{ count: props.stats.unread }} unread / ready`}</span>
            </span>
          ) : null}
          {props.stats.working > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  REALM_STATUS_DOT_CLASS_NAME.working,
                )}
              />
              <span>{gt`${{ count: props.stats.working }} working`}</span>
            </span>
          ) : null}
        </div>
      ) : null}
      {props.otherSummary ? (
        <div className="border-t border-border/60 pt-1 text-muted-foreground">
          {gt`Other realms: ${{ count: props.otherSummary.count }} active`}
        </div>
      ) : null}
    </div>
  );
}

function RealmItemActivityPill(props: { readonly stats: RealmMenuStats }) {
  if (props.stats.activeProjects === 0 && props.stats.dot === null) return null;
  return (
    <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-2xs tabular-nums text-sidebar-muted-foreground">
      {props.stats.dot ? (
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            REALM_STATUS_DOT_CLASS_NAME[props.stats.dot],
          )}
        />
      ) : props.stats.activeProjects > 0 ? (
        <span className="size-1.5 shrink-0 rounded-full bg-sidebar-muted-foreground/50" />
      ) : null}
      <span>{props.stats.activeProjects}</span>
    </span>
  );
}

function buildFolderParentOptions(
  folders: ReadonlyArray<RealmFolderConfig>,
  excludeFolderId: string | null,
): RealmFolderParentOption[] {
  const excluded = new Set<string>();
  if (excludeFolderId) {
    excluded.add(excludeFolderId);
    let added = true;
    while (added) {
      added = false;
      for (const folder of folders) {
        if (
          folder.parentFolderId &&
          excluded.has(folder.parentFolderId) &&
          !excluded.has(folder.id)
        ) {
          excluded.add(folder.id);
          added = true;
        }
      }
    }
  }
  const byParent = new Map<string | null, RealmFolderConfig[]>();
  const validIds = new Set(folders.map((folder) => folder.id));
  for (const folder of folders) {
    if (excluded.has(folder.id)) continue;
    const parentId =
      folder.parentFolderId &&
      validIds.has(folder.parentFolderId) &&
      !excluded.has(folder.parentFolderId)
        ? folder.parentFolderId
        : null;
    const list = byParent.get(parentId);
    if (list) list.push(folder);
    else byParent.set(parentId, [folder]);
  }
  const options: RealmFolderParentOption[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const folder of byParent.get(parentId) ?? []) {
      const prefix = depth > 0 ? `${"\u00A0\u00A0".repeat(depth)}↳ ` : "";
      options.push({ id: folder.id, label: `${prefix}${folder.name}` });
      visit(folder.id, depth + 1);
    }
  };
  visit(null, 0);
  return options;
}

function dotPriority(dot: ProjectFolderDot): number {
  switch (dot) {
    case "attention":
      return 4;
    case "failed":
      return 3;
    case "unread":
      return 2;
    case "working":
      return 1;
  }
}

function summarizeInactiveActivity(
  activityByRealmId: ReadonlyMap<string, InactiveRealmActivity>,
): InactiveRealmActivity | null {
  let count = 0;
  let topDot: ProjectFolderDot | null = null;
  for (const entry of activityByRealmId.values()) {
    count += entry.count;
    if (topDot === null || dotPriority(entry.dot) > dotPriority(topDot)) topDot = entry.dot;
  }
  return topDot !== null && count > 0 ? { count, dot: topDot } : null;
}

/** The active realm in one line; the menu switches, edits and creates realms. */
function SidebarRealmSelect(props: {
  readonly realms: ReadonlyArray<RealmConfig>;
  readonly activeRealm: RealmConfig | null;
  readonly isUnassignedRealm: boolean;
  readonly menuStats: {
    readonly all: RealmMenuStats;
    readonly unassigned: RealmMenuStats;
    readonly byRealmId: ReadonlyMap<string, RealmMenuStats>;
  };
  readonly activityByRealmId: ReadonlyMap<string, InactiveRealmActivity>;
  readonly onSelectRealm: (realmId: string | null) => void;
  readonly onCreateRealm: () => void;
  readonly onEditRealm: (realm: RealmConfig) => void;
}) {
  const gt = useGT();
  const summary = summarizeInactiveActivity(props.activityByRealmId);
  const activeRealm = props.activeRealm;
  const activeTitle =
    activeRealm?.name ?? (props.isUnassignedRealm ? gt`Projects without Realms` : gt`All projects`);
  const activeStats =
    activeRealm !== null
      ? (props.menuStats.byRealmId.get(activeRealm.id) ?? props.menuStats.all)
      : props.isUnassignedRealm
        ? props.menuStats.unassigned
        : props.menuStats.all;
  const selectedValue = activeRealm?.id ?? (props.isUnassignedRealm ? UNASSIGNED_REALM_ID : "all");

  return (
    <div data-testid="sidebar-realms-section" className="flex">
      <Menu>
        <SharedTooltipTrigger
          side="right"
          label={
            <RealmStatsTooltipContent
              title={activeTitle}
              stats={activeStats}
              otherSummary={summary}
            />
          }
          render={
            <MenuTrigger
              render={
                <button
                  type="button"
                  aria-label={gt`Realms`}
                  className="flex h-6 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs font-medium text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              }
            />
          }
        >
          <LayersIcon className="size-3.5 shrink-0 text-sidebar-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-normal text-sidebar-muted-foreground">
              <T>Realm:</T>{" "}
            </span>
            {activeTitle}
          </span>
          {activeStats.activeProjects > 0 || activeStats.dot !== null ? (
            <RealmItemActivityPill stats={activeStats} />
          ) : summary ? (
            <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-sidebar-muted-foreground">
              <span
                className={cn("size-1.5 rounded-full", REALM_STATUS_DOT_CLASS_NAME[summary.dot])}
              />
              <span>{summary.count}</span>
            </span>
          ) : null}
          <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-sidebar-muted-foreground" />
        </SharedTooltipTrigger>
        <MenuPopup align="start">
          <MenuRadioGroup
            value={selectedValue}
            onValueChange={(value) => props.onSelectRealm(value === "all" ? null : String(value))}
          >
            <MenuRadioItem value={UNASSIGNED_REALM_ID} closeOnClick>
              <SharedTooltipTrigger
                side="right"
                label={
                  <RealmStatsTooltipContent
                    title={gt`Projects without Realms`}
                    stats={props.menuStats.unassigned}
                  />
                }
                render={<span className="flex w-full min-w-0 items-center gap-2" />}
              >
                <span className="min-w-0 flex-1 truncate">
                  <T>Projects without Realms</T>
                </span>
                <RealmItemActivityPill stats={props.menuStats.unassigned} />
              </SharedTooltipTrigger>
            </MenuRadioItem>
            <MenuRadioItem value="all" closeOnClick>
              <SharedTooltipTrigger
                side="right"
                label={
                  <RealmStatsTooltipContent title={gt`All projects`} stats={props.menuStats.all} />
                }
                render={<span className="flex w-full min-w-0 items-center gap-2" />}
              >
                <span className="min-w-0 flex-1 truncate">
                  <T>All projects</T>
                </span>
                <RealmItemActivityPill stats={props.menuStats.all} />
              </SharedTooltipTrigger>
            </MenuRadioItem>
            {props.realms.length > 0 ? <MenuSeparator /> : null}
            {props.realms.map((realm) => {
              const stats = props.menuStats.byRealmId.get(realm.id) ?? {
                totalProjects: realm.projectKeys.length,
                activeProjects: 0,
                openThreads: 0,
                needsInput: 0,
                unread: 0,
                working: 0,
                dot: null,
              };
              return (
                <MenuRadioItem key={realm.id} value={realm.id} closeOnClick>
                  <SharedTooltipTrigger
                    side="right"
                    label={<RealmStatsTooltipContent title={realm.name} stats={stats} />}
                    render={<span className="flex w-full min-w-0 items-center gap-2" />}
                  >
                    <span className="min-w-0 flex-1 truncate">{realm.name}</span>
                    <RealmItemActivityPill stats={stats} />
                  </SharedTooltipTrigger>
                </MenuRadioItem>
              );
            })}
          </MenuRadioGroup>
          <MenuSeparator />
          {activeRealm ? (
            <MenuItem onClick={() => props.onEditRealm(activeRealm)}>
              <PencilIcon />
              <T>Edit realm</T>
            </MenuItem>
          ) : null}
          <MenuItem onClick={props.onCreateRealm}>
            <PlusIcon />
            <T>New realm</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}

function threadRowSelector(threadKey: string) {
  return `[data-sidebar-row="${CSS.escape(threadKey)}"]`;
}

/**
 * Keeps the open thread's row on screen in every list that shows it: when it is opened, and again
 * each time it changes place. A user's own scroll moves no row, so it stays where they put it.
 */
function useFollowSelectedRow(
  containerRef: RefObject<HTMLElement | null>,
  routeThreadKey: string | null,
) {
  const placesRef = useRef(new Map<Element, string>());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the row's place in the DOM, known only after each render
  useEffect(() => {
    const places = new Map<Element, string>();
    const rows =
      routeThreadKey === null
        ? undefined
        : containerRef.current?.querySelectorAll(threadRowSelector(routeThreadKey));
    for (const row of rows ?? []) {
      const list = row.closest('[data-slot="scroll-area-viewport"]');
      if (list === null) continue;
      const offset =
        row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      const place = `${routeThreadKey}@${Math.round(offset)}`;
      if (placesRef.current.get(list) !== place) row.scrollIntoView({ block: "nearest" });
      places.set(list, place);
    }
    placesRef.current = places;
  });
}

function RealmThreadSlot(props: {
  readonly thread: EnvironmentThreadShell;
  readonly projectKey: string;
  readonly containerFolderId: string | null;
  readonly isRevealed: boolean;
  readonly isNested?: boolean | undefined;
  readonly isLast?: boolean | undefined;
  readonly tinted?: boolean | undefined;
  readonly isDraggingThis?: boolean | undefined;
  readonly dropPlacement?: RealmProjectDropPlacement | null;
  readonly onDragStart?: (event: DragEvent<HTMLLIElement>) => void;
  readonly onDragEnd?: () => void;
  readonly onDragOver?: (event: DragEvent<HTMLLIElement>) => void;
  readonly onDragLeave?: (event: DragEvent<HTMLLIElement>) => void;
  readonly onDrop?: (event: DragEvent<HTMLLIElement>) => void;
  readonly children: ReactNode;
}) {
  const key = scopedThreadKey(scopeThreadRef(props.thread.environmentId, props.thread.id));
  const [el, setEl] = useState<HTMLLIElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the row into view once its thread is revealed
  useEffect(() => {
    if (!props.isRevealed || !el) return;
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [el, props.isRevealed]);
  return (
    <li
      ref={setEl}
      draggable
      data-realm-thread-key={key}
      data-realm-project-key={props.projectKey}
      data-realm-folder-id={props.containerFolderId ?? "root"}
      data-realm-revealed={props.isRevealed ? "true" : undefined}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      onDragOver={props.onDragOver}
      onDragLeave={props.onDragLeave}
      onDrop={props.onDrop}
      className={cn(
        "relative list-none rounded-md transition-shadow",
        props.isNested && "ps-6",
        props.isDraggingThis && "opacity-50",
        props.isRevealed &&
          cn(
            "after:pointer-events-none after:absolute after:inset-y-0 after:end-0 after:rounded-md after:bg-accent/10 after:ring-2 after:ring-inset after:ring-ring/80",
            // The frame stops short of the branch connector in the indent.
            props.isNested ? "after:start-6" : "after:start-0",
          ),
      )}
    >
      {props.isNested ? (
        <RealmTreeBranchConnector isLast={Boolean(props.isLast)} tinted={props.tinted} />
      ) : null}
      {props.dropPlacement ? (
        <span
          aria-hidden
          data-testid={`sidebar-realm-thread-drop-indicator:${key}:${props.dropPlacement}`}
          className={cn(
            "pointer-events-none absolute z-10 h-0.5 rounded-full bg-ring",
            props.isNested ? "start-6 end-1.5" : "inset-x-1.5",
            props.dropPlacement === "before" ? "-top-px" : "-bottom-px",
          )}
        />
      ) : null}
      <ul role="presentation" className="flex flex-col">
        {props.children}
      </ul>
    </li>
  );
}

type FolderDropTarget =
  | { readonly kind: "root" }
  | {
      readonly kind: "folder";
      readonly folderId: string;
      readonly placement: RealmFolderDropPlacement;
    }
  | {
      readonly kind: "project";
      readonly projectKey: string;
      readonly containerFolderId: string | null;
      readonly placement: RealmProjectDropPlacement;
    }
  | {
      readonly kind: "thread";
      readonly threadKey: string;
      readonly containerFolderId: string | null;
      readonly placement: RealmProjectDropPlacement;
    };

function sameFolderDropTarget(a: FolderDropTarget | null, b: FolderDropTarget | null): boolean {
  if (a === b) return true;
  if (a === null || b === null || a.kind !== b.kind) return false;
  if (a.kind === "root") return true;
  if (a.kind === "folder" && b.kind === "folder") {
    return a.folderId === b.folderId && a.placement === b.placement;
  }
  if (a.kind === "project" && b.kind === "project") {
    return (
      a.projectKey === b.projectKey &&
      a.containerFolderId === b.containerFolderId &&
      a.placement === b.placement
    );
  }
  if (a.kind === "thread" && b.kind === "thread") {
    return (
      a.threadKey === b.threadKey &&
      a.containerFolderId === b.containerFolderId &&
      a.placement === b.placement
    );
  }
  return false;
}

function SidebarFoldersHierarchySection(props: {
  readonly tree: RealmHierarchyTree<SidebarProjectSnapshot, EnvironmentThreadShell>;
  readonly hasActiveRealm: boolean;
  readonly collapsed: boolean;
  readonly collapsedMap: Readonly<Record<string, boolean>>;
  readonly lastVisitedAtById: Readonly<Record<string, string>>;
  readonly revealedThreadKey: string | null;
  readonly routeThreadKey: string | null;
  readonly pinnedThreadKeys: ReadonlySet<string>;
  readonly dragPayload: RealmDragPayload | null;
  readonly draftsSlot?: ReactNode;
  readonly onToggleCollapsed: () => void;
  readonly onToggleNode: (nodeKey: string) => void;
  readonly onAddFolder: (parentFolderId: string | null) => void;
  readonly onDragStartPayload: (payload: RealmDragPayload) => void;
  readonly onDragEndPayload: () => void;
  readonly onDropProjectOnFolder: (projectKey: string, folderId: string | null) => void;
  readonly onDropProjectOnProject: (input: {
    readonly projectKey: string;
    readonly targetFolderId: string | null;
    readonly targetProjectKey: string;
    readonly placement: RealmProjectDropPlacement;
  }) => void;
  readonly onDropFolderOnRoot: (folderId: string) => void;
  readonly onDropFolderOnFolder: (input: {
    readonly folderId: string;
    readonly targetFolderId: string;
    readonly placement: RealmFolderDropPlacement;
  }) => void;
  readonly onDropThreadOnFolder: (threadKey: string, folderId: string | null) => void;
  readonly onDropThreadOnThread: (input: {
    readonly threadKey: string;
    readonly targetThreadKey: string;
    readonly sourceFolderId: string | null;
    readonly targetFolderId: string | null;
    readonly placement: RealmProjectDropPlacement;
    readonly visibleSiblingThreadKeys: ReadonlyArray<string>;
  }) => void;
  readonly onFolderContextMenu: (
    folder: RealmHierarchyFolderNode<SidebarProjectSnapshot, EnvironmentThreadShell>,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  readonly onProjectContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
    slice: ProjectSlice | null,
  ) => void;
  readonly onNewThreadInProject: (
    group: SidebarProjectSnapshot,
    virtualFolder?: string | null,
  ) => void;
  readonly renderThreadRow: (
    thread: EnvironmentThreadShell,
    section: "active",
    parentRowId?: string,
  ) => ReactNode;
}) {
  const gt = useGT();
  const folderColorsEnabled = useGroupTintEnabled();
  const [dropTarget, setDropTarget] = useState<FolderDropTarget | null>(null);
  const activeDropTarget = props.dragPayload !== null ? dropTarget : null;
  const setDropTargetIfChanged = (next: FolderDropTarget | null) => {
    setDropTarget((current) => (sameFolderDropTarget(current, next) ? current : next));
  };

  const renderThreadNode = (input: {
    readonly thread: EnvironmentThreadShell;
    readonly projectKey: string;
    readonly containerFolderId: string | null;
    readonly siblingThreadKeys: ReadonlyArray<string>;
    readonly parentRowId: string;
    readonly isNested: boolean;
    readonly isLast?: boolean;
    readonly parentTinted?: boolean;
  }): ReactNode => {
    const key = scopedThreadKey(scopeThreadRef(input.thread.environmentId, input.thread.id));
    const isDraggingThread = props.dragPayload?.kind === "thread";
    const draggedThread = isDraggingThread ? props.dragPayload : null;
    const isDraggingThis = draggedThread?.threadKey === key;
    const threadDropPlacement =
      activeDropTarget?.kind === "thread" &&
      activeDropTarget.threadKey === key &&
      activeDropTarget.containerFolderId === input.containerFolderId
        ? activeDropTarget.placement
        : null;
    const isThreadDropNoOp = (
      dragged: Extract<RealmDragPayload, { readonly kind: "thread" }>,
      placement: RealmProjectDropPlacement,
    ) => {
      if (dragged.threadKey === key || dragged.projectKey !== input.projectKey) return true;
      // Pinned threads stay above the others, so a drag cannot cross that line.
      if (props.pinnedThreadKeys.has(dragged.threadKey) !== props.pinnedThreadKeys.has(key)) {
        return true;
      }
      if (dragged.containerFolderId !== input.containerFolderId) return false;
      const draggedIndex = input.siblingThreadKeys.indexOf(dragged.threadKey);
      const targetIndex = input.siblingThreadKeys.indexOf(key);
      if (draggedIndex === -1 || targetIndex === -1) return false;
      return (
        (placement === "before" && draggedIndex === targetIndex - 1) ||
        (placement === "after" && draggedIndex === targetIndex + 1)
      );
    };

    return (
      <RealmThreadSlot
        key={key}
        thread={input.thread}
        projectKey={input.projectKey}
        containerFolderId={input.containerFolderId}
        isRevealed={props.revealedThreadKey === key}
        isNested={input.isNested}
        isLast={input.isLast}
        tinted={input.parentTinted}
        isDraggingThis={isDraggingThis}
        dropPlacement={threadDropPlacement}
        onDragStart={(event) => {
          event.stopPropagation();
          const payload: RealmDragPayload = {
            kind: "thread",
            threadKey: key,
            projectKey: input.projectKey,
            containerFolderId: input.containerFolderId,
          };
          writeRealmDragPayload(event, payload);
          props.onDragStartPayload(payload);
        }}
        onDragEnd={() => {
          setDropTarget(null);
          props.onDragEndPayload();
        }}
        onDragOver={(event) => {
          if (draggedThread === null || draggedThread.projectKey !== input.projectKey) return;
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          const placement: RealmProjectDropPlacement =
            event.clientY < rect.top + rect.height / 2 ? "before" : "after";
          if (isThreadDropNoOp(draggedThread, placement)) {
            setDropTargetIfChanged(null);
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropTargetIfChanged({
            kind: "thread",
            threadKey: key,
            containerFolderId: input.containerFolderId,
            placement,
          });
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          if (
            dropTarget?.kind === "thread" &&
            dropTarget.threadKey === key &&
            dropTarget.containerFolderId === input.containerFolderId
          ) {
            setDropTarget(null);
          }
        }}
        onDrop={(event) => {
          const payload = readRealmDragPayload(event, props.dragPayload);
          if (payload?.kind !== "thread" || payload.projectKey !== input.projectKey) return;
          event.stopPropagation();
          setDropTarget(null);
          const rect = event.currentTarget.getBoundingClientRect();
          const placement: RealmProjectDropPlacement =
            event.clientY < rect.top + rect.height / 2 ? "before" : "after";
          if (isThreadDropNoOp(payload, placement)) return;
          event.preventDefault();
          props.onDropThreadOnThread({
            threadKey: payload.threadKey,
            targetThreadKey: key,
            sourceFolderId: payload.containerFolderId,
            targetFolderId: input.containerFolderId,
            placement,
            visibleSiblingThreadKeys: input.siblingThreadKeys,
          });
        }}
      >
        {props.renderThreadRow(input.thread, "active", input.parentRowId)}
      </RealmThreadSlot>
    );
  };

  const renderProjectNode = (
    node: RealmHierarchyProjectNode<SidebarProjectSnapshot, EnvironmentThreadShell>,
    containerFolderId: string | null,
    siblingProjectKeys: ReadonlyArray<string>,
    isNested: boolean,
    isLast = false,
    parentTinted = false,
  ): ReactNode => {
    const projectCollapseKey = node.isOverrideSlice
      ? `project:${containerFolderId ?? "root"}:${node.group.projectKey}`
      : `project:${node.group.projectKey}`;
    const isCollapsed = Boolean(props.collapsedMap[projectCollapseKey]);
    const parentRowId = node.isOverrideSlice
      ? `realm-project:${containerFolderId ?? "root"}:${node.group.projectKey}`
      : `realm-project:${node.group.projectKey}`;
    const hasOpen = node.openThreads.length > 0;
    const isDraggingProject = props.dragPayload?.kind === "project";
    const draggedProjectKey = isDraggingProject ? props.dragPayload.projectKey : null;
    const isDraggingThis = !node.isOverrideSlice && draggedProjectKey === node.group.projectKey;
    const projectDropPlacement =
      !node.isOverrideSlice &&
      activeDropTarget?.kind === "project" &&
      activeDropTarget.projectKey === node.group.projectKey &&
      activeDropTarget.containerFolderId === containerFolderId
        ? activeDropTarget.placement
        : null;
    const isProjectDropNoOp = (draggedKey: string, placement: RealmProjectDropPlacement) => {
      if (node.isOverrideSlice || draggedKey === node.group.projectKey) return true;
      const draggedIndex = siblingProjectKeys.indexOf(draggedKey);
      const targetIndex = siblingProjectKeys.indexOf(node.group.projectKey);
      if (draggedIndex === -1 || targetIndex === -1) return false;
      return (
        (placement === "before" && draggedIndex === targetIndex - 1) ||
        (placement === "after" && draggedIndex === targetIndex + 1)
      );
    };
    const projectColor = folderColorsEnabled
      ? groupIconColor(node.group.projectIcon ?? undefined)
      : undefined;
    const projectTint = projectColor ? REALM_FOLDER_TINT_CLASS_NAMES[projectColor] : undefined;
    const projectCounts = computeRealmProjectActivityCounts(node, props.lastVisitedAtById);
    const projectThreadKeys = node.openThreads.map((thread) =>
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    );
    return (
      <li
        key={projectCollapseKey}
        data-testid={`sidebar-realm-project:${node.group.projectKey}`}
        className={cn("group/realm-project relative list-none", isNested && "ps-6")}
      >
        {isNested ? <RealmTreeBranchConnector isLast={isLast} tinted={parentTinted} /> : null}
        <div
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            props.onProjectContextMenu(
              node.group,
              { x: event.clientX, y: event.clientY },
              contextMenuSourceOf(event),
              node.isOverrideSlice
                ? { folderId: containerFolderId, threadKeys: projectThreadKeys }
                : null,
            );
          }}
          onDragOver={(event) => {
            if (!isDraggingProject || draggedProjectKey === null) return;
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            const placement: RealmProjectDropPlacement =
              event.clientY < rect.top + rect.height / 2 ? "before" : "after";
            if (isProjectDropNoOp(draggedProjectKey, placement)) {
              setDropTargetIfChanged(null);
              return;
            }
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropTargetIfChanged({
              kind: "project",
              projectKey: node.group.projectKey,
              containerFolderId,
              placement,
            });
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            if (
              dropTarget?.kind === "project" &&
              dropTarget.projectKey === node.group.projectKey &&
              dropTarget.containerFolderId === containerFolderId
            ) {
              setDropTarget(null);
            }
          }}
          onDrop={(event) => {
            const payload = readRealmDragPayload(event, props.dragPayload);
            if (payload?.kind !== "project") return;
            event.stopPropagation();
            setDropTarget(null);
            const rect = event.currentTarget.getBoundingClientRect();
            const placement: RealmProjectDropPlacement =
              event.clientY < rect.top + rect.height / 2 ? "before" : "after";
            if (isProjectDropNoOp(payload.projectKey, placement)) return;
            event.preventDefault();
            props.onDropProjectOnProject({
              projectKey: payload.projectKey,
              targetFolderId: containerFolderId,
              targetProjectKey: node.group.projectKey,
              placement,
            });
          }}
          className={cn(
            "relative flex items-center",
            projectTint && ["rounded-md bg-(--folder-tint)/22", projectTint],
          )}
        >
          {projectDropPlacement !== null ? (
            <span
              aria-hidden
              data-testid={`sidebar-realm-project-drop-indicator:${node.group.projectKey}:${projectDropPlacement}`}
              className={cn(
                "pointer-events-none absolute inset-x-1.5 z-10 h-0.5 rounded-full bg-ring",
                projectDropPlacement === "before" ? "-top-px" : "-bottom-px",
              )}
            />
          ) : null}
          <button
            type="button"
            draggable={!node.isOverrideSlice}
            aria-expanded={!isCollapsed}
            onClick={() => props.onToggleNode(projectCollapseKey)}
            onDragStart={
              node.isOverrideSlice
                ? undefined
                : (event) => {
                    const payload: RealmDragPayload = {
                      kind: "project",
                      projectKey: node.group.projectKey,
                    };
                    writeRealmDragPayload(event, payload);
                    props.onDragStartPayload(payload);
                  }
            }
            onDragEnd={
              node.isOverrideSlice
                ? undefined
                : () => {
                    setDropTarget(null);
                    props.onDragEndPayload();
                  }
            }
            className={cn(
              "flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left text-xs font-medium text-sidebar-foreground/90 outline-none hover:bg-sidebar-row-hover group-hover/realm-project:pr-7 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isDraggingThis && "opacity-50",
            )}
          >
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
                isCollapsed && "-rotate-90",
              )}
            />
            <ProjectFavicon
              project={node.group}
              fallbackProjects={groupIconFallbacks(node.group.memberProjects, node.group)}
              className="size-3.5 shrink-0"
            />
            <span className="min-w-0 flex-1 truncate">{node.group.displayName}</span>
            <RealmActivityCountBadges
              counts={projectCounts}
              testId={`sidebar-realm-project-activity:${node.group.projectKey}`}
              className="group-hover/realm-project:hidden"
            />
          </button>
          <span className="absolute inset-y-0 right-0.5 flex items-center opacity-0 transition-opacity group-hover/realm-project:opacity-100 focus-within:opacity-100">
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`New thread in ${{ project: node.group.displayName }}`}
              onClick={() =>
                node.isOverrideSlice
                  ? props.onNewThreadInProject(node.group, containerFolderId)
                  : props.onNewThreadInProject(node.group)
              }
            >
              <PlusIcon className="size-3" />
            </Button>
          </span>
        </div>
        {!isCollapsed && hasOpen ? (
          <ul className="flex flex-col gap-px">
            {node.openThreads.map((thread, index) =>
              renderThreadNode({
                thread,
                projectKey: node.group.projectKey,
                containerFolderId,
                siblingThreadKeys: projectThreadKeys,
                parentRowId,
                isNested: true,
                isLast: index === node.openThreads.length - 1,
                parentTinted,
              }),
            )}
          </ul>
        ) : null}
      </li>
    );
  };

  const renderFolderNode = (
    folder: RealmHierarchyFolderNode<SidebarProjectSnapshot, EnvironmentThreadShell>,
    isNested: boolean,
    isLast = false,
    parentTinted = false,
  ): ReactNode => {
    const folderCollapseKey = `folder:${folder.id}`;
    const isCollapsed = Boolean(props.collapsedMap[folderCollapseKey]);
    const draggedFolderId =
      props.dragPayload?.kind === "folder" ? props.dragPayload.folderId : null;
    const draggedProjectKey =
      props.dragPayload?.kind === "project" ? props.dragPayload.projectKey : null;
    const isDraggingThis =
      props.dragPayload?.kind === "folder" && props.dragPayload.folderId === folder.id;
    const isProjectAlreadyInThisFolder =
      props.dragPayload?.kind === "project" &&
      folder.projects.some(
        (projectNode) =>
          !projectNode.isOverrideSlice && projectNode.group.projectKey === draggedProjectKey,
      );
    const isThreadAlreadyInThisFolder =
      props.dragPayload?.kind === "thread" && props.dragPayload.containerFolderId === folder.id;
    const isDescendantOfDraggedFolder =
      props.dragPayload?.kind === "folder" &&
      folderContainsId(folder, props.dragPayload.folderId) === false &&
      (() => {
        const findAndCheck = (
          nodes: ReadonlyArray<
            RealmHierarchyFolderNode<SidebarProjectSnapshot, EnvironmentThreadShell>
          >,
        ): boolean => {
          for (const node of nodes) {
            if (node.id === draggedFolderId) {
              return folderContainsId(node, folder.id);
            }
            if (findAndCheck(node.folders)) return true;
          }
          return false;
        };
        return findAndCheck(props.tree.folders);
      })();
    const canAcceptDrop =
      props.dragPayload !== null &&
      !isDraggingThis &&
      !isDescendantOfDraggedFolder &&
      !isProjectAlreadyInThisFolder &&
      !isThreadAlreadyInThisFolder;
    const folderDropPlacement =
      activeDropTarget?.kind === "folder" && activeDropTarget.folderId === folder.id
        ? activeDropTarget.placement
        : null;
    const resolveFolderDropPlacement = (
      event: DragEvent<HTMLDivElement>,
      payload: RealmDragPayload,
    ): RealmFolderDropPlacement => {
      if (payload.kind !== "folder") return "inside";
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1);
      if (ratio < 0.28) return "before";
      if (ratio > 0.72) return "after";
      return "inside";
    };
    const folderHomeProjectKeys = folder.projects
      .filter((projectNode) => !projectNode.isOverrideSlice)
      .map((projectNode) => projectNode.group.projectKey);
    const folderOrphanKeys = folder.orphanThreads.map((thread) =>
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    );
    const activityCounts = computeRealmFolderActivityCounts(folder, props.lastVisitedAtById);
    const hasChildren =
      folder.folders.length > 0 || folder.projects.length > 0 || folder.orphanThreads.length > 0;
    const folderColor = folder.color;
    const tint =
      folderColorsEnabled && folderColor ? REALM_FOLDER_TINT_CLASS_NAMES[folderColor] : undefined;
    const childTinted = Boolean(tint) || parentTinted;
    const hasTrailingProjects = folder.projects.length > 0;
    const hasTrailingOrphans = folder.orphanThreads.length > 0;
    return (
      <li
        key={folder.id}
        data-testid={`sidebar-realm-folder:${folder.id}`}
        className={cn("group/realm-folder relative list-none", isNested && "ps-6")}
      >
        {isNested ? <RealmTreeBranchConnector isLast={isLast} tinted={parentTinted} /> : null}
        <div className={tint}>
          <div
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              props.onFolderContextMenu(
                folder,
                { x: event.clientX, y: event.clientY },
                contextMenuSourceOf(event),
              );
            }}
            onDragOver={(event) => {
              if (props.dragPayload === null) return;
              event.stopPropagation();
              if (!canAcceptDrop) {
                setDropTargetIfChanged(null);
                return;
              }
              const placement = resolveFolderDropPlacement(event, props.dragPayload);
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropTargetIfChanged({ kind: "folder", folderId: folder.id, placement });
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              if (dropTarget?.kind === "folder" && dropTarget.folderId === folder.id) {
                setDropTarget(null);
              }
            }}
            onDrop={(event) => {
              const payload = readRealmDragPayload(event, props.dragPayload);
              setDropTarget(null);
              if (!payload) return;
              event.stopPropagation();
              if (!canAcceptDrop) return;
              event.preventDefault();
              if (payload.kind === "project") {
                props.onDropProjectOnFolder(payload.projectKey, folder.id);
              } else if (payload.kind === "thread") {
                props.onDropThreadOnFolder(payload.threadKey, folder.id);
              } else {
                const placement = resolveFolderDropPlacement(event, payload);
                props.onDropFolderOnFolder({
                  folderId: payload.folderId,
                  targetFolderId: folder.id,
                  placement,
                });
              }
            }}
            className={cn(
              "relative flex items-center rounded-md",
              tint && "bg-(--folder-tint)/22",
              tint && !isCollapsed && hasChildren && "rounded-b-none",
              folderDropPlacement === "inside" &&
                "bg-sidebar-row-selected/80 ring-2 ring-inset ring-ring",
            )}
          >
            {folderDropPlacement === "before" || folderDropPlacement === "after" ? (
              <span
                aria-hidden
                data-testid={`sidebar-realm-folder-drop-indicator:${folder.id}:${folderDropPlacement}`}
                className={cn(
                  "pointer-events-none absolute inset-x-1.5 z-10 h-0.5 rounded-full bg-ring",
                  folderDropPlacement === "before" ? "-top-px" : "-bottom-px",
                )}
              />
            ) : null}
            <button
              type="button"
              draggable
              aria-expanded={!isCollapsed}
              onClick={() => props.onToggleNode(folderCollapseKey)}
              onDragStart={(event) => {
                const payload: RealmDragPayload = { kind: "folder", folderId: folder.id };
                writeRealmDragPayload(event, payload);
                props.onDragStartPayload(payload);
              }}
              onDragEnd={() => {
                setDropTarget(null);
                props.onDragEndPayload();
              }}
              className={cn(
                "flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left text-xs font-medium text-sidebar-foreground outline-none hover:bg-sidebar-row-hover group-hover/realm-folder:pr-7 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                isDraggingThis && "opacity-50",
              )}
            >
              <ChevronDownIcon
                aria-hidden
                className={cn(
                  "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
                  isCollapsed && "-rotate-90",
                )}
              />
              <RealmFolderGlyph icon={folder.icon} color={folder.color} />
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              <RealmActivityCountBadges
                counts={activityCounts}
                testId={`sidebar-realm-folder-activity:${folder.id}`}
                className="group-hover/realm-folder:hidden"
              />
            </button>
            <span className="absolute inset-y-0 right-0.5 flex items-center opacity-0 transition-opacity group-hover/realm-folder:opacity-100 focus-within:opacity-100">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`New subfolder in ${{ folder: folder.name }}`}
                data-testid={`sidebar-realm-new-subfolder:${folder.id}`}
                onClick={() => props.onAddFolder(folder.id)}
              >
                <FolderPlusIcon className="size-3" />
              </Button>
            </span>
          </div>
          {!isCollapsed && hasChildren ? (
            <div className={cn(tint && "rounded-b-md bg-(--folder-tint)/10 pb-0.5")}>
              <ul className="flex flex-col gap-px">
                {folder.folders.map((child, index) =>
                  renderFolderNode(
                    child,
                    true,
                    !hasTrailingProjects &&
                      !hasTrailingOrphans &&
                      index === folder.folders.length - 1,
                    childTinted,
                  ),
                )}
                {folder.projects.map((projectNode, index) =>
                  renderProjectNode(
                    projectNode,
                    folder.id,
                    folderHomeProjectKeys,
                    true,
                    !hasTrailingOrphans && index === folder.projects.length - 1,
                    childTinted,
                  ),
                )}
                {folder.orphanThreads.map((thread, index) =>
                  renderThreadNode({
                    thread,
                    projectKey: `${thread.environmentId}:${thread.projectId}`,
                    containerFolderId: folder.id,
                    siblingThreadKeys: folderOrphanKeys,
                    parentRowId: `realm-folder:${folder.id}`,
                    isNested: true,
                    isLast: index === folder.orphanThreads.length - 1,
                    parentTinted: childTinted,
                  }),
                )}
              </ul>
            </div>
          ) : null}
        </div>
      </li>
    );
  };

  const rootHomeProjectKeys = props.tree.rootProjects
    .filter((projectNode) => !projectNode.isOverrideSlice)
    .map((projectNode) => projectNode.group.projectKey);
  const rootOrphanKeys = props.tree.rootOrphanThreads.map((thread) =>
    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
  );
  const isEmpty =
    props.tree.folders.length === 0 &&
    props.tree.rootProjects.length === 0 &&
    props.tree.rootOrphanThreads.length === 0;
  const handleRootDrop = (event: DragEvent<HTMLElement>) => {
    const payload = readRealmDragPayload(event, props.dragPayload);
    setDropTarget(null);
    if (!payload) return;
    event.preventDefault();
    if (payload.kind === "project") {
      props.onDropProjectOnFolder(payload.projectKey, null);
    } else if (payload.kind === "thread") {
      props.onDropThreadOnFolder(payload.threadKey, null);
    } else {
      props.onDropFolderOnRoot(payload.folderId);
    }
  };

  return (
    <div data-testid="sidebar-realm-folders-section" className="flex min-h-0 flex-1 flex-col">
      <div
        data-testid="sidebar-realm-folders-root-drop"
        onDragOver={(event) => {
          if (props.dragPayload === null) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropTargetIfChanged({ kind: "root" });
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          if (dropTarget?.kind === "root") setDropTarget(null);
        }}
        onDrop={handleRootDrop}
        className={cn(
          "flex shrink-0 items-center gap-0.5 rounded-md",
          activeDropTarget?.kind === "root" &&
            "bg-sidebar-row-selected/70 ring-2 ring-inset ring-ring",
        )}
      >
        <div className="min-w-0 flex-1">
          <CollapsibleSectionHeader
            variant="compact"
            expanded={!props.collapsed}
            onClick={props.onToggleCollapsed}
          >
            {gt({ context: "sidebar virtual folders section" })`Virtual Folders`}
          </CollapsibleSectionHeader>
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`New folder`}
          data-testid="sidebar-realm-new-folder-button"
          onClick={() => props.onAddFolder(null)}
        >
          <FolderPlusIcon className="size-3.5" />
        </Button>
      </div>
      {!props.collapsed ? (
        <ScrollArea
          hideScrollbars
          scrollFade
          scrollFadePadding={false}
          viewportTabIndex={-1}
          onDragOver={(event) => {
            if (props.dragPayload === null) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropTargetIfChanged({ kind: "root" });
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            if (dropTarget?.kind === "root") setDropTarget(null);
          }}
          onDrop={handleRootDrop}
          className="h-auto min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:[--fade-size:0.75rem]"
        >
          <div className="pb-1">
            {props.draftsSlot}
            {isEmpty ? (
              <p className="px-2 py-1.5 text-xs text-sidebar-muted-foreground">
                {props.hasActiveRealm ? (
                  <T>No projects in this realm yet.</T>
                ) : (
                  <T>No projects yet.</T>
                )}
              </p>
            ) : (
              <ul className="flex flex-col gap-px">
                {props.tree.folders.map((folder) => renderFolderNode(folder, false))}
                {props.tree.rootProjects.map((projectNode) =>
                  renderProjectNode(projectNode, null, rootHomeProjectKeys, false),
                )}
                {props.tree.rootOrphanThreads.map((thread) =>
                  renderThreadNode({
                    thread,
                    projectKey: `${thread.environmentId}:${thread.projectId}`,
                    containerFolderId: null,
                    siblingThreadKeys: rootOrphanKeys,
                    parentRowId: "realm-root",
                    isNested: false,
                  }),
                )}
              </ul>
            )}
            {props.dragPayload !== null ? (
              <div
                data-testid="sidebar-realm-root-drop-footer"
                onDragOver={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = "move";
                  setDropTargetIfChanged({ kind: "root" });
                }}
                onDrop={(event) => {
                  event.stopPropagation();
                  handleRootDrop(event);
                }}
                className={cn(
                  "mt-1.5 rounded-md border border-dashed px-2 py-1 text-center text-2xs transition-colors",
                  activeDropTarget?.kind === "root"
                    ? "border-ring bg-sidebar-row-selected/70 text-sidebar-foreground"
                    : "border-sidebar-border/80 text-sidebar-muted-foreground",
                )}
              >
                <T>Drop here to move to root</T>
              </div>
            ) : null}
          </div>
        </ScrollArea>
      ) : null}
    </div>
  );
}

type RealmThreadRowSection = "active" | "working" | "snoozed" | "settled";

/** An Inbox or shelf row, with the button that finds it in its folder. */
function RealmActivityRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly section: RealmThreadRowSection;
  readonly onShowInFolders: ((threadKey: string) => void) | null;
  readonly renderThreadRow: (
    thread: EnvironmentThreadShell,
    section: RealmThreadRowSection,
  ) => ReactNode;
}) {
  const gt = useGT();
  const onShowInFolders = props.onShowInFolders;
  if (onShowInFolders === null) {
    return props.renderThreadRow(props.thread, props.section);
  }
  const key = scopedThreadKey(scopeThreadRef(props.thread.environmentId, props.thread.id));
  return (
    <li className="group/inbox-row relative list-none">
      <ul role="presentation" className="flex flex-col">
        {props.renderThreadRow(props.thread, props.section)}
      </ul>
      <span
        className={cn(
          "pointer-events-auto absolute right-1.5 z-10 rounded-md border border-sidebar-border/60 bg-sidebar/95 opacity-0 shadow-xs transition-opacity group-hover/inbox-row:opacity-100 focus-within:opacity-100",
          props.section === "active" || props.section === "working" ? "bottom-1.5" : "bottom-0",
        )}
      >
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Show in Virtual Folders`}
          onClick={(event) => {
            event.stopPropagation();
            onShowInFolders(key);
          }}
        >
          <LocateFixedIcon className="size-3" />
        </Button>
      </span>
    </li>
  );
}

function SidebarRealmInboxSection(props: {
  readonly buckets: RealmActivityBuckets<EnvironmentThreadShell>;
  readonly settledCount: number;
  readonly collapsed: boolean;
  /** Null while realms are off. */
  readonly allRealms: {
    readonly checked: boolean;
    readonly disabled: boolean;
    readonly onChange: (checked: boolean) => void;
  } | null;
  readonly hideWorking: boolean;
  readonly onHideWorkingChange: (hideWorking: boolean) => void;
  readonly hiddenSettledCount: number;
  readonly olderSettledLoading: boolean;
  readonly olderSettledFailed: boolean;
  readonly onShowMoreSettled: () => void;
  readonly collapsedMap: Readonly<Record<string, boolean>>;
  readonly routeThreadKey: string | null;
  readonly onToggleSubSection: (sectionKey: string, defaultCollapsed: boolean) => void;
  readonly onGoToFirstBlocked: () => void;
  readonly onToggleCollapsed: () => void;
  readonly onShowInFolders: (threadKey: string) => void;
  readonly renderThreadRow: (
    thread: EnvironmentThreadShell,
    section: RealmThreadRowSection,
  ) => ReactNode;
}) {
  const gt = useGT();

  const buckets = props.hideWorking ? { ...props.buckets, working: [] } : props.buckets;
  // Only what waits on the user: threads already read are listed, not counted.
  const inboxCount = buckets.needsInput.length + buckets.toReview.length;
  const totalCount =
    inboxCount +
    buckets.done.length +
    buckets.working.length +
    buckets.snoozed.length +
    props.settledCount;

  return (
    <div data-testid="sidebar-realm-activity-dock" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5">
        <div className="min-w-24 flex-1">
          <CollapsibleSectionHeader
            variant="compact"
            expanded={!props.collapsed}
            onClick={props.onToggleCollapsed}
            accessory={<span className="shrink-0 tabular-nums">{inboxCount}</span>}
          >
            {gt({ context: "sidebar dynamic activity section" })`Inbox`}
          </CollapsibleSectionHeader>
        </div>
        {props.allRealms ? (
          <SharedTooltipTrigger
            label={gt`Show Inbox activity and notifications from all realms`}
            render={
              <label className="flex shrink-0 cursor-pointer items-center gap-1 text-2xs text-sidebar-muted-foreground has-disabled:cursor-default" />
            }
          >
            <Checkbox
              checked={props.allRealms.checked}
              disabled={props.allRealms.disabled}
              onCheckedChange={props.allRealms.onChange}
            />
            <T>All realms</T>
          </SharedTooltipTrigger>
        ) : null}
        <SharedTooltipTrigger
          label={gt`Leave running threads out of the Inbox`}
          render={
            <label className="flex shrink-0 cursor-pointer items-center gap-1 text-2xs text-sidebar-muted-foreground" />
          }
        >
          <Checkbox
            checked={props.hideWorking}
            onCheckedChange={(checked) => props.onHideWorkingChange(checked === true)}
          />
          <T>Hide working</T>
        </SharedTooltipTrigger>
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          disabled={props.buckets.needsInput.length === 0}
          title={gt`Go to the first blocked thread`}
          onClick={props.onGoToFirstBlocked}
        >
          <ArrowUpToLineIcon />
          <T>Top</T>
        </Button>
      </div>
      {!props.collapsed ? (
        totalCount === 0 ? (
          <p className="px-2 py-1.5 text-xs text-sidebar-muted-foreground">
            <T>No active threads right now.</T>
          </p>
        ) : (
          <ScrollArea
            hideScrollbars
            scrollFade
            scrollFadePadding={false}
            viewportTabIndex={-1}
            className="h-auto min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:[--fade-size:0.75rem]"
          >
            <RealmActivitySubSections
              buckets={buckets}
              settledCount={props.settledCount}
              hiddenSettledCount={props.hiddenSettledCount}
              olderSettledLoading={props.olderSettledLoading}
              olderSettledFailed={props.olderSettledFailed}
              onShowMoreSettled={props.onShowMoreSettled}
              collapsedMap={props.collapsedMap}
              routeThreadKey={props.routeThreadKey}
              onToggleSubSection={props.onToggleSubSection}
              onShowInFolders={props.onShowInFolders}
              renderThreadRow={props.renderThreadRow}
            />
          </ScrollArea>
        )
      ) : null}
    </div>
  );
}

/** Needs input, To review, Done, Working, Snoozed and Settled, each shown only when it has threads. */
function RealmActivitySubSections(props: {
  readonly buckets: RealmActivityBuckets<EnvironmentThreadShell>;
  readonly settledCount: number;
  readonly hiddenSettledCount: number;
  readonly olderSettledLoading: boolean;
  readonly olderSettledFailed: boolean;
  readonly onShowMoreSettled: () => void;
  readonly collapsedMap: Readonly<Record<string, boolean>>;
  readonly routeThreadKey: string | null;
  readonly onToggleSubSection: (sectionKey: string, defaultCollapsed: boolean) => void;
  readonly onShowInFolders: (threadKey: string) => void;
  readonly renderThreadRow: (
    thread: EnvironmentThreadShell,
    section: RealmThreadRowSection,
  ) => ReactNode;
}) {
  const gt = useGT();

  const shelves = [
    {
      id: "needs-input",
      collapseKey: "activity:needs-input",
      label: gt({ context: "sidebar section" })`Needs input`,
      threads: props.buckets.needsInput,
      displayCount: props.buckets.needsInput.length,
      rowSection: "active" as const,
      defaultCollapsed: false,
      dotClassName: REALM_STATUS_DOT_CLASS_NAME.attention,
      allowShowInFolders: true,
    },
    {
      id: "to-review",
      collapseKey: "activity:to-review",
      label: gt({ context: "sidebar section, finished threads not opened since" })`To review`,
      threads: props.buckets.toReview,
      displayCount: props.buckets.toReview.length,
      rowSection: "active" as const,
      defaultCollapsed: false,
      dotClassName: REALM_STATUS_DOT_CLASS_NAME.unread,
      allowShowInFolders: true,
    },
    {
      id: "done",
      collapseKey: "activity:done",
      label: gt({ context: "sidebar section" })`Done`,
      threads: props.buckets.done,
      displayCount: props.buckets.done.length,
      rowSection: "active" as const,
      defaultCollapsed: true,
      dotClassName: null,
      allowShowInFolders: true,
    },
    {
      id: "working",
      collapseKey: "activity:working",
      label: gt({ context: "sidebar section" })`Working`,
      threads: props.buckets.working,
      displayCount: props.buckets.working.length,
      rowSection: "working" as const,
      defaultCollapsed: false,
      dotClassName: REALM_STATUS_DOT_CLASS_NAME.working,
      allowShowInFolders: true,
    },
    {
      id: "snoozed",
      collapseKey: "activity:snoozed",
      label: gt({ context: "sidebar section" })`Snoozed`,
      threads: props.buckets.snoozed,
      displayCount: props.buckets.snoozed.length,
      rowSection: "snoozed" as const,
      defaultCollapsed: true,
      dotClassName: null,
      allowShowInFolders: true,
    },
    {
      id: "settled",
      collapseKey: "activity:settled",
      label: gt({ context: "sidebar section" })`Settled`,
      threads: props.buckets.settled,
      displayCount: Math.max(props.settledCount, props.buckets.settled.length),
      rowSection: "settled" as const,
      defaultCollapsed: true,
      dotClassName: null,
      allowShowInFolders: false,
    },
  ];

  if (shelves.every((shelf) => shelf.displayCount === 0)) return null;

  return (
    <div className="flex flex-col py-0.5">
      {shelves.map((sub) => {
        if (sub.displayCount === 0) return null;
        const isCollapsed =
          props.collapsedMap[sub.collapseKey] === undefined
            ? sub.defaultCollapsed
            : Boolean(props.collapsedMap[sub.collapseKey]);
        // A collapsed shelf still lists the open thread, as T3 Code's own shelves do.
        const listed = isCollapsed
          ? sub.threads.filter(
              (thread) =>
                scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) ===
                props.routeThreadKey,
            )
          : sub.threads;
        const showMoreSettled =
          sub.id === "settled" && (props.hiddenSettledCount > 0 || props.olderSettledLoading);
        return (
          <div
            key={sub.id}
            data-testid={`sidebar-realm-activity-group:${sub.id}`}
            className="flex flex-col"
          >
            <button
              type="button"
              data-testid={`sidebar-realm-activity-sub:${sub.id}`}
              aria-expanded={!isCollapsed}
              onClick={() => props.onToggleSubSection(sub.collapseKey, sub.defaultCollapsed)}
              className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left text-2xs font-medium text-sidebar-muted-foreground transition-colors outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <ChevronDownIcon
                aria-hidden
                className={cn("size-3 shrink-0 transition-transform", isCollapsed && "-rotate-90")}
              />
              {sub.dotClassName ? (
                <span className={cn("size-1.5 shrink-0 rounded-full", sub.dotClassName)} />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{sub.label}</span>
              <span className="shrink-0 tabular-nums">{sub.displayCount}</span>
            </button>
            {!isCollapsed || listed.length > 0 ? (
              <ul className="flex flex-col gap-px">
                {listed.map((thread) => (
                  <RealmActivityRow
                    key={scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))}
                    thread={thread}
                    section={sub.rowSection}
                    onShowInFolders={sub.allowShowInFolders ? props.onShowInFolders : null}
                    renderThreadRow={props.renderThreadRow}
                  />
                ))}
                {showMoreSettled && !isCollapsed ? (
                  <li className="list-none">
                    <button
                      type="button"
                      aria-disabled={props.olderSettledLoading}
                      onClick={() => {
                        if (props.olderSettledLoading) return;
                        props.onShowMoreSettled();
                      }}
                      className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                    >
                      <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
                      <span>
                        {props.olderSettledLoading
                          ? gt`Loading`
                          : props.olderSettledFailed
                            ? gt`Could not load older threads. Retry`
                            : gt`Show ${{ count: Math.min(props.hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT) }} more`}
                      </span>
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function useRealmSwitcherController(input: {
  readonly enabled: boolean;
  readonly projectGroups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly listedThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly routeThreadKey: string | null;
  readonly onRealmSelected: () => void;
  readonly onNavigateToThread: (ref: ScopedThreadRef) => void;
  readonly onBeforeSelect?: () => void;
}) {
  const gt = useGT();
  const realms = useRealmDataStore((data) => data.realms);
  const activeRealmId = useRealmUiStore((store) => store.activeRealmId);
  const setActiveRealmId = useRealmUiStore((store) => store.setActiveRealmId);
  const realmLastThreadByRealmId = useRealmUiStore((store) => store.realmLastThreadByRealmId);
  const localLastVisitedAtById = useUiStateStore((store) => store.threadLastVisitedAtById);
  const [editorState, setEditorState] = useState<{
    readonly open: boolean;
    readonly editingRealm: RealmConfig | null;
  }>({ open: false, editingRealm: null });

  const isUnassignedRealm = input.enabled && isUnassignedRealmId(activeRealmId);
  const activeRealm = input.enabled ? resolveActiveRealm(realms, activeRealmId) : null;
  const menuStats = computeRealmMenuStats({
    realms,
    projectGroups: input.projectGroups,
    threads: input.enabled ? input.listedThreads : [],
    lastVisitedAtById: localLastVisitedAtById,
  });
  const inactiveRealmActivity = input.enabled
    ? computeInactiveRealmActivity({
        realms,
        activeRealmId: activeRealm?.id ?? null,
        projectGroups: input.projectGroups,
        threads: input.listedThreads,
        lastVisitedAtById: localLastVisitedAtById,
      })
    : new Map<string, InactiveRealmActivity>();

  const handleSelectRealm = (
    nextRealmId: string | null,
    realmsOverride: ReadonlyArray<RealmConfig> = realms,
  ) => {
    input.onRealmSelected();
    setActiveRealmId(nextRealmId);
    input.onBeforeSelect?.();
    const nextIsUnassigned = isUnassignedRealmId(nextRealmId);
    const nextRealm = resolveActiveRealm(realmsOverride, nextRealmId);
    const nextScopedKeys = resolveRealmScopedProjectKeys(nextRealm, input.projectGroups);
    const candidateThreads = nextIsUnassigned
      ? input.listedThreads.filter((thread) =>
          isThreadUnassigned(thread, realmsOverride, input.projectGroups),
        )
      : input.listedThreads;
    const target = resolveRealmSwitchTargetThread({
      realm: nextRealm,
      allRealms: realmsOverride,
      threads: candidateThreads,
      scopedProjectKeys: nextScopedKeys,
      lastThreadByRealmId: realmLastThreadByRealmId,
    });
    if (target) {
      const targetRef = scopeThreadRef(target.environmentId, target.id);
      if (scopedThreadKey(targetRef) !== input.routeThreadKey) {
        input.onNavigateToThread(targetRef);
      }
    }
  };

  const handleSaveRealm = (saveInput: {
    readonly id?: string;
    readonly name: string;
    readonly projectKeys: ReadonlyArray<string>;
  }) => {
    if (!saveInput.id && realms.length >= MAX_REALMS) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Realm limit reached`,
          description: gt`Delete a realm before adding another.`,
        }),
      );
      return;
    }
    const { realms: next, realm } = upsertRealm(realms, saveInput);
    updateRealmData({ realms: next });
    if (!saveInput.id) handleSelectRealm(realm.id, next);
  };

  const handleDeleteRealm = (realmId: string) => {
    updateRealmData({ realms: deleteRealm(realms, realmId) });
    if (activeRealmId === realmId) setActiveRealmId(null);
  };

  return {
    realms,
    activeRealm,
    isUnassignedRealm,
    menuStats,
    inactiveRealmActivity,
    editorState,
    setEditorState,
    handleSelectRealm,
    handleSaveRealm,
    handleDeleteRealm,
    updateRealmData,
    localLastVisitedAtById,
  };
}

/** Compact Realms switcher shown above the standard thread list when only `realmsEnabled` is on. */
export function SidebarRealmsTopStrip(props: {
  readonly projectGroups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly listedThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly projectScopeKeys: ReadonlyArray<string>;
  readonly routeThreadKey: string | null;
  readonly onRealmSelected: () => void;
  readonly onNavigateToThread: (ref: ScopedThreadRef) => void;
}) {
  const switcher = useRealmSwitcherController({
    enabled: true,
    projectGroups: props.projectGroups,
    listedThreads: props.listedThreads,
    routeThreadKey: props.routeThreadKey,
    onRealmSelected: props.onRealmSelected,
    onNavigateToThread: props.onNavigateToThread,
  });

  return (
    <>
      <div className="mt-1">
        <SidebarRealmSelect
          realms={switcher.realms}
          activeRealm={switcher.activeRealm}
          isUnassignedRealm={switcher.isUnassignedRealm}
          menuStats={switcher.menuStats}
          activityByRealmId={switcher.inactiveRealmActivity}
          onSelectRealm={switcher.handleSelectRealm}
          onCreateRealm={() => switcher.setEditorState({ open: true, editingRealm: null })}
          onEditRealm={(realm) => switcher.setEditorState({ open: true, editingRealm: realm })}
        />
      </div>
      <RealmEditorDialog
        open={switcher.editorState.open}
        editingRealm={switcher.editorState.editingRealm}
        realms={switcher.realms}
        initialProjectKeys={props.projectScopeKeys}
        projectGroups={props.projectGroups}
        onOpenChange={(open) => switcher.setEditorState((current) => ({ ...current, open }))}
        onSave={switcher.handleSaveRealm}
        onDelete={switcher.handleDeleteRealm}
      />
    </>
  );
}

/** Full resizable multi-pane sidebar workspace when `virtualFoldersEnabled` is on (with optional Realms). */
export function SidebarRealmsWorkspace(props: {
  readonly showRealmsPane: boolean;
  readonly projectGroups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly listedThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly pinnedThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly activeThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly workingThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly snoozedThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly settledThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly settledCount: number;
  readonly hiddenSettledCount: number;
  readonly olderSettledLoading: boolean;
  readonly olderSettledFailed: boolean;
  readonly onShowMoreSettled: () => void;
  readonly projectScopeKeys: ReadonlyArray<string>;
  readonly routeThreadKey: string | null;
  readonly botsSlot: ReactNode;
  readonly draftsSlot: ReactNode;
  readonly onRealmSelected: () => void;
  readonly onNavigateToThread: (ref: ScopedThreadRef) => void;
  readonly onNewThreadInProject: (
    group: SidebarProjectSnapshot,
    virtualFolder?: string | null,
  ) => void;
  readonly onProjectContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
    extraItems?: readonly ContextMenuItem[],
    onExtraAction?: (id: string) => boolean,
  ) => void;
  readonly renderThreadRow: (
    thread: EnvironmentThreadShell,
    section: "pinned" | "active" | "working" | "snoozed" | "settled",
    parentRowId?: string,
  ) => ReactNode;
}) {
  const gt = useGT();
  const realmDefaultFolders = useRealmDataStore((data) => data.realmDefaultFolders);
  const realmDefaultProjectOrder = useRealmDataStore((data) => data.realmDefaultProjectOrder);
  const realmDefaultThreadOverrides = useRealmDataStore((data) => data.realmDefaultThreadOverrides);
  const realmDefaultThreadOrder = useRealmDataStore((data) => data.realmDefaultThreadOrder);
  const pinnedInFolders = useRealmDataStore((data) => data.pinnedInFolders);
  const realmCollapsedSections = useRealmUiStore((store) => store.realmCollapsedSections);
  const setRealmSectionCollapsed = useRealmUiStore((store) => store.setRealmSectionCollapsed);
  const toggleRealmSectionCollapsed = useRealmUiStore((store) => store.toggleRealmSectionCollapsed);
  const realmPaneHeights = useRealmUiStore((store) => store.realmPaneHeights);
  const setRealmPaneHeight = useRealmUiStore((store) => store.setRealmPaneHeight);
  const revealThreadRequest = useRealmUiStore((store) => store.revealThreadRequest);
  const requestRevealThread = useRealmUiStore((store) => store.requestRevealThreadInFolders);
  const showAllRealms = useRealmUiStore((store) => store.showAllRealms);
  const setShowAllRealms = useRealmUiStore((store) => store.setShowAllRealms);
  const hideWorking = useRealmUiStore((store) => store.hideWorking);
  const setHideWorking = useRealmUiStore((store) => store.setHideWorking);
  const setActiveRealmId = useRealmUiStore((store) => store.setActiveRealmId);
  const clearRevealThreadRequest = useRealmUiStore((store) => store.clearRevealThreadRequest);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinnedPaneRef = useRef<HTMLDivElement | null>(null);
  const activityPaneRef = useRef<HTMLDivElement | null>(null);
  useFollowSelectedRow(containerRef, props.routeThreadKey);

  const [dragPayload, setDragPayload] = useState<RealmDragPayload | null>(null);
  const [revealedThreadKey, setRevealedThreadKey] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit";
    readonly parentFolderId: string | null;
    readonly folderId: string | null;
    readonly assignProjectKey: string | null;
    readonly initialName: string;
    readonly initialIcon: string | null;
    readonly initialColor: ProjectIconColor | null;
  }>({
    open: false,
    mode: "create",
    parentFolderId: null,
    folderId: null,
    assignProjectKey: null,
    initialName: "",
    initialIcon: null,
    initialColor: null,
  });

  const switcher = useRealmSwitcherController({
    enabled: props.showRealmsPane,
    projectGroups: props.projectGroups,
    listedThreads: props.listedThreads,
    routeThreadKey: props.routeThreadKey,
    onRealmSelected: props.onRealmSelected,
    onNavigateToThread: props.onNavigateToThread,
    onBeforeSelect: () => setRevealedThreadKey(null),
  });
  const {
    realms,
    activeRealm,
    isUnassignedRealm,
    menuStats,
    updateRealmData,
    localLastVisitedAtById,
  } = switcher;
  const activeFolders =
    activeRealm !== null
      ? (activeRealm.folders ?? [])
      : isUnassignedRealm
        ? realmDefaultFolders
        : resolveMergedRealmFolders(realms, realmDefaultFolders);
  const folderScope = {
    activeRealmId: activeRealm?.id ?? null,
    realms,
    defaultFolders: realmDefaultFolders,
  };

  // "All realms" widens the lists to every realm; Pinned and the folders keep to the active one.
  const realmScopedKeys = resolveRealmScopedProjectKeys(activeRealm, props.projectGroups);
  const inRealm = (thread: EnvironmentThreadShell) =>
    isUnassignedRealm
      ? isThreadUnassigned(thread, realms, props.projectGroups)
      : isThreadInRealm(thread, activeRealm, realmScopedKeys, realms);
  const realmPinnedThreads = props.pinnedThreads.filter(inRealm);
  const openPinnedThreads = props.pinnedThreads.filter(
    (thread) => thread.settledOverride !== "settled",
  );
  const pinnedKeyList = realmPinnedThreads.map((thread) =>
    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
  );
  const pinnedThreadKeys = new Set(pinnedKeyList);
  const hierarchyTree = buildRealmHierarchyTree({
    realm: activeRealm,
    allRealms: realms,
    unassignedOnly: isUnassignedRealm,
    hideEmptyProjects: true,
    defaultFolders: realmDefaultFolders,
    defaultProjectOrder: realmDefaultProjectOrder,
    defaultThreadOverrides: realmDefaultThreadOverrides,
    defaultThreadOrder: realmDefaultThreadOrder,
    projectGroups: props.projectGroups,
    pinnedThreadKeys: pinnedKeyList,
    openThreads: [
      // Shown in their folders, every pinned thread is there: none has a section of its own.
      ...(pinnedInFolders ? realmPinnedThreads : []),
      ...props.activeThreads.filter(inRealm),
      ...props.workingThreads.filter(inRealm),
      ...props.snoozedThreads.filter(inRealm),
    ],
  });
  const visibleRootProjectKeys = hierarchyTree.rootProjects
    .filter((node) => !node.isOverrideSlice)
    .map((node) => node.group.projectKey);
  const activityBuckets = partitionRealmActivityThreads({
    pinnedThreads: openPinnedThreads,
    includePinnedInInbox: pinnedInFolders,
    activeThreads: props.activeThreads,
    workingThreads: props.workingThreads,
    snoozedThreads: props.snoozedThreads,
    settledThreads: props.settledThreads,
    lastVisitedAtById: localLastVisitedAtById,
  });

  /** Opens whatever hides the thread's row. False while the row is not listed yet. */
  const expandToThread = useStableCallback((targetThreadKey: string): boolean => {
    if (!pinnedInFolders && pinnedThreadKeys.has(targetThreadKey)) {
      setRealmSectionCollapsed("pinned", false);
      return true;
    }
    const hit = findThreadHierarchyPath(hierarchyTree, targetThreadKey);
    if (!hit) return false;
    setRealmSectionCollapsed("projects", false);
    for (const folderId of hit.folderIds) setRealmSectionCollapsed(`folder:${folderId}`, false);
    const projectCollapseKey = hit.isOverrideSlice
      ? `project:${hit.folderIds.at(-1) ?? "root"}:${hit.projectKey}`
      : `project:${hit.projectKey}`;
    setRealmSectionCollapsed(projectCollapseKey, false);
    return true;
  });
  /** Moves to the realm of a thread that "All realms" lists from another one. */
  const switchToThreadRealm = useStableCallback((thread: EnvironmentThreadShell): boolean => {
    if (inRealm(thread)) return false;
    setActiveRealmId(
      findRealmContainingThread(realms, thread, props.projectGroups)?.id ?? UNASSIGNED_REALM_ID,
    );
    return true;
  });
  const findListedThread = (targetThreadKey: string) =>
    props.listedThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === targetThreadKey,
    );
  const revealThreadInFolders = useStableCallback((targetThreadKey: string) => {
    const thread = findListedThread(targetThreadKey);
    // The other realm's folders exist from the next render, so the request comes back then.
    if (thread && switchToThreadRealm(thread)) requestRevealThread(targetThreadKey);
    else if (expandToThread(targetThreadKey)) setRevealedThreadKey(targetThreadKey);
  });

  // Once per opened thread, so a realm chosen afterwards stays chosen.
  const realmFollowedKeyRef = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows a thread opened from another realm's row, once its shell has loaded
  useEffect(() => {
    const key = props.routeThreadKey;
    if (!showAllRealms || key === null || key === realmFollowedKeyRef.current) return;
    const thread = findListedThread(key);
    if (!thread) return;
    realmFollowedKeyRef.current = key;
    switchToThreadRealm(thread);
  });

  const goToFirstBlocked = () => {
    const thread = activityBuckets.needsInput[0];
    if (!thread) return;
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    const key = scopedThreadKey(ref);
    setRealmSectionCollapsed("activity", false);
    props.onNavigateToThread(ref);
    revealThreadInFolders(key);
    // It may already be the open thread, which nothing else would scroll back to.
    for (const row of containerRef.current?.querySelectorAll(threadRowSelector(key)) ?? []) {
      row.scrollIntoView({ block: "nearest" });
    }
  };

  // Once per opened thread, so a folder closed afterwards stays closed.
  const followedRouteKeyRef = useRef<string | null>(null);
  const routeThreadListed =
    props.routeThreadKey !== null &&
    (pinnedThreadKeys.has(props.routeThreadKey) ||
      findThreadHierarchyPath(hierarchyTree, props.routeThreadKey) !== null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the folders around a thread opened from anywhere, after its row has loaded
  useEffect(() => {
    const key = props.routeThreadKey;
    if (key === followedRouteKeyRef.current || (key !== null && !routeThreadListed)) return;
    followedRouteKeyRef.current = key;
    if (key !== null) expandToThread(key);
  }, [expandToThread, props.routeThreadKey, routeThreadListed]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- consumes cross-component reveal requests triggered from Sidebar thread context menu
  useEffect(() => {
    if (!revealThreadRequest) return;
    revealThreadInFolders(revealThreadRequest.threadKey);
    clearRevealThreadRequest();
  }, [clearRevealThreadRequest, revealThreadInFolders, revealThreadRequest]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the temporary Show in Folders highlight after guiding the user's eye
  useEffect(() => {
    if (revealedThreadKey === null) return;
    const timer = window.setTimeout(() => setRevealedThreadKey(null), 2400);
    return () => window.clearTimeout(timer);
  }, [revealedThreadKey]);

  const handleDropProjectOnRealm = (projectKey: string, targetRealmId: string | null) => {
    setDragPayload(null);
    const next = moveProjectBetweenRealms(realms, {
      projectKey,
      sourceRealmId: activeRealm?.id ?? null,
      targetRealmId,
    });
    if (next !== realms) updateRealmData({ realms: next });
  };

  const handleDropProjectOnFolder = (projectKey: string, folderId: string | null) => {
    setDragPayload(null);
    const ownerScope = resolveFolderOwnerScope(folderScope, folderId);
    if (folderId !== null) setRealmSectionCollapsed(`folder:${folderId}`, false);
    updateRealmData(
      patchScopedFolders(
        ownerScope,
        (folders) => assignProjectInFolderList(folders, projectKey, folderId),
        projectKey,
      ),
    );
  };

  const handleDropProjectOnProject = (input: {
    readonly projectKey: string;
    readonly targetFolderId: string | null;
    readonly targetProjectKey: string;
    readonly placement: RealmProjectDropPlacement;
  }) => {
    setDragPayload(null);
    const patch = patchReorderProject(
      {
        ...folderScope,
        defaultProjectOrder: realmDefaultProjectOrder,
        visibleRootProjectKeys,
      },
      input,
    );
    if (patch === null) return;
    if (input.targetFolderId !== null) {
      setRealmSectionCollapsed(`folder:${input.targetFolderId}`, false);
    }
    updateRealmData(patch);
  };

  const handleDropFolderOnRoot = (folderId: string) => {
    setDragPayload(null);
    const ownerScope = resolveFolderOwnerScope(folderScope, folderId);
    updateRealmData(
      patchScopedFolders(ownerScope, (folders) => moveFolderInList(folders, folderId, null)),
    );
  };

  const handleDropFolderOnFolder = (input: {
    readonly folderId: string;
    readonly targetFolderId: string;
    readonly placement: RealmFolderDropPlacement;
  }) => {
    setDragPayload(null);
    if (input.placement === "inside") {
      setRealmSectionCollapsed(`folder:${input.targetFolderId}`, false);
    }
    const ownerScope = resolveFolderOwnerScope(folderScope, input.folderId);
    updateRealmData(patchScopedFolders(ownerScope, (folders) => placeFolderInList(folders, input)));
  };

  const moveThreadsToFolder = (
    threadKeys: ReadonlyArray<string>,
    folderId: "default" | string | null,
  ) => {
    setDragPayload(null);
    if (folderId !== null && folderId !== "default") {
      setRealmSectionCollapsed(`folder:${folderId}`, false);
    }
    const ownerScope = resolveFolderOwnerScope(
      {
        activeRealmId: activeRealm?.id ?? null,
        realms,
        defaultThreadOverrides: realmDefaultThreadOverrides,
      },
      folderId === "default" ? null : folderId,
    );
    updateRealmData(patchThreadFolderOverride(ownerScope, threadKeys, folderId));
  };

  const handleDropThreadOnThread = (input: {
    readonly threadKey: string;
    readonly targetThreadKey: string;
    readonly sourceFolderId: string | null;
    readonly targetFolderId: string | null;
    readonly placement: RealmProjectDropPlacement;
    readonly visibleSiblingThreadKeys: ReadonlyArray<string>;
  }) => {
    setDragPayload(null);
    const patch = patchReorderThread(
      {
        activeRealmId: activeRealm?.id ?? null,
        realms,
        defaultThreadOrder: realmDefaultThreadOrder,
        defaultThreadOverrides: realmDefaultThreadOverrides,
      },
      {
        threadKey: input.threadKey,
        targetThreadKey: input.targetThreadKey,
        placement: input.placement,
        visibleSiblingThreadKeys: input.visibleSiblingThreadKeys,
        ...(input.sourceFolderId !== input.targetFolderId
          ? { targetFolderOverride: input.targetFolderId }
          : {}),
      },
    );
    if (patch !== null) updateRealmData(patch);
  };

  const handleFolderContextMenu = useStableCallback(
    (
      folder: RealmHierarchyFolderNode<SidebarProjectSnapshot, EnvironmentThreadShell>,
      position: { x: number; y: number },
      source: ContextMenuSource,
    ) => {
      const api = readLocalApi();
      if (!api) return;
      const folderConfig = activeFolders.find((entry) => entry.id === folder.id);
      const isNested = Boolean(folderConfig?.parentFolderId);
      const existingKeys = new Set(folderConfig?.projectKeys ?? []);
      const candidateProjects = props.projectGroups.filter(
        (group) =>
          !group.archived &&
          !existingKeys.has(group.projectKey) &&
          (activeRealm === null || activeRealm.projectKeys.includes(group.projectKey)),
      );
      void (async () => {
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            [
              { id: "new-subfolder", label: gt`New subfolder`, icon: "folder-plus" },
              ...(candidateProjects.length > 0
                ? [
                    {
                      id: "add-project-group",
                      label: gt`Add project`,
                      icon: "folder",
                      children: candidateProjects.map((group) => ({
                        id: `add-project:${group.projectKey}`,
                        label: group.displayName,
                      })),
                    },
                  ]
                : []),
              { id: "edit", label: gt`Edit folder`, icon: "pencil" },
              ...(isNested
                ? [{ id: "move-to-root", label: gt`Move to root`, icon: "folder-tree" }]
                : []),
              {
                id: "delete",
                label: gt`Delete folder`,
                icon: "trash",
                destructive: true,
                separatorBefore: true,
              },
            ],
            position,
            source,
          ),
        );
        if (clicked._tag === "Failure" || clicked.value === null) return;
        if (clicked.value.startsWith("add-project:")) {
          handleDropProjectOnFolder(clicked.value.slice("add-project:".length), folder.id);
          return;
        }
        if (clicked.value === "new-subfolder") {
          setFolderDialog({
            open: true,
            mode: "create",
            parentFolderId: folder.id,
            folderId: null,
            assignProjectKey: null,
            initialName: "",
            initialIcon: null,
            initialColor: null,
          });
        } else if (clicked.value === "edit") {
          const folderConfig = activeFolders.find((candidate) => candidate.id === folder.id);
          setFolderDialog({
            open: true,
            mode: "edit",
            parentFolderId: folderConfig?.parentFolderId ?? null,
            folderId: folder.id,
            assignProjectKey: null,
            initialName: folder.name,
            initialIcon: folder.icon ?? null,
            initialColor: folder.color ?? null,
          });
        } else if (clicked.value === "move-to-root") {
          handleDropFolderOnRoot(folder.id);
        } else if (clicked.value === "delete") {
          const ownerScope = resolveFolderOwnerScope(folderScope, folder.id);
          updateRealmData(
            patchDeleteScopedFolder(
              { ...ownerScope, defaultThreadOverrides: realmDefaultThreadOverrides },
              folder.id,
            ),
          );
        }
      })();
    },
  );

  const handleProjectContextMenu = useStableCallback(
    (
      group: SidebarProjectSnapshot,
      position: { x: number; y: number },
      source: ContextMenuSource,
      slice: ProjectSlice | null,
    ) => {
      const currentFolderId = slice
        ? slice.folderId
        : (activeFolders.find((folder) => folder.projectKeys.includes(group.projectKey))?.id ??
          null);
      const realmItems: ContextMenuItem[] =
        props.showRealmsPane && !group.isScratch
          ? [
              {
                id: "move-to-realm-menu",
                label: gt`Move to realm`,
                icon: "folder",
                children: [
                  ...(activeRealm !== null
                    ? [{ id: "move-realm:", label: gt`Remove from this realm` }]
                    : []),
                  ...realms.map((realm) => ({
                    id: `move-realm:${realm.id}`,
                    label: realm.name,
                    checked: realm.projectKeys.includes(group.projectKey),
                  })),
                  {
                    id: "new-realm",
                    label: gt`Add new realm…`,
                    icon: "folder-plus",
                    separatorBefore: realms.length > 0,
                  },
                ],
              },
            ]
          : [];
      const moveItems: ContextMenuItem[] = [
        {
          id: "move-to-folder-menu",
          label: gt`Move to folder`,
          icon: "folder",
          children: [
            // From here the entry moves these threads, not the project.
            ...(slice ? [{ id: "move-folder:default", label: gt`Project default` }] : []),
            {
              id: "move-folder:root",
              label: gt`Root (no folder)`,
              checked: currentFolderId === null,
            },
            ...activeFolders.map((folder) => ({
              id: `move-folder:${folder.id}`,
              label: folder.name,
              checked: currentFolderId === folder.id,
            })),
            ...(slice
              ? []
              : [
                  {
                    id: "move-folder:add",
                    label: gt`Add virtual folder…`,
                    icon: "folder-plus",
                    separatorBefore: true,
                  },
                ]),
          ],
        },
      ];
      props.onProjectContextMenu(
        group,
        position,
        source,
        [...moveItems, ...realmItems],
        (actionId) => {
          if (actionId === "new-realm") {
            switcher.setEditorState({ open: true, editingRealm: null });
            return true;
          }
          if (actionId.startsWith("move-realm:")) {
            handleDropProjectOnRealm(
              group.projectKey,
              actionId.slice("move-realm:".length) || null,
            );
            return true;
          }
          if (slice && actionId === "new-thread") {
            props.onNewThreadInProject(group, slice.folderId);
            return true;
          }
          if (!actionId.startsWith("move-folder:")) return false;
          const target = actionId.slice("move-folder:".length);
          if (slice) {
            moveThreadsToFolder(slice.threadKeys, target === "root" ? null : target);
            return true;
          }
          if (target === "add") {
            setFolderDialog({
              open: true,
              mode: "create",
              parentFolderId: currentFolderId,
              folderId: null,
              assignProjectKey: group.isScratch ? null : group.projectKey,
              initialName: "",
              initialIcon: null,
              initialColor: null,
            });
            return true;
          }
          handleDropProjectOnFolder(group.projectKey, target === "root" ? null : target);
          return true;
        },
      );
    },
  );

  const pinnedCollapsed = Boolean(realmCollapsedSections["pinned"]);
  const foldersCollapsed = Boolean(realmCollapsedSections["projects"]);
  const activityCollapsed = Boolean(realmCollapsedSections["activity"]);

  return (
    <>
      <div
        ref={containerRef}
        data-testid="sidebar-realms-panes"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {props.showRealmsPane ? (
          <div className="shrink-0 border-b border-sidebar-border/60 bg-foreground/4 px-2 py-0.5">
            <SidebarRealmSelect
              realms={realms}
              activeRealm={activeRealm}
              isUnassignedRealm={isUnassignedRealm}
              menuStats={menuStats}
              activityByRealmId={switcher.inactiveRealmActivity}
              onSelectRealm={switcher.handleSelectRealm}
              onCreateRealm={() => switcher.setEditorState({ open: true, editingRealm: null })}
              onEditRealm={(realm) => switcher.setEditorState({ open: true, editingRealm: realm })}
            />
          </div>
        ) : null}

        {props.botsSlot}

        {!pinnedInFolders && realmPinnedThreads.length > 0 ? (
          <>
            <div
              ref={pinnedPaneRef}
              style={
                !pinnedCollapsed && realmPaneHeights["pinned"]
                  ? { height: `${realmPaneHeights["pinned"]}px` }
                  : undefined
              }
              className={cn(
                "flex min-h-0 shrink-0 flex-col px-2",
                !pinnedCollapsed && !realmPaneHeights["pinned"] && "max-h-40",
              )}
            >
              <div
                data-testid="sidebar-realm-pinned-section"
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="shrink-0">
                  <CollapsibleSectionHeader
                    variant="compact"
                    expanded={!pinnedCollapsed}
                    onClick={() => toggleRealmSectionCollapsed("pinned")}
                    accessory={
                      pinnedCollapsed ? (
                        <span className="shrink-0 tabular-nums">{realmPinnedThreads.length}</span>
                      ) : undefined
                    }
                  >
                    {gt({ context: "sidebar section" })`Pinned`}
                  </CollapsibleSectionHeader>
                </div>
                {!pinnedCollapsed ? (
                  <ScrollArea
                    hideScrollbars
                    scrollFade
                    scrollFadePadding={false}
                    viewportTabIndex={-1}
                    className="h-auto min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:[--fade-size:0.75rem]"
                  >
                    <ul className="flex flex-col gap-px pb-1">
                      {realmPinnedThreads.map((thread) =>
                        props.renderThreadRow(thread, "pinned", "realm-pinned"),
                      )}
                    </ul>
                  </ScrollArea>
                ) : null}
              </div>
            </div>
            {!pinnedCollapsed ? (
              <RealmPaneResizeHandle
                targetRef={pinnedPaneRef}
                containerRef={containerRef}
                direction="down"
                minHeight={64}
                testId="realm-resize-pinned"
                label={gt`Resize Pinned section`}
                onCommit={(height) => setRealmPaneHeight("pinned", height)}
                onReset={() => setRealmPaneHeight("pinned", null)}
              />
            ) : (
              <div className="h-px shrink-0 bg-sidebar-border/60" />
            )}
          </>
        ) : null}

        <div
          className={cn(
            "flex flex-col overflow-hidden px-2",
            foldersCollapsed ? "shrink-0" : "min-h-[112px] flex-1",
          )}
        >
          <SidebarFoldersHierarchySection
            tree={hierarchyTree}
            hasActiveRealm={activeRealm !== null}
            collapsed={foldersCollapsed}
            collapsedMap={realmCollapsedSections}
            lastVisitedAtById={localLastVisitedAtById}
            revealedThreadKey={revealedThreadKey}
            routeThreadKey={props.routeThreadKey}
            pinnedThreadKeys={pinnedThreadKeys}
            dragPayload={dragPayload}
            draftsSlot={props.draftsSlot}
            onToggleCollapsed={() => toggleRealmSectionCollapsed("projects")}
            onToggleNode={(nodeKey) => toggleRealmSectionCollapsed(nodeKey)}
            onAddFolder={(parentFolderId) =>
              setFolderDialog({
                open: true,
                mode: "create",
                parentFolderId,
                folderId: null,
                assignProjectKey: null,
                initialName: "",
                initialIcon: null,
                initialColor: null,
              })
            }
            onDragStartPayload={setDragPayload}
            onDragEndPayload={() => setDragPayload(null)}
            onDropProjectOnFolder={handleDropProjectOnFolder}
            onDropProjectOnProject={handleDropProjectOnProject}
            onDropFolderOnRoot={handleDropFolderOnRoot}
            onDropFolderOnFolder={handleDropFolderOnFolder}
            onDropThreadOnFolder={(threadKey, folderId) =>
              moveThreadsToFolder([threadKey], folderId)
            }
            onDropThreadOnThread={handleDropThreadOnThread}
            onFolderContextMenu={handleFolderContextMenu}
            onProjectContextMenu={handleProjectContextMenu}
            onNewThreadInProject={props.onNewThreadInProject}
            renderThreadRow={(thread, section, parentRowId) =>
              props.renderThreadRow(thread, section, parentRowId)
            }
          />
        </div>

        {!activityCollapsed && !foldersCollapsed ? (
          <RealmPaneResizeHandle
            targetRef={activityPaneRef}
            containerRef={containerRef}
            direction="up"
            minHeight={80}
            testId="realm-resize-activity"
            label={gt`Resize Activity section`}
            onCommit={(height) => setRealmPaneHeight("activity", height)}
            onReset={() => setRealmPaneHeight("activity", null)}
          />
        ) : (
          <div
            className={cn(
              "h-px shrink-0 bg-sidebar-border/60",
              foldersCollapsed && activityCollapsed && "mt-auto",
            )}
          />
        )}

        <div
          ref={activityPaneRef}
          style={
            !activityCollapsed && !foldersCollapsed
              ? { height: `${realmPaneHeights["activity"] ?? 232}px` }
              : undefined
          }
          className={cn(
            "flex min-h-0 flex-col bg-foreground/2 px-2",
            activityCollapsed ? "shrink-0" : foldersCollapsed ? "flex-1" : "shrink-0",
          )}
        >
          <SidebarRealmInboxSection
            buckets={activityBuckets}
            settledCount={props.settledCount}
            collapsed={activityCollapsed}
            allRealms={
              props.showRealmsPane
                ? {
                    // With "All projects" selected every realm is already listed.
                    checked: (activeRealm === null && !isUnassignedRealm) || showAllRealms,
                    disabled: activeRealm === null && !isUnassignedRealm,
                    onChange: setShowAllRealms,
                  }
                : null
            }
            hideWorking={hideWorking}
            onHideWorkingChange={setHideWorking}
            hiddenSettledCount={props.hiddenSettledCount}
            olderSettledLoading={props.olderSettledLoading}
            olderSettledFailed={props.olderSettledFailed}
            onShowMoreSettled={props.onShowMoreSettled}
            collapsedMap={realmCollapsedSections}
            routeThreadKey={props.routeThreadKey}
            onToggleSubSection={(sectionKey, defaultCollapsed) =>
              toggleRealmSectionCollapsed(sectionKey, defaultCollapsed)
            }
            onGoToFirstBlocked={goToFirstBlocked}
            onToggleCollapsed={() => toggleRealmSectionCollapsed("activity")}
            onShowInFolders={revealThreadInFolders}
            // Inbox rows keep their full card; the shelves under it are compact.
            renderThreadRow={(thread, section) => props.renderThreadRow(thread, section)}
          />
        </div>
      </div>

      {props.showRealmsPane ? (
        <RealmEditorDialog
          open={switcher.editorState.open}
          editingRealm={switcher.editorState.editingRealm}
          realms={realms}
          initialProjectKeys={props.projectScopeKeys}
          projectGroups={props.projectGroups}
          onOpenChange={(open) => switcher.setEditorState((current) => ({ ...current, open }))}
          onSave={switcher.handleSaveRealm}
          onDelete={switcher.handleDeleteRealm}
        />
      ) : null}

      <RealmFolderDialog
        open={folderDialog.open}
        mode={folderDialog.mode}
        initialName={folderDialog.initialName}
        initialParentFolderId={folderDialog.parentFolderId}
        parentFolderOptions={buildFolderParentOptions(
          activeFolders,
          folderDialog.mode === "edit" ? folderDialog.folderId : null,
        )}
        initialIcon={folderDialog.initialIcon}
        initialColor={folderDialog.initialColor}
        onOpenChange={(open) => setFolderDialog((current) => ({ ...current, open }))}
        onSubmit={({ name, parentFolderId, icon, color }) => {
          if (folderDialog.mode !== "edit" && activeFolders.length >= MAX_REALM_FOLDERS) {
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: gt`Folder limit reached`,
                description: gt`Delete a folder before adding another.`,
              }),
            );
            return;
          }
          if (parentFolderId) {
            setRealmSectionCollapsed(`folder:${parentFolderId}`, false);
          }
          const ownerScope = resolveFolderOwnerScope(
            folderScope,
            folderDialog.mode === "edit" ? folderDialog.folderId : parentFolderId,
          );
          updateRealmData(
            patchScopedFolders(
              ownerScope,
              (folders) =>
                folderDialog.mode === "edit" && folderDialog.folderId
                  ? updateFolderInList(folders, folderDialog.folderId, {
                      name,
                      parentFolderId,
                      icon,
                      color,
                    })
                  : addFolderToList(folders, {
                      name,
                      parentFolderId,
                      icon,
                      color,
                      initialProjectKey: folderDialog.assignProjectKey,
                    }),
              folderDialog.assignProjectKey ?? undefined,
            ),
          );
        }}
      />
    </>
  );
}

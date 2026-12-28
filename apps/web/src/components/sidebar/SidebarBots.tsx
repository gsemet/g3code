import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor } from "@dnd-kit/modifiers";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ProjectFolderDot } from "@t3tools/client-runtime/state/thread-list";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { textDirection } from "~/textDirection";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { moveBot, useBotThreadStore } from "../../botThreadStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { classifyRealmThreadStatus } from "../../lib/realms";
import { cn } from "~/lib/utils";
import { useUiStateStore } from "../../uiStateStore";
import { CircleHelpFilledIcon } from "../Icons";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { BotAvatar } from "./BotAvatar";
import { REALM_ATTENTION_ICON_CLASS_NAME, REALM_STATUS_DOT_CLASS_NAME } from "./realmStatusDot";
import { BotProgress, botProgressId, BotTooltip } from "./ThreadProgress";

const threadKeyOf = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

/** Takes the bots out of a thread list: they show as tiles above it, and nowhere else. */
export function splitBotThreads(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  botKeys: ReadonlyArray<string>,
): {
  readonly bots: ReadonlyArray<EnvironmentThreadShell>;
  readonly others: ReadonlyArray<EnvironmentThreadShell>;
} {
  if (botKeys.length === 0) return { bots: [], others: threads };
  const rank = new Map(botKeys.map((key, index) => [key, index]));
  const isBot = (thread: EnvironmentThreadShell) =>
    thread.pinnedAt != null && rank.has(threadKeyOf(thread));
  return {
    bots: threads
      .filter(isBot)
      .toSorted((left, right) => rank.get(threadKeyOf(left))! - rank.get(threadKeyOf(right))!),
    others: threads.filter((thread) => !isBot(thread)),
  };
}

const DRAG_MODIFIERS = [restrictToFirstScrollableAncestor];

function SortableBot(props: {
  readonly threadKey: string;
  readonly disabled: boolean;
  readonly children: ReactNode;
}) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.threadKey,
    disabled: props.disabled,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("min-w-0 list-none", isDragging && "relative z-10 opacity-80")}
      {...listeners}
    >
      {props.children}
    </li>
  );
}

/** The threads turned into bots, as a grid of avatars above the thread lists. */
export function SidebarBots(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly routeThreadKey: string | null;
  readonly onNavigateToThread: (ref: ScopedThreadRef) => void;
  readonly onContextMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  /** The title editor, in place of the name of the bot being renamed. */
  readonly renderRename: (thread: EnvironmentThreadShell) => ReactNode;
}) {
  const gt = useGT();
  const avatars = useBotThreadStore((state) => state.bots);
  const lastVisitedAtById = useUiStateStore((store) => store.threadLastVisitedAtById);
  // A few pixels tell a drag from a click on the bot.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  if (props.threads.length === 0) return null;
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) moveBot(String(active.id), String(over.id));
  };
  const statusOf = (
    thread: EnvironmentThreadShell,
  ): { readonly dot: ProjectFolderDot; readonly label: string } | null => {
    switch (classifyRealmThreadStatus(thread, lastVisitedAtById)) {
      case "needsInput":
        return { dot: "attention", label: gt({ context: "sidebar section" })`Needs input` };
      case "done":
        return {
          dot: "unread",
          label: gt({
            context: "sidebar section, finished threads not opened since",
          })`To review`,
        };
      case "working":
        return { dot: "working", label: gt({ context: "sidebar section" })`Working` };
      default:
        return null;
    }
  };
  return (
    <div data-testid="sidebar-bots" className="flex max-h-60 min-h-0 shrink-0 flex-col">
      <ScrollArea hideScrollbars scrollFade scrollFadePadding={false} viewportTabIndex={-1}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={DRAG_MODIFIERS}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={props.threads.map(threadKeyOf)} strategy={rectSortingStrategy}>
            <ul
              aria-label={gt`Bots`}
              className="grid grid-cols-[repeat(auto-fill,minmax(--spacing(20),1fr))] gap-1 px-2 py-1.5"
            >
              {props.threads.map((thread) => {
                const ref = scopeThreadRef(thread.environmentId, thread.id);
                const threadKey = scopedThreadKey(ref);
                const avatar = avatars[threadKey];
                if (!avatar) return null;
                const status = statusOf(thread);
                const isActive = props.routeThreadKey === threadKey;
                const rename = props.renderRename(thread);
                const className = cn(
                  "relative flex w-full min-w-0 flex-col items-center gap-1 rounded-lg px-1 pt-2 pb-1.5 text-xs",
                  isActive
                    ? "bg-sidebar-row-active text-sidebar-foreground"
                    : "text-sidebar-foreground/80",
                );
                const face = (
                  <>
                    <BotProgress threadKey={threadKey}>
                      <BotAvatar
                        avatar={avatar}
                        className={cn(
                          "size-10",
                          status?.dot === "working" && "motion-safe:animate-bot-working",
                        )}
                      />
                    </BotProgress>
                    {status?.dot === "attention" ? (
                      <CircleHelpFilledIcon
                        aria-hidden
                        className={cn(
                          "absolute end-1.5 top-1 size-4.5",
                          REALM_ATTENTION_ICON_CLASS_NAME,
                        )}
                      />
                    ) : status ? (
                      <span
                        className={cn(
                          "absolute end-2 top-2 size-2 rounded-full",
                          REALM_STATUS_DOT_CLASS_NAME[status.dot],
                        )}
                      />
                    ) : null}
                  </>
                );
                return (
                  <SortableBot
                    key={threadKey}
                    threadKey={threadKey}
                    disabled={rename != null && rename !== false}
                  >
                    {rename ? (
                      <div className={className}>
                        {face}
                        <div className="flex w-full">{rename}</div>
                      </div>
                    ) : (
                      <SharedTooltipTrigger
                        label={
                          <BotTooltip
                            threadKey={threadKey}
                            title={status ? `${thread.title} · ${status.label}` : thread.title}
                          />
                        }
                        render={
                          <button
                            type="button"
                            aria-current={isActive ? "page" : undefined}
                            aria-label={status ? `${thread.title}, ${status.label}` : thread.title}
                            aria-describedby={botProgressId(threadKey)}
                            className={cn(
                              className,
                              "cursor-pointer outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                              !isActive &&
                                "hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
                            )}
                            onClick={() => props.onNavigateToThread(ref)}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              props.onContextMenu(
                                ref,
                                { x: event.clientX, y: event.clientY },
                                contextMenuSourceOf(event),
                              );
                            }}
                          />
                        }
                      >
                        {face}
                        <span
                          className={cn(
                            "line-clamp-2 w-full text-center leading-tight text-balance wrap-anywhere",
                            status && "font-medium",
                          )}
                          dir={textDirection(thread.title)}
                        >
                          {thread.title}
                        </span>
                      </SharedTooltipTrigger>
                    )}
                  </SortableBot>
                );
              })}
            </ul>
          </SortableContext>
        </DndContext>
      </ScrollArea>
    </div>
  );
}

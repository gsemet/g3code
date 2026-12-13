import { T, useGT } from "gt-react";
import {
  BellOffIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  LayersIcon,
  PaletteIcon,
  PinIcon,
  PlusIcon,
  RocketIcon,
  SearchIcon,
} from "lucide-react";

import { cn } from "../../lib/utils";
import { updateRealmData, useRealmDataStore } from "../../realmDataStore";
import { REALM_FOLDER_TINT_CLASS_NAMES } from "../sidebar/realmFolderTint";
import { REALM_STATUS_DOT_CLASS_NAME } from "../sidebar/realmStatusDot";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings } from "./useScopedSettings";

const PREVIEW_META = {
  apiServer: "api-server · 2m",
  webApp: "web-app · 6m",
  ossCli: "oss-cli · 14m",
  branchAuth: "feat/oauth · 2m",
  branchMobile: "fix/layout · 6m",
} as const;

function MiniSectionHeader(props: {
  readonly label: string;
  readonly count?: string;
  readonly expanded?: boolean;
}) {
  const expanded = props.expanded ?? true;
  return (
    <div className="flex items-center justify-between gap-1 px-1 py-0.5 text-3xs font-medium text-sidebar-muted-foreground">
      <span className="flex items-center gap-1 truncate">
        {expanded ? (
          <ChevronDownIcon aria-hidden className="size-2.5 shrink-0" />
        ) : (
          <ChevronRightIcon aria-hidden className="size-2.5 shrink-0" />
        )}
        <span className="truncate">{props.label}</span>
      </span>
      {props.count ? <span className="tabular-nums opacity-80">{props.count}</span> : null}
    </div>
  );
}

function MiniResizeDivider() {
  return (
    <div aria-hidden className="my-1 flex items-center justify-center">
      <div className="h-px flex-1 bg-sidebar-border/80" />
      <div className="mx-1.5 h-1 w-5 rounded-full bg-sidebar-border" />
      <div className="h-px flex-1 bg-sidebar-border/80" />
    </div>
  );
}

function MiniBranchRail(props: { readonly isLast: boolean; readonly tinted?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute start-2 -top-px bottom-0 w-2",
        props.tinted ? "text-(--folder-tint) opacity-70" : "text-sidebar-foreground opacity-25",
      )}
    >
      {props.isLast ? null : <span className="absolute inset-y-0 start-0 w-px bg-current" />}
      <span className="absolute start-0 top-0 h-3 w-full rounded-es border-s border-b border-current" />
    </span>
  );
}

function MiniPinnedRow(props: {
  readonly customStyle: boolean;
  readonly largeIcon: boolean;
  readonly compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-md px-1.5",
        props.compact ? "py-0.5" : "py-1",
        props.customStyle && "bg-primary/10 ring-1 ring-inset ring-primary/25",
      )}
    >
      {props.customStyle ? (
        <span
          aria-hidden
          className={cn(
            "shrink-0 leading-none",
            props.largeIcon && !props.compact ? "text-xs" : "text-2xs",
          )}
        >
          🛠️
        </span>
      ) : (
        <PinIcon aria-hidden className="size-2.5 shrink-0 text-sidebar-muted-foreground" />
      )}
      <span className="min-w-0 flex-1 truncate font-medium">
        <T>Fix auth refresh</T>
      </span>
      {props.compact ? (
        <span className="shrink-0 text-3xs tabular-nums text-sidebar-muted-foreground">5m</span>
      ) : null}
    </div>
  );
}

export function SidebarLabsPreview(props: {
  readonly realmsEnabled: boolean;
  readonly virtualFoldersEnabled: boolean;
  readonly pinnedInFolders: boolean;
  readonly boringSidebarEnabled: boolean;
  readonly boringSidebarMultilineRows: boolean;
  readonly threadGroupsEnabled: boolean;
  readonly coloredGroupsEnabled?: boolean;
  readonly pinnedStyleEnabled?: boolean;
  readonly pinnedLargeIcon?: boolean;
}) {
  const gt = useGT();
  const coloredGroupsEnabled = props.coloredGroupsEnabled ?? false;
  const pinnedStyleEnabled = props.pinnedStyleEnabled ?? false;
  const pinnedLargeIcon = props.pinnedLargeIcon ?? false;
  const effectiveBoring = props.boringSidebarEnabled && !props.virtualFoldersEnabled;
  const effectiveThreadGroups = props.threadGroupsEnabled && !props.virtualFoldersEnabled;
  const effectiveFolderTint = coloredGroupsEnabled && props.virtualFoldersEnabled;
  const effectiveGroupTint = coloredGroupsEnabled && effectiveThreadGroups;
  const showPinnedSection = !(props.virtualFoldersEnabled && props.pinnedInFolders);

  const layoutLabel = props.virtualFoldersEnabled
    ? gt`Virtual Folders`
    : effectiveBoring
      ? gt`Boring sidebar`
      : effectiveThreadGroups
        ? gt`Thread groups`
        : gt`Standard sidebar`;
  const modeLabel = props.realmsEnabled ? gt`Realms + ${{ layout: layoutLabel }}` : layoutLabel;
  const hasCustomLayout =
    props.realmsEnabled ||
    props.virtualFoldersEnabled ||
    effectiveBoring ||
    effectiveThreadGroups ||
    pinnedStyleEnabled;

  return (
    <div data-testid="realms-labs-preview" className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:flex-row sm:items-start">
        <div
          aria-label={gt`Sidebar layout preview`}
          className="flex w-full shrink-0 flex-col rounded-lg border border-sidebar-border bg-sidebar p-2 text-2xs text-sidebar-foreground shadow-xs sm:w-64"
        >
          <div className="mb-1.5 flex items-center justify-between gap-1.5 px-1">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-accent/45 px-2 py-1 text-3xs text-sidebar-muted-foreground">
              <SearchIcon aria-hidden className="size-2.5 shrink-0" />
              <span className="truncate">
                <T>Search threads…</T>
              </span>
            </div>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-accent/45 text-sidebar-muted-foreground">
              <PlusIcon aria-hidden className="size-2.5" />
            </span>
          </div>

          {props.realmsEnabled ? (
            <>
              <div className="flex items-center justify-between gap-1.5 rounded-md bg-accent/60 px-2 py-1 font-medium text-sidebar-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <LayersIcon
                    aria-hidden
                    className="size-3 shrink-0 text-sidebar-muted-foreground"
                  />
                  <span className="truncate">
                    <span className="font-normal text-sidebar-muted-foreground">
                      <T>Realm:</T>{" "}
                    </span>
                    <T>Work</T>
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-3xs tabular-nums text-sidebar-muted-foreground">
                  <span
                    className={cn("size-1.5 rounded-full", REALM_STATUS_DOT_CLASS_NAME.working)}
                  />
                  2
                  <ChevronDownIcon aria-hidden className="size-2.5 shrink-0" />
                </span>
              </div>
              <div className="my-1.5 h-px bg-sidebar-border/70" />
            </>
          ) : null}

          {showPinnedSection ? (
            <div className="flex flex-col gap-0.5">
              <MiniSectionHeader label={gt({ context: "sidebar section" })`Pinned`} />
              <MiniPinnedRow customStyle={pinnedStyleEnabled} largeIcon={pinnedLargeIcon} />
            </div>
          ) : null}

          {props.virtualFoldersEnabled ? (
            <>
              {showPinnedSection ? <MiniResizeDivider /> : null}
              <div className="flex flex-col gap-0.5">
                <MiniSectionHeader label={gt`Virtual Folders`} />
                <div className={cn(effectiveFolderTint && REALM_FOLDER_TINT_CLASS_NAMES.indigo)}>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-1 rounded-md px-1.5 py-1",
                      effectiveFolderTint && "rounded-b-none bg-(--folder-tint)/22",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <ChevronDownIcon
                        aria-hidden
                        className="size-2.5 shrink-0 text-sidebar-muted-foreground"
                      />
                      <RocketIcon
                        aria-hidden
                        className="size-3 shrink-0"
                        style={{ color: "#6366f1" }}
                      />
                      <span className="truncate font-medium">
                        <T>Core</T>
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-3xs tabular-nums text-sidebar-muted-foreground">
                      <span className="inline-flex items-center gap-0.5">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            REALM_STATUS_DOT_CLASS_NAME.attention,
                          )}
                        />
                        1
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            REALM_STATUS_DOT_CLASS_NAME.working,
                          )}
                        />
                        2
                      </span>
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex flex-col gap-px",
                      effectiveFolderTint && "rounded-b-md bg-(--folder-tint)/10 pb-0.5",
                    )}
                  >
                    <div className="relative ps-5">
                      <MiniBranchRail isLast={false} tinted={effectiveFolderTint} />
                      <div className="flex items-center justify-between gap-1 rounded-md px-1.5 py-0.5 text-sidebar-foreground/90">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <ChevronDownIcon
                            aria-hidden
                            className="size-2.5 shrink-0 text-sidebar-muted-foreground"
                          />
                          <FolderIcon
                            aria-hidden
                            className="size-3 shrink-0 text-sidebar-muted-foreground"
                          />
                          <span className="truncate font-medium">api-server</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-3xs tabular-nums text-sidebar-muted-foreground">
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              REALM_STATUS_DOT_CLASS_NAME.attention,
                            )}
                          />
                          1
                        </span>
                      </div>
                      <div className="flex flex-col gap-px">
                        {props.pinnedInFolders ? (
                          <div className="relative ps-5">
                            <MiniBranchRail isLast={false} tinted={effectiveFolderTint} />
                            <MiniPinnedRow
                              customStyle={pinnedStyleEnabled}
                              largeIcon={pinnedLargeIcon}
                              compact
                            />
                          </div>
                        ) : null}
                        <div className="relative ps-5">
                          <MiniBranchRail isLast tinted={effectiveFolderTint} />
                          <div className="flex items-center justify-between gap-1.5 rounded-md bg-accent/70 px-1.5 py-0.5">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  REALM_STATUS_DOT_CLASS_NAME.attention,
                                )}
                              />
                              <span className="truncate font-medium">
                                <T>Migrate OAuth tokens</T>
                              </span>
                            </span>
                            <span className="shrink-0 text-3xs tabular-nums text-sidebar-muted-foreground">
                              2m
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="relative ps-5">
                      <MiniBranchRail isLast tinted={effectiveFolderTint} />
                      <div className="flex items-center justify-between gap-1 rounded-md px-1.5 py-0.5 text-sidebar-muted-foreground">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <ChevronRightIcon aria-hidden className="size-2.5 shrink-0" />
                          <FolderIcon aria-hidden className="size-3 shrink-0" />
                          <span className="truncate">web-app</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-3xs tabular-nums">
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              REALM_STATUS_DOT_CLASS_NAME.working,
                            )}
                          />
                          2
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <MiniResizeDivider />

              <div className="flex flex-col gap-0.5">
                <MiniSectionHeader label={gt`Inbox`} count="1" />
                <div className="flex flex-col gap-0.5 rounded-md bg-accent/70 px-1.5 py-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        REALM_STATUS_DOT_CLASS_NAME.attention,
                      )}
                    />
                    <span className="truncate font-medium">
                      <T>Migrate OAuth tokens</T>
                    </span>
                  </div>
                  <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                    {PREVIEW_META.apiServer}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2 py-0.5 text-3xs">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn("size-1.5 rounded-full", REALM_STATUS_DOT_CLASS_NAME.unread)}
                    />
                    {gt({
                      context: "sidebar section, finished threads not opened since",
                    })`To review`}
                  </span>
                  <span className="tabular-nums text-sidebar-muted-foreground">2</span>
                </div>
                <div className="flex items-center justify-between px-2 py-0.5 text-3xs text-sidebar-muted-foreground/80">
                  <T>Settled</T>
                  <span className="tabular-nums">12</span>
                </div>
              </div>
            </>
          ) : effectiveBoring ? (
            <div className="mt-1.5 flex flex-col gap-1">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-1 px-1 py-0.5 font-medium text-sidebar-foreground/90">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ChevronDownIcon
                      aria-hidden
                      className="size-2.5 shrink-0 text-sidebar-muted-foreground"
                    />
                    <FolderIcon
                      aria-hidden
                      className="size-3 shrink-0 text-sidebar-muted-foreground"
                    />
                    <span className="truncate">api-server</span>
                  </span>
                  <span className="text-3xs tabular-nums text-sidebar-muted-foreground">2</span>
                </div>
                <div className="flex flex-col gap-0.5 pl-4">
                  <div className="flex flex-col gap-0.5 rounded-md bg-accent/70 px-1.5 py-0.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            REALM_STATUS_DOT_CLASS_NAME.attention,
                          )}
                        />
                        <span className="truncate font-medium">
                          <T>Migrate OAuth tokens</T>
                        </span>
                      </span>
                      {!props.boringSidebarMultilineRows ? (
                        <span className="shrink-0 text-3xs tabular-nums text-sidebar-muted-foreground">
                          2m
                        </span>
                      ) : null}
                    </div>
                    {props.boringSidebarMultilineRows ? (
                      <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                        {PREVIEW_META.branchAuth}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-md px-1.5 py-0.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            REALM_STATUS_DOT_CLASS_NAME.working,
                          )}
                        />
                        <span className="truncate">
                          <T>Polish mobile layout</T>
                        </span>
                      </span>
                      {!props.boringSidebarMultilineRows ? (
                        <span className="shrink-0 text-3xs tabular-nums text-sidebar-muted-foreground">
                          6m
                        </span>
                      ) : null}
                    </div>
                    {props.boringSidebarMultilineRows ? (
                      <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                        {PREVIEW_META.branchMobile}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 px-1 py-0.5 text-sidebar-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <ChevronRightIcon aria-hidden className="size-2.5 shrink-0" />
                  <FolderIcon aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">web-app</span>
                </span>
                <span className="text-3xs tabular-nums">1</span>
              </div>
              <div className="mt-0.5 border-t border-sidebar-border/60 pt-1">
                <MiniSectionHeader
                  label={gt({ context: "sidebar section" })`Settled`}
                  count="12"
                  expanded={false}
                />
              </div>
            </div>
          ) : (
            <div className="mt-1.5 flex flex-col gap-0.5">
              <MiniSectionHeader label={gt({ context: "sidebar section" })`Active`} />
              {effectiveThreadGroups ? (
                <div
                  className={cn(
                    "flex flex-col",
                    effectiveGroupTint && REALM_FOLDER_TINT_CLASS_NAMES.indigo,
                  )}
                >
                  <div
                    className={cn(
                      "flex items-center justify-between gap-1 rounded-t-md px-1.5 py-1 font-medium",
                      effectiveGroupTint
                        ? "bg-(--folder-tint)/22 text-sidebar-foreground"
                        : "text-sidebar-foreground/85",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <ChevronDownIcon
                        aria-hidden
                        className={cn(
                          "size-2.5 shrink-0",
                          effectiveGroupTint
                            ? "text-(--folder-tint)"
                            : "text-sidebar-muted-foreground",
                        )}
                      />
                      <span className="truncate">
                        <T>Release v2</T>
                      </span>
                    </span>
                    <span className="text-3xs tabular-nums text-sidebar-muted-foreground">2</span>
                  </div>
                  <div
                    className={cn(
                      "flex flex-col gap-px",
                      effectiveGroupTint && "rounded-b-md bg-(--folder-tint)/10 pb-0.5",
                    )}
                  >
                    <div className="relative ps-5">
                      <MiniBranchRail isLast={false} tinted={effectiveGroupTint} />
                      <div className="flex flex-col gap-0.5 rounded-md bg-accent/70 px-1.5 py-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              REALM_STATUS_DOT_CLASS_NAME.attention,
                            )}
                          />
                          <span className="truncate font-medium">
                            <T>Migrate OAuth tokens</T>
                          </span>
                        </div>
                        <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                          {PREVIEW_META.apiServer}
                        </span>
                      </div>
                    </div>
                    <div className="relative ps-5">
                      <MiniBranchRail isLast tinted={effectiveGroupTint} />
                      <div className="flex flex-col gap-0.5 rounded-md px-1.5 py-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "size-1.5 shrink-0 rounded-full",
                              REALM_STATUS_DOT_CLASS_NAME.working,
                            )}
                          />
                          <span className="truncate">
                            <T>Polish mobile layout</T>
                          </span>
                        </div>
                        <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                          {PREVIEW_META.webApp}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-0.5 rounded-md bg-accent/70 px-1.5 py-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          REALM_STATUS_DOT_CLASS_NAME.attention,
                        )}
                      />
                      <span className="truncate font-medium">
                        <T>Migrate OAuth tokens</T>
                      </span>
                    </div>
                    <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                      {PREVIEW_META.apiServer}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 rounded-md px-1.5 py-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          REALM_STATUS_DOT_CLASS_NAME.working,
                        )}
                      />
                      <span className="truncate">
                        <T>Polish mobile layout</T>
                      </span>
                    </div>
                    <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                      {PREVIEW_META.webApp}
                    </span>
                  </div>
                </>
              )}
              {!props.realmsEnabled ? (
                <div className="flex flex-col gap-0.5 rounded-md px-1.5 py-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        REALM_STATUS_DOT_CLASS_NAME.unread,
                      )}
                    />
                    <span className="truncate">
                      <T>Fix CI cache</T>
                    </span>
                  </div>
                  <span className="truncate pl-3 text-3xs text-sidebar-muted-foreground">
                    {PREVIEW_META.ossCli}
                  </span>
                </div>
              ) : null}
              <div className="mt-1 border-t border-sidebar-border/60 pt-1">
                <MiniSectionHeader
                  label={gt({ context: "sidebar section" })`Settled`}
                  count="12"
                  expanded={false}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-medium",
                hasCustomLayout ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground",
              )}
            >
              {modeLabel}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {props.virtualFoldersEnabled ? (
              props.realmsEnabled ? (
                <T>
                  Switch isolated Realms at the top, browse nested Virtual Folders in the middle,
                  and triage live thread status in the docked Inbox pane.
                </T>
              ) : (
                <T>
                  Group all projects into nested Virtual Folders with custom icons, colors,
                  recursive status counts, drag &amp; drop, and resizable panes.
                </T>
              )
            ) : effectiveBoring ? (
              <T>
                Group active threads into collapsible project folders, with Pinned threads on top
                and Snoozed and Settled shelves below.
              </T>
            ) : effectiveThreadGroups ? (
              <T>
                Keep related threads clustered under collapsible Thread groups across projects and
                machines.
              </T>
            ) : props.realmsEnabled ? (
              <T>
                Filter the standard sidebar by Realm, silence background Realms, and jump back to
                each Realm's last active thread automatically.
              </T>
            ) : (
              <T>
                Default T3 Code sidebar showing Pinned, Active, and Settled threads across all
                projects. Toggle any option below to preview its layout.
              </T>
            )}
          </p>
          <ul className="flex flex-col gap-1 text-2xs text-muted-foreground">
            {props.realmsEnabled ? (
              <li className="flex items-center gap-1.5">
                <BellOffIcon aria-hidden className="size-3 shrink-0 text-foreground/70" />
                <span>
                  <T>Notifications from inactive Realms are silenced.</T>
                </span>
              </li>
            ) : null}
            {props.virtualFoldersEnabled ? (
              <li className="flex items-center gap-1.5">
                <FolderIcon aria-hidden className="size-3 shrink-0 text-foreground/70" />
                <span>
                  <T>
                    Drag projects, threads, or folders to reorganize, or right-click to customize
                    icons and colors.
                  </T>
                </span>
              </li>
            ) : null}
            {effectiveFolderTint || effectiveGroupTint ? (
              <li className="flex items-center gap-1.5">
                <PaletteIcon aria-hidden className="size-3 shrink-0 text-foreground/70" />
                <span>
                  <T>Pastel tints highlight colored folders and thread groups.</T>
                </span>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function RealmsLabsSection() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const realmsEnabled = useRealmDataStore((data) => data.realmsEnabled);
  const virtualFoldersEnabled = useRealmDataStore((data) => data.virtualFoldersEnabled);
  const pinnedInFolders = useRealmDataStore((data) => data.pinnedInFolders);
  const gt = useGT();

  const blockedByBoring = !virtualFoldersEnabled && settings.boringSidebarEnabled;
  const blockedByGroups = !virtualFoldersEnabled && settings.threadGroupsEnabled;
  const virtualFoldersDisabled = blockedByBoring || blockedByGroups;
  const virtualFoldersDisabledTooltip =
    blockedByBoring && blockedByGroups
      ? gt`Turn off Boring sidebar and Thread groups first.`
      : blockedByBoring
        ? gt`Turn off Boring sidebar first.`
        : blockedByGroups
          ? gt`Turn off Thread groups first.`
          : undefined;
  const virtualFoldersStatus =
    blockedByBoring && blockedByGroups
      ? gt`Off while Boring sidebar and Thread groups are on.`
      : blockedByBoring
        ? gt`Off while Boring sidebar is on.`
        : blockedByGroups
          ? gt`Off while Thread groups is on.`
          : undefined;

  const virtualFoldersSwitch = (
    <Switch
      checked={virtualFoldersEnabled}
      disabled={virtualFoldersDisabled}
      onCheckedChange={(checked) => updateRealmData({ virtualFoldersEnabled: Boolean(checked) })}
      aria-label={gt`Virtual project folders`}
    />
  );

  return (
    <>
      <SettingsRow
        {...searchableSetting("realms")}
        devicePreference
        description={gt`Organize projects into isolated workspaces (Realms) that silence notifications from other Realms and restore your last thread when switching.`}
        control={
          <Switch
            checked={realmsEnabled}
            onCheckedChange={(checked) => updateRealmData({ realmsEnabled: Boolean(checked) })}
            aria-label={gt`Realms`}
          />
        }
      />
      <SettingsRow
        {...searchableSetting("virtual-folders")}
        devicePreference
        description={gt`Organize projects and active threads in nested Virtual Folders above the standard Inbox, Working, Snoozed, and Settled view. Exclusive with Boring sidebar and Thread groups.`}
        status={virtualFoldersStatus}
        control={
          virtualFoldersDisabledTooltip ? (
            <SharedTooltipTrigger
              render={<span className="inline-flex" />}
              label={virtualFoldersDisabledTooltip}
            >
              {virtualFoldersSwitch}
            </SharedTooltipTrigger>
          ) : (
            virtualFoldersSwitch
          )
        }
      >
        {virtualFoldersEnabled ? (
          <div className="mt-2 mb-2 border-l-2 border-border/60 ps-3">
            <SettingsRow
              {...searchableSetting("pinned-in-folders")}
              devicePreference
              className="px-0 py-2 sm:px-0"
              description={gt`Show pinned threads at the top of their project in Virtual Folders, instead of in a Pinned section above them.`}
              control={
                <Switch
                  checked={pinnedInFolders}
                  onCheckedChange={(checked) =>
                    updateRealmData({ pinnedInFolders: Boolean(checked) })
                  }
                  aria-label={gt`Pinned threads in their folders`}
                />
              }
            />
          </div>
        ) : null}
      </SettingsRow>
    </>
  );
}

import { LayersIcon } from "lucide-react";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import type { RealmConfig, RealmFolderConfig } from "../lib/realmSchema";
import { isUnassignedRealmId, resolveActiveRealm, resolveMergedRealmFolders } from "../lib/realms";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import {
  ADDON_ICON_CLASS,
  ITEM_ICON_CLASS,
  type CommandPaletteActionItem,
  type CommandPaletteGroup,
  type CommandPaletteSubmenuItem,
} from "./CommandPalette.logic";
import { RealmFolderGlyph } from "./sidebar/SidebarRealmsDialogs";

const NEW_THREAD_IN_PREFIX = "new-thread-in:";

function itemProjectKey(
  item: CommandPaletteActionItem,
  projectGroupByTargetKey: ReadonlyMap<string, SidebarProjectSnapshot>,
): string | null {
  if (!item.value.startsWith(NEW_THREAD_IN_PREFIX)) return null;
  const targetKey = item.value.slice(NEW_THREAD_IN_PREFIX.length);
  return projectGroupByTargetKey.get(targetKey)?.projectKey ?? null;
}

/**
 * Builds nested Virtual Folder navigation groups for the New Thread command palette picker
 * while keeping flat search across all projects when typing a query.
 */
export function buildNewThreadRealmGroups(
  input: {
    readonly virtualFoldersEnabled: boolean;
    readonly realmsEnabled: boolean;
    readonly realms: ReadonlyArray<RealmConfig>;
    readonly defaultFolders: ReadonlyArray<RealmFolderConfig>;
    readonly activeRealmId: string | null;
    readonly groupValue: string;
    readonly projectThreadItems: ReadonlyArray<CommandPaletteActionItem>;
    readonly projectGroupByTargetKey: ReadonlyMap<string, SidebarProjectSnapshot>;
    readonly addProjectAction: CommandPaletteActionItem;
    readonly query: string;
  },
  resolve: MessageResolver = m,
): ReadonlyArray<CommandPaletteGroup> | null {
  if (!input.virtualFoldersEnabled && !input.realmsEnabled) return null;

  const isUnassigned = input.realmsEnabled && isUnassignedRealmId(input.activeRealmId);
  const activeRealm = input.realmsEnabled
    ? resolveActiveRealm(input.realms, input.activeRealmId)
    : null;
  const folders: ReadonlyArray<RealmFolderConfig> = input.virtualFoldersEnabled
    ? activeRealm !== null
      ? (activeRealm.folders ?? [])
      : isUnassigned
        ? input.defaultFolders
        : resolveMergedRealmFolders(input.realms, input.defaultFolders)
    : [];

  if (folders.length === 0 && activeRealm === null && !isUnassigned) return null;

  const claimedProjectKeys = isUnassigned
    ? new Set(input.realms.flatMap((realm) => realm.projectKeys))
    : null;
  const activeRealmProjectKeys = activeRealm !== null ? new Set(activeRealm.projectKeys) : null;

  const scopedItems: CommandPaletteActionItem[] = [];
  const otherItems: CommandPaletteActionItem[] = [];
  const itemByProjectKey = new Map<string, CommandPaletteActionItem>();
  const nonProjectItems: CommandPaletteActionItem[] = [];

  for (const item of input.projectThreadItems) {
    const projectKey = itemProjectKey(item, input.projectGroupByTargetKey);
    if (projectKey === null) {
      scopedItems.push(item);
      nonProjectItems.push(item);
      continue;
    }
    const inScope =
      activeRealmProjectKeys !== null
        ? activeRealmProjectKeys.has(projectKey)
        : claimedProjectKeys !== null
          ? !claimedProjectKeys.has(projectKey)
          : true;
    if (inScope) {
      scopedItems.push(item);
      itemByProjectKey.set(projectKey, item);
    } else {
      otherItems.push(item);
    }
  }

  // While typing a search query, flatten all projects so nested folder projects stay immediately searchable.
  if (input.query.trim().length > 0) {
    const combined = [...scopedItems, ...otherItems];
    return [
      {
        value: input.groupValue,
        label: resolve(msg("Projects")),
        items: combined.length > 0 ? combined : [input.addProjectAction],
      },
    ];
  }

  const folderById = new Map(folders.map((folder) => [folder.id, folder] as const));
  const homeFolderByProjectKey = new Map<string, string>();
  for (const folder of folders) {
    for (const projectKey of folder.projectKeys) {
      if (!itemByProjectKey.has(projectKey) || homeFolderByProjectKey.has(projectKey)) continue;
      homeFolderByProjectKey.set(projectKey, folder.id);
    }
  }

  const childFoldersByParent = new Map<string | null, RealmFolderConfig[]>();
  for (const folder of folders) {
    const parentId =
      folder.parentFolderId &&
      folder.parentFolderId !== folder.id &&
      folderById.has(folder.parentFolderId)
        ? folder.parentFolderId
        : null;
    const list = childFoldersByParent.get(parentId);
    if (list) list.push(folder);
    else childFoldersByParent.set(parentId, [folder]);
  }

  const visited = new Set<string>();
  const buildFolderItem = (folder: RealmFolderConfig): CommandPaletteSubmenuItem | null => {
    if (visited.has(folder.id)) return null;
    visited.add(folder.id);

    const childSubmenus = (childFoldersByParent.get(folder.id) ?? [])
      .map(buildFolderItem)
      .filter((entry): entry is CommandPaletteSubmenuItem => entry !== null);
    const folderProjects: CommandPaletteActionItem[] = [];
    for (const projectKey of folder.projectKeys) {
      if (homeFolderByProjectKey.get(projectKey) !== folder.id) continue;
      const item = itemByProjectKey.get(projectKey);
      if (item) folderProjects.push(item);
    }
    if (childSubmenus.length === 0 && folderProjects.length === 0) return null;

    const groups: CommandPaletteGroup[] = [];
    if (childSubmenus.length > 0) {
      groups.push({
        value: `new-thread-folder:${folder.id}:folders`,
        label: resolve(msg("Virtual Folders")),
        items: childSubmenus,
      });
    }
    if (folderProjects.length > 0) {
      groups.push({
        value: `new-thread-folder:${folder.id}:projects`,
        label: folder.name,
        items: folderProjects,
      });
    }

    const parts: string[] = [];
    if (childSubmenus.length > 0) {
      parts.push(
        childSubmenus.length === 1
          ? resolve(msg("1 folder"))
          : resolve(msg`${{ count: childSubmenus.length }} folders`),
      );
    }
    if (folderProjects.length > 0) {
      parts.push(
        folderProjects.length === 1
          ? resolve(msg("1 project"))
          : resolve(msg`${{ count: folderProjects.length }} projects`),
      );
    }

    return {
      kind: "submenu",
      value: `new-thread-folder:${folder.id}`,
      title: folder.name,
      description: parts.join(" · "),
      searchTerms: [
        folder.name,
        ...folderProjects.flatMap((project) =>
          typeof project.title === "string" ? [project.title] : (project.searchTerms ?? []),
        ),
      ],
      icon: (
        <RealmFolderGlyph icon={folder.icon} color={folder.color} className="size-4 shrink-0" />
      ),
      addonIcon: (
        <RealmFolderGlyph icon={folder.icon} color={folder.color} className={ADDON_ICON_CLASS} />
      ),
      groups,
    };
  };

  const rootFolderItems = (childFoldersByParent.get(null) ?? [])
    .map(buildFolderItem)
    .filter((entry): entry is CommandPaletteSubmenuItem => entry !== null);

  const rootProjectItems: Array<CommandPaletteActionItem | CommandPaletteSubmenuItem> = [];
  for (const item of scopedItems) {
    const projectKey = itemProjectKey(item, input.projectGroupByTargetKey);
    if (projectKey === null) {
      rootProjectItems.push(item);
      continue;
    }
    if (!homeFolderByProjectKey.has(projectKey)) rootProjectItems.push(item);
  }

  if (otherItems.length > 0) {
    rootProjectItems.push({
      kind: "submenu",
      value: "new-thread-all-projects",
      title: resolve(msg("All projects")),
      description: resolve(msg`${{ count: input.projectThreadItems.length }} projects`),
      searchTerms: ["all projects", "other realms"],
      icon: <LayersIcon className={ITEM_ICON_CLASS} />,
      addonIcon: <LayersIcon className={ADDON_ICON_CLASS} />,
      groups: [
        {
          value: "new-thread-all-projects:list",
          label: resolve(msg("All projects")),
          items: input.projectThreadItems,
        },
      ],
    });
  }

  const groups: CommandPaletteGroup[] = [];
  if (rootFolderItems.length > 0) {
    groups.push({
      value: input.groupValue,
      label: activeRealm
        ? resolve(msg`${{ realm: activeRealm.name }} · Virtual Folders`)
        : resolve(msg("Virtual Folders")),
      items: rootFolderItems,
    });
  }
  const projectList =
    rootProjectItems.length > 0
      ? rootProjectItems
      : rootFolderItems.length === 0
        ? [input.addProjectAction]
        : nonProjectItems;
  if (projectList.length > 0) {
    groups.push({
      value: rootFolderItems.length > 0 ? `${input.groupValue}:projects` : input.groupValue,
      label: activeRealm
        ? activeRealm.name
        : isUnassigned
          ? resolve(msg("Projects without Realms"))
          : resolve(msg("Projects")),
      items: projectList,
    });
  }

  return groups;
}

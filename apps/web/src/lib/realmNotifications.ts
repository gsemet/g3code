import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  buildProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { getClientSettings, subscribeClientSettings } from "../hooks/useSettings";
import { useRealmDataStore } from "../realmDataStore";
import { useRealmUiStore } from "../realmUiStore";
import { environmentProjects } from "../state/projects";
import {
  isThreadInRealm,
  isThreadUnassigned,
  isUnassignedRealmId,
  resolveActiveRealm,
  resolveRealmScopedProjectKeys,
  type RealmProjectGroupLike,
} from "./realms";

/**
 * Caches the active Realm's allowed project keys so streaming thread updates do not
 * rebuild project groups on every notification check.
 */
export function createRealmNotificationFilter(
  registry: AtomRegistry.AtomRegistry,
  onScopeChange: () => void,
) {
  let dirty = true;
  let cachedRealms: ReturnType<typeof useRealmDataStore.getState>["realms"] = [];
  let cachedRealm: ReturnType<typeof resolveActiveRealm> = null;
  let cachedUnassignedOnly = false;
  let cachedProjectGroups: ReadonlyArray<RealmProjectGroupLike> = [];
  let cachedScopedKeys: ReadonlySet<string> | null = null;

  const invalidate = () => {
    dirty = true;
    onScopeChange();
  };

  const ensureCache = () => {
    if (!dirty) return;
    dirty = false;
    const { realmsEnabled, virtualFoldersEnabled, realms } = useRealmDataStore.getState();
    const { activeRealmId, showAllRealms } = useRealmUiStore.getState();
    cachedRealms = realms;
    if (!realmsEnabled || !activeRealmId || (showAllRealms && virtualFoldersEnabled)) {
      cachedRealm = null;
      cachedUnassignedOnly = false;
      cachedProjectGroups = [];
      cachedScopedKeys = null;
      return;
    }
    const projectGroups = buildProjectGroups({
      projects: registry.get(environmentProjects.projectsAtom),
      groupScratchProjects: true,
      settings: selectProjectGroupingSettings(getClientSettings()),
    }).map((group) => ({
      projectKey: group.key,
      memberProjectRefs: group.memberProjectRefs,
      archived: group.archived,
    }));
    cachedProjectGroups = projectGroups;
    if (isUnassignedRealmId(activeRealmId)) {
      cachedRealm = null;
      cachedUnassignedOnly = true;
      cachedScopedKeys = null;
      return;
    }
    cachedUnassignedOnly = false;
    cachedRealm = resolveActiveRealm(realms, activeRealmId);
    if (cachedRealm === null) {
      cachedScopedKeys = null;
      return;
    }
    cachedScopedKeys = resolveRealmScopedProjectKeys(cachedRealm, projectGroups);
  };

  const unsubscribes = [
    subscribeClientSettings(invalidate),
    useRealmDataStore.subscribe(invalidate),
    registry.subscribe(environmentProjects.projectsAtom, invalidate),
  ];
  let previousRealmId = useRealmUiStore.getState().activeRealmId;
  let previousShowAllRealms = useRealmUiStore.getState().showAllRealms;
  const unsubscribeUi = useRealmUiStore.subscribe((next) => {
    if (next.activeRealmId === previousRealmId && next.showAllRealms === previousShowAllRealms) {
      return;
    }
    previousRealmId = next.activeRealmId;
    previousShowAllRealms = next.showAllRealms;
    invalidate();
  });

  return {
    isMuted: (
      thread: Pick<EnvironmentThreadShell, "environmentId" | "id" | "projectId">,
    ): boolean => {
      ensureCache();
      if (cachedUnassignedOnly) {
        return !isThreadUnassigned(thread, cachedRealms, cachedProjectGroups);
      }
      if (cachedRealm === null) return false;
      return !isThreadInRealm(thread, cachedRealm, cachedScopedKeys, cachedRealms);
    },
    dispose: () => {
      unsubscribeUi();
      for (const unsubscribe of unsubscribes) unsubscribe();
    },
  };
}

import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import { useEffect } from "react";

import {
  canAssignThreadToRealm,
  findAssignedThreadRealmId,
  findRealmContainingThread,
  isThreadInRealm,
  isThreadUnassigned,
  isUnassignedRealmId,
  patchMoveThreadToRealm,
  patchThreadFolderOverride,
  resolveActiveRealm,
  resolveFolderOwnerScope,
  resolveMergedRealmFolders,
  resolveMergedThreadOverrides,
  resolveRealmScopedProjectKeys,
  UNASSIGNED_REALM_ID,
} from "../../lib/realms";
import type { RealmConfig } from "../../lib/realmSchema";
import { updateRealmData, useRealmDataStore } from "../../realmDataStore";
import { useRealmUiStore } from "../../realmUiStore";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";

function threadKeyOf(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

export function useSidebarRealmScope(projectGroups: ReadonlyArray<SidebarProjectSnapshot>) {
  const gt = useGT();
  const realmsEnabled = useRealmDataStore((data) => data.realmsEnabled);
  const virtualFoldersEnabled = useRealmDataStore((data) => data.virtualFoldersEnabled);
  const realms = useRealmDataStore((data) => data.realms);
  const realmDefaultFolders = useRealmDataStore((data) => data.realmDefaultFolders);
  const realmDefaultThreadOverrides = useRealmDataStore((data) => data.realmDefaultThreadOverrides);
  const activeRealmId = useRealmUiStore((store) => store.activeRealmId);
  const activitySettledExpanded = useRealmUiStore(
    (store) =>
      !store.realmCollapsedSections["activity"] &&
      store.realmCollapsedSections["activity:settled"] === false,
  );

  // Only the Virtual Folders workspace has the checkbox, so only it widens the lists.
  const showAllRealms = useRealmUiStore((store) => store.showAllRealms) && virtualFoldersEnabled;
  const isUnassignedRealm = realmsEnabled && isUnassignedRealmId(activeRealmId);
  const activeRealm = realmsEnabled ? resolveActiveRealm(realms, activeRealmId) : null;
  const activeRealmScopedProjectKeys = realmsEnabled
    ? resolveRealmScopedProjectKeys(activeRealm, projectGroups)
    : null;
  const activeFolders =
    activeRealm !== null
      ? (activeRealm.folders ?? [])
      : isUnassignedRealm
        ? realmDefaultFolders
        : resolveMergedRealmFolders(realms, realmDefaultFolders);
  const activeThreadOverrides =
    activeRealm !== null
      ? (activeRealm.threadOverrides ?? {})
      : isUnassignedRealm
        ? realmDefaultThreadOverrides
        : resolveMergedThreadOverrides(realms, realmDefaultThreadOverrides);

  /** A target is checked when every thread is there. */
  const getThreadFolderMoveTargets = (threadKeys: ReadonlyArray<string>) => {
    if (!virtualFoldersEnabled || activeFolders.length === 0) return null;
    const allAt = (target: string | null | undefined) =>
      threadKeys.every((threadKey) => activeThreadOverrides[threadKey] === target);
    return [
      { id: "default", label: gt`Project default`, checked: allAt(undefined) },
      { id: "root", label: gt`Root (no folder)`, checked: allAt(null) },
      ...activeFolders.map((folder) => ({
        id: folder.id,
        label: folder.name,
        checked: allAt(folder.id),
      })),
    ];
  };

  const moveThreadsToFolder = (threadKeys: ReadonlyArray<string>, targetId: string) => {
    const target = targetId === "default" ? "default" : targetId === "root" ? null : targetId;
    const ownerScope = resolveFolderOwnerScope(
      {
        activeRealmId: activeRealm?.id ?? null,
        realms,
        defaultThreadOverrides: realmDefaultThreadOverrides,
      },
      typeof target === "string" && target !== "default" ? target : null,
    );
    updateRealmData(patchThreadFolderOverride(ownerScope, threadKeys, target));
  };

  const getThreadRealmMoveTargets = (
    thread: Pick<EnvironmentThreadShell, "environmentId" | "id" | "projectId">,
  ) => {
    if (!realmsEnabled || realms.length === 0) return null;
    if (!canAssignThreadToRealm(thread, realms, projectGroups)) return null;
    const assignedRealmId = findAssignedThreadRealmId(realms, threadKeyOf(thread));
    return [
      { id: "none", label: gt`No realm`, checked: assignedRealmId === null },
      ...realms.map((realm) => ({
        id: realm.id,
        label: realm.name,
        checked: assignedRealmId === realm.id,
      })),
    ];
  };

  const moveThreadToRealm = (threadKey: string, targetId: string) => {
    updateRealmData(
      patchMoveThreadToRealm(realms, threadKey, targetId === "none" ? null : targetId),
    );
  };

  return {
    realmsEnabled,
    virtualFoldersEnabled,
    realms,
    activeRealm,
    isUnassignedRealm,
    activeFolders,
    activeRealmScopedProjectKeys,
    showAllRealms,
    activitySettledExpanded,
    getThreadRealmMoveTargets,
    moveThreadToRealm,
    getThreadFolderMoveTargets,
    moveThreadsToFolder,
  };
}

export function useSidebarRealmRouteSync(input: {
  readonly realmsEnabled: boolean;
  readonly realms: ReadonlyArray<RealmConfig>;
  readonly activeRealm: RealmConfig | null;
  readonly isUnassignedRealm: boolean;
  readonly activeRealmScopedProjectKeys: ReadonlySet<string> | null;
  readonly projectGroups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly routeRowThreadKey: string | null;
  readonly pendingRevealKey: string | null;
  readonly revealWidensScope: boolean;
  readonly allProjectsReady: boolean;
}) {
  const setActiveRealmId = useRealmUiStore((store) => store.setActiveRealmId);
  const recordRealmLastThread = useRealmUiStore((store) => store.recordRealmLastThread);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- switches active realm when route navigation reveals a thread outside the current realm
  useEffect(() => {
    if (
      (!input.revealWidensScope && input.pendingRevealKey === null) ||
      !input.realmsEnabled ||
      !input.allProjectsReady ||
      (input.activeRealm === null && !input.isUnassignedRealm) ||
      input.routeRowThreadKey === null
    ) {
      return;
    }
    const targetThread = input.threads.find(
      (candidate) => threadKeyOf(candidate) === input.routeRowThreadKey,
    );
    if (!targetThread) return;
    if (input.isUnassignedRealm) {
      if (isThreadUnassigned(targetThread, input.realms, input.projectGroups)) return;
    } else if (
      isThreadInRealm(
        targetThread,
        input.activeRealm,
        input.activeRealmScopedProjectKeys,
        input.realms,
      )
    ) {
      return;
    }
    const containing = findRealmContainingThread(input.realms, targetThread, input.projectGroups);
    setActiveRealmId(containing?.id ?? UNASSIGNED_REALM_ID);
  }, [
    input.activeRealm,
    input.activeRealmScopedProjectKeys,
    input.allProjectsReady,
    input.isUnassignedRealm,
    input.pendingRevealKey,
    input.projectGroups,
    input.realms,
    input.realmsEnabled,
    input.revealWidensScope,
    input.routeRowThreadKey,
    input.threads,
    setActiveRealmId,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers the last visited thread per realm so switching back restores context
  useEffect(() => {
    if (
      !input.realmsEnabled ||
      (input.activeRealm === null && !input.isUnassignedRealm) ||
      input.routeRowThreadKey === null
    ) {
      return;
    }
    const currentThread = input.threads.find(
      (candidate) => threadKeyOf(candidate) === input.routeRowThreadKey,
    );
    if (!currentThread) return;
    if (input.isUnassignedRealm) {
      if (isThreadUnassigned(currentThread, input.realms, input.projectGroups)) {
        recordRealmLastThread(UNASSIGNED_REALM_ID, input.routeRowThreadKey);
      }
      return;
    }
    if (
      input.activeRealm !== null &&
      isThreadInRealm(
        currentThread,
        input.activeRealm,
        input.activeRealmScopedProjectKeys,
        input.realms,
      )
    ) {
      recordRealmLastThread(input.activeRealm.id, input.routeRowThreadKey);
    }
  }, [
    input.activeRealm,
    input.activeRealmScopedProjectKeys,
    input.isUnassignedRealm,
    input.projectGroups,
    input.realms,
    input.realmsEnabled,
    input.routeRowThreadKey,
    input.threads,
    recordRealmLastThread,
  ]);
}

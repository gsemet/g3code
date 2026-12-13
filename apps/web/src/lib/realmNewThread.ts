import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";

import { updateRealmData, useRealmDataStore } from "../realmDataStore";
import { useRealmUiStore } from "../realmUiStore";
import {
  patchMoveThreadToRealm,
  patchThreadFolderOverride,
  resolveActiveRealm,
  resolveFolderOwnerScope,
} from "./realms";

/**
 * A realm lists projects, so a thread with no project belongs to none until we say so. One
 * started while a realm is open joins that realm.
 */
export function assignNewProjectlessThreadToActiveRealm(
  environmentId: EnvironmentId,
  threadId: ThreadId,
): void {
  const { realmsEnabled, realms } = useRealmDataStore.getState();
  if (!realmsEnabled) return;
  const activeRealm = resolveActiveRealm(realms, useRealmUiStore.getState().activeRealmId);
  if (activeRealm === null) return;
  updateRealmData(
    patchMoveThreadToRealm(
      realms,
      scopedThreadKey(scopeThreadRef(environmentId, threadId)),
      activeRealm.id,
    ),
  );
}

/**
 * Places a new thread in the folder it was started from (`null` for the root). `"default"` also
 * matters: an empty draft is reused, and may keep the folder of an earlier start.
 */
export function placeNewThreadInFolder(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  target: "default" | string | null,
): void {
  const { virtualFoldersEnabled, realms, realmsEnabled, realmDefaultThreadOverrides } =
    useRealmDataStore.getState();
  if (!virtualFoldersEnabled) return;
  const activeRealm = realmsEnabled
    ? resolveActiveRealm(realms, useRealmUiStore.getState().activeRealmId)
    : null;
  const scope = resolveFolderOwnerScope(
    {
      activeRealmId: activeRealm?.id ?? null,
      realms,
      defaultThreadOverrides: realmDefaultThreadOverrides,
    },
    target === "default" ? null : target,
  );
  updateRealmData(
    patchThreadFolderOverride(
      scope,
      [scopedThreadKey(scopeThreadRef(environmentId, threadId))],
      target,
    ),
  );
}

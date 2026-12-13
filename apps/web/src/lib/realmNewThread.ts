import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { updateRealmData, useRealmDataStore } from "../realmDataStore";
import { useRealmUiStore } from "../realmUiStore";
import { patchMoveThreadToRealm, resolveActiveRealm } from "./realms";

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

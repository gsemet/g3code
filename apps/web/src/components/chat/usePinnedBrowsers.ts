import type { PreviewSessionSnapshot } from "@t3tools/contracts/preview";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useRef } from "react";

import { useThreadPreviewState } from "../../previewStateStore";
import {
  patchPinnedBrowser,
  pinBrowserTab,
  unpinBrowserTab,
  usePinnedBrowserStore,
} from "../../pinnedBrowserStore";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { openPreviewSession } from "../preview/openPreviewSession";

type OpenPreview = Parameters<typeof openPreviewSession>[0]["openPreview"];

/**
 * Keeps this thread's pinned browser tabs: remembers their address, and opens again those the
 * app lost (after a restart) with the same profile, so logins stay, at the same tab position.
 */
export function usePinnedBrowsers(input: {
  threadRef: ScopedThreadRef | null;
  openPreview: OpenPreview;
  canOperatePreview: boolean;
}) {
  const { threadRef, openPreview, canOperatePreview } = input;
  const threadKey = threadRef ? scopedThreadKey(threadRef) : null;
  const pins = usePinnedBrowserStore((state) =>
    threadKey ? state.byThreadKey[threadKey] : undefined,
  );
  const restoring = useRef(new Set<string>());

  const { sessions, listLoaded, suppressedTabIds, closingTabIds } = useThreadPreviewState(
    // Without a pin the chat must not render on every preview change.
    pins ? threadRef : null,
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the pinned-tab store in step with the live preview sessions
  useEffect(() => {
    if (!threadKey || !pins) return;
    for (const pin of pins) {
      const session = sessions[pin.tabId];
      if (session) {
        const surfaces = selectThreadRightPanelState(
          useRightPanelStore.getState().byThreadKey,
          threadRef!,
        ).surfaces;
        const index = surfaces.findIndex(
          (surface) => surface.kind === "preview" && surface.resourceId === pin.tabId,
        );
        patchPinnedBrowser(threadKey, pin.tabId, {
          ...(session.navStatus._tag === "Idle" ? {} : { url: session.navStatus.url }),
          ...(index >= 0 ? { index } : {}),
        });
      } else if (suppressedTabIds.has(pin.tabId) || closingTabIds.has(pin.tabId)) {
        unpinBrowserTab(threadKey, pin.tabId);
      }
    }
  }, [threadKey, pins, sessions, suppressedTabIds, closingTabIds, threadRef]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reopens pinned tabs in the desktop browser host when the app lost them
  useEffect(() => {
    if (!threadRef || !threadKey || !pins || !listLoaded || !canOperatePreview) return;
    for (const pin of pins) {
      if (sessions[pin.tabId] || suppressedTabIds.has(pin.tabId)) continue;
      const restoreKey = `${threadKey}:${pin.tabId}`;
      if (restoring.current.has(restoreKey)) continue;
      restoring.current.add(restoreKey);
      void openPreviewSession({
        openPreview,
        threadRef,
        url: pin.url,
        ...(pin.profileId === undefined ? {} : { profileId: pin.profileId }),
        ...(pin.viewport === undefined ? {} : { viewport: pin.viewport }),
        ...(pin.zoomFactor === undefined ? {} : { zoomFactor: pin.zoomFactor }),
        ...(pin.colorScheme === undefined ? {} : { colorScheme: pin.colorScheme }),
      }).then((result) => {
        if (result._tag === "Failure") return;
        const tabId = result.value.tabId;
        patchPinnedBrowser(threadKey, pin.tabId, { tabId });
        const panels = useRightPanelStore.getState();
        panels.openBrowser(threadRef, tabId);
        panels.moveSurface(threadRef, `browser:${tabId}`, pin.index);
      });
    }
  }, [
    threadRef,
    threadKey,
    pins,
    sessions,
    listLoaded,
    suppressedTabIds,
    canOperatePreview,
    openPreview,
  ]);

  return (session: PreviewSessionSnapshot, pinned: boolean) => {
    if (!threadRef || !threadKey) return;
    if (pinned) {
      unpinBrowserTab(threadKey, session.tabId);
      return;
    }
    const { surfaces } = selectThreadRightPanelState(
      useRightPanelStore.getState().byThreadKey,
      threadRef,
    );
    const index = surfaces.findIndex(
      (surface) => surface.kind === "preview" && surface.resourceId === session.tabId,
    );
    pinBrowserTab(threadKey, session, Math.max(index, 0));
  };
}

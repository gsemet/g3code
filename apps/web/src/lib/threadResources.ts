/**
 * Everything attached to a conversation: files from its messages, pages the agent rendered, and
 * links kept on this device. Read from the thread this client already holds, never from the server.
 */
import type { ChatAttachment, ChatAttachmentId } from "@t3tools/contracts/chatAttachment";
import type { ThreadStructureVisibleTurnItem } from "@t3tools/client-runtime/state/shell";
import { htmlRenderFromToolItem } from "@t3tools/shared/toolOutput";
import * as DateTime from "effect/DateTime";

export const THREAD_LINKS_MAX_PER_THREAD = 50;
const MAX_LISTED_RESOURCES = 200;

export interface ThreadLink {
  readonly url: string;
  readonly name: string;
  readonly addedAt: string;
}

export type ThreadResource =
  | ({ readonly kind: "link" } & ThreadLink)
  | {
      readonly kind: "attachment";
      readonly attachment: ChatAttachment;
      readonly addedAt: string;
    }
  | {
      readonly kind: "page";
      readonly attachmentId: ChatAttachmentId;
      readonly title: string;
      readonly height: number;
      readonly heights?: ReadonlyArray<readonly [number, number]> | undefined;
      readonly addedAt: string;
    };

const LINK_URL = /^https?:\/\/[^\s/]\S*$/i;

export function isThreadLinkUrl(value: string): boolean {
  return value.length <= 2048 && LINK_URL.test(value);
}

export function defaultThreadLinkName(url: string): string {
  return url.replace(/^https?:\/\//i, "").slice(0, 120);
}

/** Newest first. A resent attachment is listed once, where it first appeared. */
export function deriveThreadResources(
  items: ReadonlyArray<ThreadStructureVisibleTurnItem>,
  links: ReadonlyArray<ThreadLink>,
): ReadonlyArray<ThreadResource> {
  const resources: Array<ThreadResource> = links.map((link) => ({ kind: "link", ...link }));
  const seen = new Set<string>();
  for (const { item } of items) {
    const stamp = item.startedAt ?? ("updatedAt" in item ? item.updatedAt : undefined);
    const addedAt = stamp === undefined ? "" : DateTime.formatIso(stamp);
    if (item.type === "user_message" || item.type === "assistant_message") {
      for (const attachment of item.attachments ?? []) {
        if (seen.has(attachment.id)) continue;
        seen.add(attachment.id);
        resources.push({ kind: "attachment", attachment, addedAt });
      }
    } else if (item.type === "dynamic_tool" && item.status === "completed") {
      const reference = htmlRenderFromToolItem(item);
      if (reference === undefined || seen.has(reference.attachmentId)) continue;
      seen.add(reference.attachmentId);
      resources.push({ kind: "page", ...reference, addedAt });
    }
  }
  return resources
    .toSorted((left, right) => right.addedAt.localeCompare(left.addedAt))
    .slice(0, MAX_LISTED_RESOURCES);
}

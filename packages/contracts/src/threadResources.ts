/**
 * Everything attached to a conversation: files from its messages, pages the agent
 * rendered, and links. Only links are stored; the rest is read from the thread.
 */
import * as Schema from "effect/Schema";

import { IsoDateTime, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ChatAttachment, ChatAttachmentId } from "./chatAttachment.ts";

export const THREAD_LINKS_MAX_PER_THREAD = 50;

export const ThreadLinkUrl = TrimmedNonEmptyString.check(
  Schema.isMaxLength(2048),
  Schema.isPattern(/^https?:\/\/[^\s/]\S*$/i),
);

export const ThreadLinkName = TrimmedNonEmptyString.check(Schema.isMaxLength(120));

export const ThreadLinkInput = Schema.Struct({
  type: Schema.Literal("link"),
  url: ThreadLinkUrl,
  name: Schema.optional(ThreadLinkName),
});
export type ThreadLinkInput = typeof ThreadLinkInput.Type;

export const ThreadResource = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("link"),
    url: ThreadLinkUrl,
    name: ThreadLinkName,
    addedAt: IsoDateTime,
  }),
  Schema.Struct({
    kind: Schema.Literal("attachment"),
    attachment: ChatAttachment,
    addedAt: IsoDateTime,
  }),
  Schema.Struct({
    kind: Schema.Literal("page"),
    attachmentId: ChatAttachmentId,
    title: Schema.String,
    height: Schema.Number,
    heights: Schema.optional(Schema.Array(Schema.Tuple([Schema.Number, Schema.Number]))),
    addedAt: IsoDateTime,
  }),
]);
export type ThreadResource = typeof ThreadResource.Type;

export const ThreadResourcesInput = Schema.Struct({ threadId: ThreadId });
export type ThreadResourcesInput = typeof ThreadResourcesInput.Type;

/** Newest first. */
export const ThreadResourcesSnapshot = Schema.Struct({
  resources: Schema.Array(ThreadResource),
});
export type ThreadResourcesSnapshot = typeof ThreadResourcesSnapshot.Type;

export const ThreadLinksUpdateInput = Schema.Struct({
  threadId: ThreadId,
  add: Schema.optional(Schema.Array(ThreadLinkInput).check(Schema.isMaxLength(8))),
  /** URLs to remove. */
  remove: Schema.optional(Schema.Array(ThreadLinkUrl).check(Schema.isMaxLength(8))),
});
export type ThreadLinksUpdateInput = typeof ThreadLinksUpdateInput.Type;

export class ThreadResourcesError extends Schema.TaggedError<ThreadResourcesError>()(
  "ThreadResourcesError",
  { message: Schema.String },
) {}

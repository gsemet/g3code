/**
 * Conversation resources. Links get their own table, created outside the numbered
 * migrations: this build shares its database with the official app.
 */
import {
  ChatAttachment,
  THREAD_LINKS_MAX_PER_THREAD,
  ThreadResourcesError,
  type OrchestrationV2DomainEvent,
  type ThreadId,
  type ThreadLinkInput,
  type ThreadLinksUpdateInput,
  type ThreadResource,
  type ThreadResourcesSnapshot,
} from "@t3tools/contracts";
import { htmlRenderFromToolItem } from "@t3tools/shared/toolOutput";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import * as Orchestrator from "./Orchestrator.ts";

/** Newest first; keeps a long conversation's list bounded on the wire. */
const MAX_LISTED_RESOURCES = 200;

const decodeAttachments = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Array(ChatAttachment)),
);
const decodeToolItem = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      toolName: Schema.optional(Schema.NullOr(Schema.String)),
      output: Schema.optional(Schema.Unknown),
    }),
  ),
);

export interface ThreadResourcesShape {
  readonly list: (
    threadId: ThreadId,
  ) => Effect.Effect<ThreadResourcesSnapshot, ThreadResourcesError>;
  /** Re-emits whenever the conversation's resources change. */
  readonly subscribe: (
    threadId: ThreadId,
  ) => Stream.Stream<ThreadResourcesSnapshot, ThreadResourcesError>;
  /** Adding a name or URL that is already linked replaces that link. */
  readonly updateLinks: (
    input: ThreadLinksUpdateInput,
  ) => Effect.Effect<void, ThreadResourcesError>;
}

const unavailable = new ThreadResourcesError({
  message: "Conversation resources are not available on this server.",
});

// A reference, so upstream's toolkits and test layers need no new requirement.
export const ThreadResources = Context.Reference<ThreadResourcesShape>(
  "t3/orchestration-v2/ThreadResources",
  {
    defaultValue: () => ({
      list: () => Effect.fail(unavailable),
      subscribe: () => Stream.fail(unavailable),
      updateLinks: () => Effect.fail(unavailable),
    }),
  },
);

function defaultLinkName(url: string): string {
  return url.replace(/^https?:\/\//i, "").slice(0, 120);
}

function affectsResources(event: OrchestrationV2DomainEvent, threadId: ThreadId): boolean {
  if (event.threadId !== threadId) return false;
  switch (event.type) {
    case "message.updated":
      return !event.payload.streaming && event.payload.attachments.length > 0;
    case "turn-item.updated":
      return (
        event.payload.type === "dynamic_tool" && htmlRenderFromToolItem(event.payload) !== undefined
      );
    case "run.updated":
      return event.payload.status === "rolled_back";
    default:
      return false;
  }
}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const linkChanges = yield* PubSub.unbounded<ThreadId>();

  yield* sql`
    CREATE TABLE IF NOT EXISTS g3code_thread_links (
      thread_id TEXT NOT NULL,
      url TEXT NOT NULL,
      name TEXT NOT NULL,
      added_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, url)
    )
  `.pipe(Effect.orDie);

  const readFailed = () =>
    new ThreadResourcesError({ message: "Unable to read the conversation's resources." });

  const read = Effect.fn("ThreadResources.list")(function* (threadId: ThreadId) {
    const links = yield* sql<{ url: string; name: string; added_at: string }>`
      SELECT url, name, added_at FROM g3code_thread_links WHERE thread_id = ${threadId}
    `;
    const messages = yield* sql<{ attachments: string; created_at: string }>`
      SELECT json_extract(message.payload_json, '$.attachments') AS attachments,
             message.created_at
      FROM orchestration_v2_projection_messages AS message
      LEFT JOIN orchestration_v2_projection_runs AS run ON run.run_id = message.run_id
      WHERE message.thread_id = ${threadId}
        AND json_array_length(message.payload_json, '$.attachments') > 0
        AND (run.status IS NULL OR run.status <> 'rolled_back')
      ORDER BY message.created_at
    `;
    const renders = yield* sql<{ payload_json: string; updated_at: string }>`
      SELECT item.payload_json, item.updated_at
      FROM orchestration_v2_projection_turn_items AS item
      LEFT JOIN orchestration_v2_projection_runs AS run ON run.run_id = item.run_id
      WHERE item.thread_id = ${threadId}
        AND item.type = 'dynamic_tool'
        AND instr(item.payload_json, 'htmlRender') > 0
        AND (run.status IS NULL OR run.status <> 'rolled_back')
    `;

    const resources: Array<ThreadResource> = links.map((link) => ({
      kind: "link",
      url: link.url,
      name: link.name,
      addedAt: link.added_at,
    }));
    // A resent attachment keeps its id; list it once, where it first appeared.
    const seen = new Set<string>();
    for (const message of messages) {
      for (const attachment of yield* decodeAttachments(message.attachments)) {
        if (seen.has(attachment.id)) continue;
        seen.add(attachment.id);
        // Window captures carry a large accessibility tree the list never reads.
        const { source: _source, ...listed } = attachment as ChatAttachment & { source?: unknown };
        resources.push({
          kind: "attachment",
          attachment: listed as ChatAttachment,
          addedAt: message.created_at,
        });
      }
    }
    for (const render of renders) {
      const reference = htmlRenderFromToolItem(
        (yield* decodeToolItem(render.payload_json)) as { toolName: string; output: unknown },
      );
      if (reference === undefined || seen.has(reference.attachmentId)) continue;
      seen.add(reference.attachmentId);
      resources.push({
        kind: "page",
        ...reference,
        addedAt: render.updated_at,
      });
    }
    return {
      resources: resources
        .toSorted((left, right) => right.addedAt.localeCompare(left.addedAt))
        .slice(0, MAX_LISTED_RESOURCES),
    } satisfies ThreadResourcesSnapshot;
  });
  const list = (threadId: ThreadId) => read(threadId).pipe(Effect.mapError(readFailed));

  const subscribe = (threadId: ThreadId) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const linkSubscription = yield* PubSub.subscribe(linkChanges);
        const changes = Stream.merge(
          Stream.fromSubscription(linkSubscription).pipe(Stream.filter((id) => id === threadId)),
          orchestrator.streamDomainEvents.pipe(
            Stream.filter((event) => affectsResources(event, threadId)),
            Stream.map(() => threadId),
            Stream.mapError(readFailed),
          ),
        );
        return Stream.merge(Stream.succeed(threadId), changes).pipe(
          // Also gives the event subscription time to start before the first read.
          Stream.debounce("100 millis"),
          Stream.mapEffect(() => list(threadId)),
          Stream.changesWith((left, right) => JSON.stringify(left) === JSON.stringify(right)),
        );
      }),
    );

  const addLinks = Effect.fn("ThreadResources.addLinks")(function* (
    threadId: ThreadId,
    links: ReadonlyArray<ThreadLinkInput>,
  ) {
    const addedAt = DateTime.formatIso(yield* DateTime.now);
    for (const link of links) {
      const name = link.name ?? defaultLinkName(link.url);
      yield* sql`
        DELETE FROM g3code_thread_links
        WHERE thread_id = ${threadId} AND (url = ${link.url} OR name = ${name})
      `;
      yield* sql`
        INSERT INTO g3code_thread_links (thread_id, url, name, added_at)
        VALUES (${threadId}, ${link.url}, ${name}, ${addedAt})
      `;
    }
  });

  const updateLinks = Effect.fn("ThreadResources.updateLinks")(function* (
    input: ThreadLinksUpdateInput,
  ) {
    const writeFailed = () =>
      new ThreadResourcesError({ message: "Unable to update the conversation's links." });
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const [thread] = yield* sql`
            SELECT 1 FROM orchestration_v2_projection_threads
            WHERE thread_id = ${input.threadId} AND deleted_at IS NULL
          `;
          if (thread === undefined) {
            return yield* new ThreadResourcesError({ message: "Thread not found." });
          }
          // Links can hold tokens; do not keep those of deleted threads.
          yield* sql`
            DELETE FROM g3code_thread_links WHERE thread_id IN (
              SELECT thread_id FROM orchestration_v2_projection_threads
              WHERE deleted_at IS NOT NULL
            )
          `;
          for (const url of input.remove ?? []) {
            yield* sql`
              DELETE FROM g3code_thread_links
              WHERE thread_id = ${input.threadId} AND url = ${url}
            `;
          }
          yield* addLinks(input.threadId, input.add ?? []);
          const [total] = yield* sql<{ count: number }>`
            SELECT COUNT(*) AS count FROM g3code_thread_links WHERE thread_id = ${input.threadId}
          `;
          if ((total?.count ?? 0) > THREAD_LINKS_MAX_PER_THREAD) {
            return yield* new ThreadResourcesError({
              message: `A conversation holds up to ${THREAD_LINKS_MAX_PER_THREAD} links. Remove one first.`,
            });
          }
        }),
      )
      .pipe(Effect.catchTags({ SqlError: () => Effect.fail(writeFailed()) }));
    yield* PubSub.publish(linkChanges, input.threadId);
  });

  return { list, subscribe, updateLinks } satisfies ThreadResourcesShape;
});

export const layer = Layer.effect(ThreadResources, make);

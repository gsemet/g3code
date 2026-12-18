import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import type {
  Studio,
  StudioFiles,
  StudioMode,
  StudioTheme,
} from "markdown-okf-schema-studio-embed";
import { useEffect, useRef, useState } from "react";

import { resolveAssetUrl } from "~/assets/assetUrls";
import { useOpenInSystemBrowser } from "~/browser/useOpenInSystemBrowser";
import { Checkbox } from "~/components/ui/checkbox";
import { Spinner } from "~/components/ui/spinner";
import { useStableCallback } from "~/hooks/useStableCallback";
import { newMessageId } from "~/lib/utils";
import { setMarkdownStudioNotifyAgent, useMarkdownStudioStore } from "~/markdownStudioStore";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { assetEnvironment } from "~/state/assets";
import { readThreadShell, useThreadShell } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { readPreparedConnection } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import {
  annotationKeys,
  annotationPrompt,
  takeNewAnnotations,
  type Annotation,
} from "./markdownStudioAnnotations";
import { readGitUserName } from "./markdownStudioAuthor";
import { changeFileSaveSession, useFileSaveSession } from "./fileSaveSessions";
import {
  getOptimisticProjectFileQueryData,
  getProjectFileQueryAtom,
  getUnsavedProjectFile,
  setProjectFileQueryData,
} from "./projectFilesQueryState";

export interface MarkdownStudioSurfaceProps {
  readonly environmentId: EnvironmentId;
  /** The thread the file was opened from: it gets a message for each new comment, if asked to. */
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly relativePath: string;
  readonly contents: string;
  readonly theme: StudioTheme;
  readonly mode: StudioMode;
  readonly onPendingChange: (relativePath: string, pending: boolean) => void;
  readonly onOpenFile: (relativePath: string) => void;
}

/**
 * The Markdown OKF-Schema Studio on one project file. The Studio reads the files a document links
 * to through the project RPCs and never writes: its changes go through the file's save session,
 * like a ticked box in the rendered view.
 */
const FILE_POLL_MS = 1000;
// The Studio 1.17 stats an image by reading it as text and drops it when that fails, so it never
// asks for `url`. An empty text makes it a file; the picture itself comes through `url`.
const BINARY_EXTENSION =
  /\.(png|jpe?g|gif|webp|avif|bmp|ico|tiff?|heic|pdf|mp4|m4v|webm|mov|mp3|wav|ogg|m4a|flac)$/i;

export default function MarkdownStudioSurface(props: MarkdownStudioSurfaceProps) {
  const { environmentId, threadRef, cwd, relativePath, contents, theme, mode, onPendingChange } =
    props;
  const gt = useGT();
  const saveTarget = { environmentId, cwd, relativePath };
  useFileSaveSession(saveTarget, onPendingChange);
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, {
    reportFailure: false,
    refresh: true,
  });
  const listEntries = useAtomQueryRunner(projectEnvironment.listEntries, {
    reportFailure: false,
    refresh: true,
  });
  const createAssetUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  const openInSystemBrowser = useOpenInSystemBrowser(environmentId);
  const notifyAgent = useMarkdownStudioStore((state) => state.notifyAgent);
  const threadShell = useThreadShell(threadRef);
  const startThreadTurn = useOrchestrationCommand(threadEnvironment.startTurn, {
    reportFailure: false,
  });
  const [notifyFailed, setNotifyFailed] = useState(false);
  // The comments the file already holds: a new one is what the reader adds, never what an agent
  // wrote back or what was there when the file opened.
  const knownAnnotationsRef = useRef(new Set<string>());
  const containerRef = useRef<HTMLDivElement>(null);
  const studioRef = useRef<Studio | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  // The Studio is created once per mount; this tracks latest props while its bundle loads.
  const latestRef = useRef({ contents, theme, mode });

  const readFileEntry = useStableCallback(async (path: string) => {
    if (BINARY_EXTENSION.test(path)) return "";
    const unsaved = getOptimisticProjectFileQueryData(environmentId, cwd, path);
    if (unsaved) return unsaved.contents;
    const result = await readFile({
      environmentId,
      input: { cwd, relativePath: path, allowMissing: true },
    });
    if (result._tag === "Failure") throw new Error(`Cannot read ${path}`);
    if (result.value.exists === false) return null;
    if (result.value.truncated) throw new Error(`${path} is too large to read`);
    return result.value.contents;
  });
  const readUserName = useStableCallback(async () => {
    const chosen = useMarkdownStudioStore.getState().userName;
    if (chosen) return chosen;
    return readGitUserName(async (path) => {
      const result = await readFile({
        environmentId,
        input: { cwd, relativePath: path, allowMissing: true },
      });
      return result._tag === "Failure" || result.value.exists === false
        ? null
        : result.value.contents;
    });
  });
  const listFolderEntries = useStableCallback(async (dir: string) => {
    const result = await listEntries({ environmentId, input: { cwd, directoryPath: dir } });
    if (result._tag === "Failure") throw new Error(`Cannot list ${dir || "the project"}`);
    return result.value.entries.map((entry) => ({
      name: entry.path.split("/").filter(Boolean).at(-1) ?? entry.path,
      type: entry.kind,
    }));
  });
  const resolveFileUrl = useStableCallback(async (path: string) => {
    const result = await createAssetUrl({
      environmentId,
      input: { resource: { _tag: "draft-workspace-file", cwd, path } },
    });
    const httpBaseUrl = readPreparedConnection(environmentId)?.httpBaseUrl;
    if (result._tag === "Failure" || !httpBaseUrl) return null;
    return resolveAssetUrl(httpBaseUrl, result.value.relativeUrl);
  });
  const sendAnnotation = useStableCallback(async (annotation: Annotation) => {
    const shell = readThreadShell(threadRef);
    if (shell === null) return;
    const result = await startThreadTurn({
      environmentId,
      input: {
        threadId: threadRef.threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          text: annotationPrompt(relativePath, annotation),
          attachments: [],
        },
        modelSelection: shell.modelSelection,
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: "queue",
        createdAt: new Date().toISOString(),
      },
    });
    setNotifyFailed(result._tag === "Failure");
  });
  const onChange = useStableCallback((text: string) => {
    const added = takeNewAnnotations(knownAnnotationsRef.current, text);
    setProjectFileQueryData(environmentId, cwd, relativePath, text, latestRef.current.contents);
    changeFileSaveSession(saveTarget, text);
    if (notifyAgent && threadShell !== null) {
      for (const annotation of added) void sendAnnotation(annotation);
    }
  });
  const onOpen = useStableCallback((target: { file: string } | { url: string }) => {
    if ("file" in target) props.onOpenFile(target.file);
    else void openInSystemBrowser(target.url).catch(console.error);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the Studio is an iframe and a worker outside React: created once per file and disposed on leave.
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    let disposed = false;
    let created: Studio | null = null;
    const files: StudioFiles = {
      read: readFileEntry,
      list: listFolderEntries,
      url: resolveFileUrl,
    };
    void Promise.all([loadMarkdownStudioEmbed(), readUserName()])
      .then(([{ createStudio }, userName]) =>
        createStudio(container, {
          ...(userName ? { userName } : {}),
          path: relativePath,
          text: latestRef.current.contents,
          theme: latestRef.current.theme,
          mode: latestRef.current.mode,
          files,
          onChange,
          onOpen,
        }),
      )
      .then(
        (studio) => {
          created = studio;
          if (disposed) {
            void disposeStudio(studio);
            return;
          }
          studioRef.current = studio;
          // Props may have moved on while the Studio loaded.
          studio.setText(latestRef.current.contents);
          studio.setTheme(latestRef.current.theme);
          void studio.setMode(latestRef.current.mode).catch(console.error);
          setStatus("ready");
        },
        (error: unknown) => {
          console.error(error);
          if (!disposed) setStatus("failed");
        },
      );
    return () => {
      disposed = true;
      studioRef.current = null;
      if (created !== null) void disposeStudio(created);
    };
  }, [
    relativePath,
    readUserName,
    readFileEntry,
    listFolderEntries,
    resolveFileUrl,
    onChange,
    onOpen,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes a text changed elsewhere (disk, another view) into the Studio's iframe; the same text is a no-op there.
  useEffect(() => {
    latestRef.current.contents = contents;
    for (const key of annotationKeys(contents)) knownAnnotationsRef.current.add(key);
    studioRef.current?.setText(contents);
  }, [contents]);
  // A file only refetches after a workspace mutation of this thread; the Studio shows a document
  // others edit (an agent in another turn, an editor), so it re-reads while it is on screen.
  // Unsaved edits stay: the read never replaces them.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the file on disk, an external system, so a change made elsewhere reaches the Studio within a second or two.
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (getUnsavedProjectFile(environmentId, cwd, relativePath) !== null) return;
      appAtomRegistry.refresh(getProjectFileQueryAtom(environmentId, cwd, relativePath));
    }, FILE_POLL_MS);
    return () => window.clearInterval(interval);
  }, [environmentId, cwd, relativePath]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the app theme inside the Studio's iframe.
  useEffect(() => {
    latestRef.current.theme = theme;
    studioRef.current?.setTheme(theme);
  }, [theme]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- write access can change while the file is open.
  useEffect(() => {
    latestRef.current.mode = mode;
    void studioRef.current?.setMode(mode).catch(console.error);
  }, [mode]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {mode === "readonly" ? null : (
        <label className="flex shrink-0 cursor-pointer items-center gap-2 border-b px-3 py-1.5 text-muted-foreground text-xs has-disabled:cursor-not-allowed has-disabled:opacity-64">
          <Checkbox
            checked={notifyAgent && threadShell !== null}
            disabled={threadShell === null}
            onCheckedChange={(checked) => {
              setNotifyFailed(false);
              setMarkdownStudioNotifyAgent(checked === true);
            }}
          />
          <span>{gt`Notify agent on annotation`}</span>
          {threadShell === null ? <span>{gt`Available once the thread has started.`}</span> : null}
          {notifyFailed ? (
            <span className="text-destructive">{gt`The agent could not be notified.`}</span>
          ) : null}
        </label>
      )}
      <div ref={containerRef} className="flex min-h-0 flex-1 flex-col [&>iframe]:flex-1" />
      {status === "loading" ? (
        <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
          <Spinner size="lg" />
        </div>
      ) : null}
      {status === "failed" ? (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-muted-foreground text-sm">
          {gt`The Studio could not open this file. Use the source or the rendered view.`}
        </div>
      ) : null}
    </div>
  );
}

function loadMarkdownStudioEmbed() {
  return import("markdown-okf-schema-studio-embed");
}

/** A dispose that times out keeps the instance usable; one retry, then give up. */
async function disposeStudio(studio: Studio): Promise<void> {
  try {
    await studio.dispose();
  } catch {
    await studio.dispose().catch(console.error);
  }
}

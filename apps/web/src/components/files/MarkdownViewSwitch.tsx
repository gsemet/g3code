import {
  Code2Icon,
  EyeIcon,
  MessageSquareTextIcon,
  PenLineIcon,
  SquarePenIcon,
} from "lucide-react";
import { useGT } from "gt-react";

import type { StudioEditMode } from "~/markdownStudioStore";

import { FileSurfaceAction } from "./fileSurfaceChrome";

export type MarkdownView = "source" | "rendered" | "studio";

/** The three views of a Markdown file, each one click away from the others. */
export function MarkdownViewSwitch(props: {
  readonly view: MarkdownView;
  readonly onSelect: (view: MarkdownView) => void;
  /** Shown beside the Studio view while it is open and the file can be written. */
  readonly studioMode?: StudioEditMode | undefined;
  readonly onStudioModeChange?: ((mode: StudioEditMode) => void) | undefined;
}) {
  const gt = useGT();
  return (
    <>
      <FileSurfaceAction
        label={gt`Show markdown source`}
        pressed={props.view === "source"}
        onPress={() => props.onSelect("source")}
      >
        <Code2Icon className="size-3.5" />
      </FileSurfaceAction>
      <FileSurfaceAction
        label={gt`Show rendered markdown`}
        pressed={props.view === "rendered"}
        onPress={() => props.onSelect("rendered")}
      >
        <EyeIcon className="size-3.5" />
      </FileSurfaceAction>
      <FileSurfaceAction
        label={gt`Open in the Studio`}
        pressed={props.view === "studio"}
        onPress={() => props.onSelect("studio")}
      >
        <PenLineIcon className="size-3.5" />
      </FileSurfaceAction>
      {props.view === "studio" && props.studioMode && props.onStudioModeChange ? (
        <>
          <FileSurfaceAction
            label={gt`Edit in the Studio`}
            pressed={props.studioMode === "readwrite"}
            onPress={() => props.onStudioModeChange?.("readwrite")}
          >
            <SquarePenIcon className="size-3.5" />
          </FileSurfaceAction>
          <FileSurfaceAction
            label={gt`Comment only in the Studio`}
            pressed={props.studioMode === "limited"}
            onPress={() => props.onStudioModeChange?.("limited")}
          >
            <MessageSquareTextIcon className="size-3.5" />
          </FileSurfaceAction>
        </>
      ) : null}
    </>
  );
}

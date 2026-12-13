/** Everything attached to the conversation, in a bubble over its top corner. */
import type { AssetResource } from "@t3tools/contracts/assets";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { HtmlRenderReference } from "@t3tools/shared/htmlRender";
import { htmlRenderFileName } from "@t3tools/shared/htmlRender";
import { useGT } from "gt-react";
import { ChartColumnIcon, FileIcon, ImageIcon, LinkIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useState, type FormEvent, type MouseEvent, type ReactNode } from "react";

import { useAssetUrlRefresh } from "../../assets/assetUrls";
import { useOpenLink } from "../../browser/useOpenLink";
import {
  deriveThreadResources,
  isThreadLinkUrl,
  type ThreadResource,
} from "../../lib/threadResources";
import { useQuietThreadVisibleTurnItems } from "../../state/entities";
import {
  addThreadLink,
  removeThreadLink,
  selectThreadLinks,
  useThreadLinksStore,
} from "../../threadLinksStore";
import { isVideoAttachment, type ChatFileAttachment } from "../../types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { toastManager } from "../ui/toast";
import { buildAttachmentVideoPreview, type ExpandedImagePreview } from "./ExpandedImagePreview";
import { HtmlRenderDialog } from "./HtmlRenderDialog";

interface OpenPage {
  readonly src: string;
  readonly htmlRender: HtmlRenderReference;
}

function ResourceRow(props: {
  readonly icon: ReactNode;
  readonly name: string;
  readonly detail?: string | undefined;
  readonly onOpen?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent disabled:opacity-60 disabled:hover:bg-transparent"
        disabled={props.onOpen === undefined}
        onClick={props.onOpen}
      >
        <span className="shrink-0 text-muted-foreground [&_svg]:size-3.5">{props.icon}</span>
        <span className="min-w-0 flex-1 truncate">{props.name}</span>
        {props.detail ? (
          <span className="max-w-32 shrink-0 truncate text-2xs text-muted-foreground">
            {props.detail}
          </span>
        ) : null}
      </button>
      {props.children}
    </li>
  );
}

/** A row whose file needs a signed URL, minted when it is opened. */
function AssetRow(props: {
  readonly environmentId: EnvironmentId;
  readonly resource: AssetResource;
  readonly icon: ReactNode;
  readonly name: string;
  readonly onResolved: (src: string | null) => void;
}) {
  const refresh = useAssetUrlRefresh(props.environmentId, props.resource);
  return (
    <ResourceRow
      icon={props.icon}
      name={props.name}
      onOpen={() => void refresh().then(props.onResolved)}
    />
  );
}

export function ThreadResourcesBubble(props: {
  readonly threadRef: ScopedThreadRef;
  readonly canEdit: boolean;
  readonly onImageExpand: (preview: ExpandedImagePreview) => void;
  readonly onFileOpen: (attachment: ChatFileAttachment) => void;
}) {
  const gt = useGT();
  const { environmentId } = props.threadRef;
  const threadKey = scopedThreadKey(props.threadRef);
  const items = useQuietThreadVisibleTurnItems(props.threadRef);
  const links = useThreadLinksStore(selectThreadLinks(threadKey));
  const openLink = useOpenLink(props.threadRef);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [page, setPage] = useState<OpenPage | null>(null);
  const resources = deriveThreadResources(items, links);

  const unavailable = () => gt`This resource is unavailable.`;
  const showFailure = (title: string) => toastManager.add({ type: "error", title });

  const addLink = (event: FormEvent) => {
    event.preventDefault();
    const typed = url.trim();
    const next = typed.includes("://") ? typed : `http://${typed}`;
    if (typed === "" || !isThreadLinkUrl(next)) {
      showFailure(gt`Enter a web address.`);
      return;
    }
    addThreadLink(threadKey, next);
    setUrl("");
  };

  const renderRow = (resource: ThreadResource) => {
    switch (resource.kind) {
      case "link":
        return (
          <ResourceRow
            key={resource.url}
            icon={<LinkIcon />}
            name={resource.name}
            // The real host, whatever the link is named.
            detail={URL.canParse(resource.url) ? new URL(resource.url).host : resource.url}
            onOpen={(event) => {
              setOpen(false);
              void openLink(resource.url, { event }).catch(() => showFailure(unavailable()));
            }}
          >
            {props.canEdit ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={gt`Remove link`}
                onClick={() => removeThreadLink(threadKey, resource.url)}
              >
                <XIcon />
              </Button>
            ) : null}
          </ResourceRow>
        );
      case "page": {
        const { attachmentId, title, height, heights } = resource;
        return (
          <AssetRow
            key={attachmentId}
            environmentId={environmentId}
            icon={<ChartColumnIcon />}
            name={title}
            resource={{
              _tag: "attachment",
              attachmentId,
              fileName: htmlRenderFileName(title),
              mimeType: "text/html",
              disposition: "inline",
            }}
            onResolved={(src) => {
              setOpen(false);
              if (src === null) return showFailure(unavailable());
              setPage({
                src,
                htmlRender: { attachmentId, title, height, ...(heights ? { heights } : {}) },
              });
            }}
          />
        );
      }
      case "attachment": {
        const { attachment } = resource;
        if (attachment.type === "image") {
          const assetResource: AssetResource = {
            _tag: "attachment",
            attachmentId: attachment.id,
            fileName: attachment.name,
            mimeType: attachment.mimeType,
          };
          return (
            <AssetRow
              key={attachment.id}
              environmentId={environmentId}
              icon={<ImageIcon />}
              name={attachment.name}
              resource={assetResource}
              onResolved={(src) => {
                setOpen(false);
                if (src === null) return showFailure(unavailable());
                props.onImageExpand({
                  images: [
                    {
                      src,
                      name: attachment.name,
                      mimeType: attachment.mimeType,
                      actionsSource: {
                        kind: "image",
                        name: attachment.name,
                        src,
                        asset: { environmentId, resource: assetResource },
                      },
                    },
                  ],
                  index: 0,
                });
              }}
            />
          );
        }
        // Attachment types this client does not know stay listed but inert.
        const file = attachment.type === "file" ? (attachment as ChatFileAttachment) : null;
        return (
          <ResourceRow
            key={attachment.id}
            icon={<FileIcon />}
            name={attachment.name}
            onOpen={
              file === null
                ? undefined
                : () => {
                    setOpen(false);
                    const video = isVideoAttachment(file)
                      ? buildAttachmentVideoPreview(environmentId, file)
                      : null;
                    if (video) props.onImageExpand(video);
                    else props.onFileOpen(file);
                  }
            }
          />
        );
      }
    }
  };

  return (
    <div className="absolute -top-9 right-3 z-20">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button variant="outline" size="compact" aria-label={gt`Conversation resources`}>
              <PaperclipIcon />
              {resources.length > 0 ? resources.length : null}
            </Button>
          }
        />
        <PopoverPopup side="top" align="end" className="w-80">
          <div className="flex flex-col gap-2">
            {resources.length > 0 ? (
              <ul className="-mx-2 max-h-80 overflow-y-auto">{resources.map(renderRow)}</ul>
            ) : (
              <p className="text-muted-foreground text-xs">
                {gt`Nothing is attached to this conversation yet.`}
              </p>
            )}
            {props.canEdit ? (
              <form className="flex gap-1" onSubmit={addLink}>
                <Input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://"
                  aria-label={gt`Link to attach`}
                />
                <Button type="submit" variant="outline" disabled={url.trim() === ""}>
                  {gt`Attach`}
                </Button>
              </form>
            ) : null}
          </div>
        </PopoverPopup>
      </Popover>
      {page ? (
        <HtmlRenderDialog
          src={page.src}
          htmlRender={page.htmlRender}
          threadRef={props.threadRef}
          onClose={() => setPage(null)}
        />
      ) : null}
    </div>
  );
}

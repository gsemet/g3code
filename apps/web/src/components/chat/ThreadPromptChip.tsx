import type { ComposerContextRecord } from "@t3tools/contracts/composerContext";
import { useGT } from "gt-react";
import { ScrollTextIcon } from "lucide-react";

import { ContextChipPopover } from "../contextChipParts";

/** The instructions sent with a thread's first message, readable from their chip. */
export function ThreadPromptChip({ record }: { record: ComposerContextRecord | undefined }) {
  const gt = useGT();
  const payload = record && "payload" in record ? record.payload : null;
  const instructions =
    typeof payload === "object" && payload !== null && "instructions" in payload
      ? String(payload.instructions)
      : "";
  const label = gt`Project instructions`;
  return (
    <ContextChipPopover
      kind="skill"
      icon={<ScrollTextIcon />}
      label={label}
      accessibleLabel={label}
    >
      <p dir="auto" className="max-h-64 overflow-y-auto whitespace-pre-wrap text-xs">
        {instructions}
      </p>
    </ContextChipPopover>
  );
}

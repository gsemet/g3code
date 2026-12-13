import { T, msg, useMessages } from "gt-react";
import { PaletteIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import {
  THREAD_GROUP_COLORS,
  type ThreadGroupColor,
  setThreadGroupColor,
  useThreadGroupColorStore,
} from "../../threadGroupColorStore";
import { MenuRadioGroup, MenuRadioItem, MenuSub, MenuSubPopup, MenuSubTrigger } from "../ui/menu";

// Each color only names its hue. The surfaces mix it into the theme at several depths
// (`bg-(--group-tint)/10` and up), so it stays light under any theme.
const TINT_CLASS_NAMES: Record<ThreadGroupColor, string> = {
  rose: "[--group-tint:var(--color-rose-400)] dark:[--group-tint:var(--color-rose-300)]",
  orange: "[--group-tint:var(--color-orange-400)] dark:[--group-tint:var(--color-orange-300)]",
  amber: "[--group-tint:var(--color-amber-400)] dark:[--group-tint:var(--color-amber-300)]",
  lime: "[--group-tint:var(--color-lime-400)] dark:[--group-tint:var(--color-lime-300)]",
  emerald: "[--group-tint:var(--color-emerald-400)] dark:[--group-tint:var(--color-emerald-300)]",
  sky: "[--group-tint:var(--color-sky-400)] dark:[--group-tint:var(--color-sky-300)]",
  violet: "[--group-tint:var(--color-violet-400)] dark:[--group-tint:var(--color-violet-300)]",
  fuchsia: "[--group-tint:var(--color-fuchsia-400)] dark:[--group-tint:var(--color-fuchsia-300)]",
};

const LABELS = {
  rose: msg({ context: "pastel color name" })`Rose`,
  orange: msg({ context: "pastel color name" })`Peach`,
  amber: msg({ context: "pastel color name" })`Lemon`,
  lime: msg({ context: "pastel color name" })`Lime`,
  emerald: msg({ context: "pastel color name" })`Mint`,
  sky: msg({ context: "pastel color name" })`Sky`,
  violet: msg({ context: "pastel color name" })`Lavender`,
  fuchsia: msg({ context: "pastel color name" })`Orchid`,
} satisfies Record<ThreadGroupColor, unknown>;

/** The class that sets `--group-tint`, or undefined for a group drawn in the theme's colors. */
export function useThreadGroupTint(groupId: string | undefined): string | undefined {
  return useThreadGroupColorStore((state) => {
    const color = groupId && state.enabled ? state.colors[groupId] : undefined;
    return color ? TINT_CLASS_NAMES[color] : undefined;
  });
}

/** The group menu's color choice. */
export function ThreadGroupColorMenu({ groupId }: { groupId: string }) {
  const m = useMessages();
  const enabled = useThreadGroupColorStore((state) => state.enabled);
  const color = useThreadGroupColorStore((state) => state.colors[groupId]);
  if (!enabled) return null;
  return (
    <MenuSub>
      <MenuSubTrigger>
        <PaletteIcon />
        <T>Group color</T>
      </MenuSubTrigger>
      <MenuSubPopup>
        <MenuRadioGroup
          value={color ?? "none"}
          onValueChange={(value) => setThreadGroupColor(groupId, value)}
        >
          <MenuRadioItem value="none">
            <T>No color</T>
          </MenuRadioItem>
          {THREAD_GROUP_COLORS.map((option) => (
            <MenuRadioItem key={option} value={option}>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn("size-3 rounded-full bg-(--group-tint)", TINT_CLASS_NAMES[option])}
                />
                {m(LABELS[option])}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubPopup>
    </MenuSub>
  );
}

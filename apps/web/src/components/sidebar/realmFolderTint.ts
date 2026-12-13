import type { ProjectIconColor } from "@t3tools/contracts/project";

// Each folder color only names its hue. The surfaces mix it into the theme at several depths
// (`bg-(--folder-tint)/10` and up), so it stays light under any theme.
const FOLDER_TINT_VARIABLES: Record<ProjectIconColor, string> = {
  gray: "[--folder-tint:var(--color-gray-400)] dark:[--folder-tint:var(--color-gray-300)]",
  red: "[--folder-tint:var(--color-red-400)] dark:[--folder-tint:var(--color-red-300)]",
  orange: "[--folder-tint:var(--color-orange-400)] dark:[--folder-tint:var(--color-orange-300)]",
  amber: "[--folder-tint:var(--color-amber-400)] dark:[--folder-tint:var(--color-amber-300)]",
  yellow: "[--folder-tint:var(--color-yellow-400)] dark:[--folder-tint:var(--color-yellow-300)]",
  lime: "[--folder-tint:var(--color-lime-400)] dark:[--folder-tint:var(--color-lime-300)]",
  green: "[--folder-tint:var(--color-green-400)] dark:[--folder-tint:var(--color-green-300)]",
  emerald: "[--folder-tint:var(--color-emerald-400)] dark:[--folder-tint:var(--color-emerald-300)]",
  teal: "[--folder-tint:var(--color-teal-400)] dark:[--folder-tint:var(--color-teal-300)]",
  cyan: "[--folder-tint:var(--color-cyan-400)] dark:[--folder-tint:var(--color-cyan-300)]",
  sky: "[--folder-tint:var(--color-sky-400)] dark:[--folder-tint:var(--color-sky-300)]",
  blue: "[--folder-tint:var(--color-blue-400)] dark:[--folder-tint:var(--color-blue-300)]",
  indigo: "[--folder-tint:var(--color-indigo-400)] dark:[--folder-tint:var(--color-indigo-300)]",
  violet: "[--folder-tint:var(--color-violet-400)] dark:[--folder-tint:var(--color-violet-300)]",
  purple: "[--folder-tint:var(--color-purple-400)] dark:[--folder-tint:var(--color-purple-300)]",
  fuchsia: "[--folder-tint:var(--color-fuchsia-400)] dark:[--folder-tint:var(--color-fuchsia-300)]",
  pink: "[--folder-tint:var(--color-pink-400)] dark:[--folder-tint:var(--color-pink-300)]",
  rose: "[--folder-tint:var(--color-rose-400)] dark:[--folder-tint:var(--color-rose-300)]",
};

// `realm-tinted` lets the rows inside tell they sit on a tint (`in-[.realm-tinted]:`).
export const REALM_FOLDER_TINT_CLASS_NAMES = Object.fromEntries(
  Object.entries(FOLDER_TINT_VARIABLES).map(([color, className]) => [
    color,
    `realm-tinted ${className}`,
  ]),
) as Record<ProjectIconColor, string>;

import { updateRealmData, useRealmDataStore } from "../realmDataStore";
import { useClientSettings } from "./useSettings";

// An installed T3 Code that predates the setting drops it on save, so G3code keeps its own copy.
export function useGroupTintEnabled(): boolean {
  const fromSettings = useClientSettings((settings) => settings.sidebarThreadGroupTint);
  const fromG3code = useRealmDataStore((data) => data.groupTint);
  return fromSettings || fromG3code;
}

export function setGroupTintCopy(enabled: boolean): void {
  updateRealmData({ groupTint: enabled });
}

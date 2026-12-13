import { useGT } from "gt-react";
import { lazy, Suspense } from "react";
import { create } from "zustand";

import { useProjectGroupUpdate } from "../hooks/useProjectGroupUpdate";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";

const ProjectIconPickerDialog = lazy(() =>
  import("./settings/ProjectIconPickerDialog").then((module) => ({
    default: module.ProjectIconPickerDialog,
  })),
);

const useProjectIconDialogStore = create<{ group: SidebarProjectSnapshot | null }>(() => ({
  group: null,
}));

export function openProjectIconDialog(group: SidebarProjectSnapshot): void {
  useProjectIconDialogStore.setState({ group });
}

export function ProjectIconMenuDialogHost() {
  const gt = useGT();
  const group = useProjectIconDialogStore((state) => state.group);
  const { updateProjectGroup, canOrganizeProjectGroup } = useProjectGroupUpdate();
  if (group === null || !canOrganizeProjectGroup(group.memberProjects)) return null;
  return (
    <Suspense>
      <ProjectIconPickerDialog
        open
        current={group.projectIcon ?? null}
        projectName={group.displayName}
        onOpenChange={(open) => {
          if (!open) useProjectIconDialogStore.setState({ group: null });
        }}
        onSelect={(icon) =>
          void updateProjectGroup(
            group.memberProjects,
            { faviconPath: null, projectIcon: icon },
            gt`Failed to update project icon`,
          )
        }
      />
    </Suspense>
  );
}

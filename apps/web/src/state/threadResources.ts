import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";

import { connectionAtomRuntime } from "../connection/runtime";

export const threadResourcesState = createEnvironmentRpcSubscriptionAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:thread-resources:list",
    tag: WS_METHODS.threadResourcesSubscribe,
  },
);

export const threadLinksUpdate = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:thread-resources:update-links",
  tag: WS_METHODS.threadResourcesUpdateLinks,
});

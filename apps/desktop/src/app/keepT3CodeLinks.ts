import * as Electron from "electron";

// The T3 Code app installed beside G3code owns `t3code://`. Clerk's bridge claims it for the
// session at every start, so this app registers no link scheme at runtime.
Electron.app.setAsDefaultProtocolClient = () => false;

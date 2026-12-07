import * as Schema from "effect/Schema";
import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ProjectIconColor } from "./project.ts";

export const MAX_REALMS = 32;
export const MAX_REALM_FOLDERS = 64;

export const RealmFolderIconName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
);
export type RealmFolderIconName = typeof RealmFolderIconName.Type;

export const RealmFolderConfig = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  parentFolderId: Schema.optionalKey(Schema.NullOr(TrimmedNonEmptyString)),
  projectKeys: Schema.Array(TrimmedNonEmptyString),
  icon: Schema.optionalKey(Schema.NullOr(RealmFolderIconName)),
  color: Schema.optionalKey(Schema.NullOr(ProjectIconColor)),
});
export type RealmFolderConfig = typeof RealmFolderConfig.Type;

export const RealmFolderConfigs = Schema.Array(RealmFolderConfig).check(
  Schema.isMaxLength(MAX_REALM_FOLDERS),
);
export type RealmFolderConfigs = typeof RealmFolderConfigs.Type;

export const RealmThreadOverrides = Schema.Record(
  TrimmedNonEmptyString,
  Schema.NullOr(TrimmedNonEmptyString),
);
export type RealmThreadOverrides = typeof RealmThreadOverrides.Type;

export const RealmProjectOrder = Schema.Array(TrimmedNonEmptyString);
export type RealmProjectOrder = typeof RealmProjectOrder.Type;

export const RealmThreadOrder = Schema.Array(TrimmedNonEmptyString);
export type RealmThreadOrder = typeof RealmThreadOrder.Type;

export const RealmConfig = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
  projectKeys: Schema.Array(TrimmedNonEmptyString),
  folders: Schema.optionalKey(RealmFolderConfigs),
  threadOverrides: Schema.optionalKey(RealmThreadOverrides),
  threadOrder: Schema.optionalKey(RealmThreadOrder),
});
export type RealmConfig = typeof RealmConfig.Type;

export const RealmConfigs = Schema.Array(RealmConfig).check(Schema.isMaxLength(MAX_REALMS));
export type RealmConfigs = typeof RealmConfigs.Type;

export const DEFAULT_REALMS: ReadonlyArray<RealmConfig> = [];
export const DEFAULT_REALM_FOLDERS: ReadonlyArray<RealmFolderConfig> = [];
export const DEFAULT_REALM_THREAD_OVERRIDES: Readonly<Record<string, string | null>> = {};
export const DEFAULT_REALM_PROJECT_ORDER: ReadonlyArray<string> = [];
export const DEFAULT_REALM_THREAD_ORDER: ReadonlyArray<string> = [];

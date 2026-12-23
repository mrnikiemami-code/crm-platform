// Steps name relation fields by universal identifier so renaming a field never
// changes which records a role reaches
export type RecordAccessPathStep = {
  fieldUniversalIdentifier: string;
};

export type RecordAccessMemberRule = {
  kind: 'member';
  // must end on the workspaceMember object; empty when the object is
  // workspaceMember itself
  path: RecordAccessPathStep[];
};

export type RecordAccessCreatorRule = {
  kind: 'creator';
};

export type RecordAccessInheritRule = {
  kind: 'inherit';
  path: RecordAccessPathStep[];
  // seeing the parent is enough to write the child unless this is set
  requireParentWritable?: boolean;
};

export type RecordAccessRule =
  | RecordAccessMemberRule
  | RecordAccessCreatorRule
  | RecordAccessInheritRule;

export type RecordAccessRuleSet = {
  match: 'any' | 'all';
  rules: RecordAccessRule[];
};

export type RecordAccessScope = 'all' | RecordAccessRuleSet;

export type RecordAccessDerivedScope = 'same-as-read' | RecordAccessScope;

export type RecordAccessUpdateScope = {
  // which existing records may be edited
  before?: RecordAccessDerivedScope;
  // where an edited record may end up
  after?: 'same-as-before' | RecordAccessScope;
};

// Every operation is configured independently; a missing operation follows
// `read`, and a missing `update.after` follows `update.before`
export type RecordAccessPolicy = {
  version: 1;
  read: RecordAccessScope;
  create?: RecordAccessDerivedScope;
  update?: RecordAccessUpdateScope;
  delete?: RecordAccessDerivedScope;
  restore?: RecordAccessDerivedScope;
  destroy?: RecordAccessDerivedScope;
};

export type RecordAccessOperation =
  | 'read'
  | 'create'
  | 'update-before'
  | 'update-after'
  | 'delete'
  | 'restore'
  | 'destroy';

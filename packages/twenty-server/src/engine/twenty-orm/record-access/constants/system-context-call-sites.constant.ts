// reviewed call sites allowed to run in an explicit system context and so
// exceed the record access of the user who triggered them
export const SYSTEM_CONTEXT_CALL_SITES: readonly string[] = [];

/** Fixed setting values imposed by the library, with their user-visible reasons. */
export const FORCED_SETTINGS = new Map([
  // Carbon's g_newBloom (default true, Tr2PostProcessRenderer.cpp:23-24) works
  // but is not fully supported or set up in Carbon itself.
  [ "newBloom", { value: false, reason: "Not fully supported in Carbon" } ]
]);

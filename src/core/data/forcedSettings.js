/** Fixed setting values imposed by the library, with their user-visible reasons. */
export const FORCED_SETTINGS = new Map([
  // Carbon's g_newBloom defaults to true (Tr2PostProcessRenderer.cpp:23-24), but EVE's shaders support only the old
  // bloom, so it stays off. Settled; do not re-open.
  [ "newBloom", { value: false, reason: "EVE's shaders support only the old bloom" } ]
]);

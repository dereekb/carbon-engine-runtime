// The BC codec's callback module, by callback name, for BeCallbackMan. Carbon queues the encode on
// BeCallbackMan (trinity/trinity/Tr2DxtCompressor.cpp:1027-1030, :1063); the queueing is Trinity's
// (trinity/core/Tr2DxtCompressor.js), and the codec describes the worker module it runs.

/** The callback name the encode is queued under. */
export const BCN_COMPRESS_CALLBACK = "dds.compress";

/**
 * The codec's callback modules, by callback name, for the composition to
 * register on BeCallbackMan (`RegisterCallbackModule`). Resolved here, once,
 * so a worker and `Update` mode import the same URL.
 */
export const BCN_CALLBACK_MODULES = { [BCN_COMPRESS_CALLBACK]: new URL("../compressionWorker.js", import.meta.url).href };

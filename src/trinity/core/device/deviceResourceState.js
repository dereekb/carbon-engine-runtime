// A module beside the device, so Trinity's registry (CjsTrinity.js) and the
// Tr2DeviceResource base name a resource's state without importing each other:
// CjsTrinity.js imports nothing that reaches the device-resource classes.
// Carbon registers a resource in its constructor and unregisters it in its
// destructor (Tr2DeviceResource.cpp:10-18). These states let a JavaScript
// resource keep its registry entry while releasing its device objects.

/**
 * A scene-content device resource's state: `NONE` (no device objects) or `PREPARED`
 * (its device objects exist). Whether its owner tore it down is not here: the graph
 * holds that (`CjsGraph.isDestructed`), and a destructed resource never prepares again.
 *
 * @type {{ NONE: number, PREPARED: number }}
 */
export const Tr2DeviceResourceState = { NONE: 0, PREPARED: 1 };

/**
 * Blue ticks per second: Blue's frame time counts 100 ns ticks (CcpTime).
 *
 * @type {number}
 */
export const TICKS_PER_SECOND = 10000000;

/**
 * Seconds of Blue frame time a scene-content resource waits after a failed
 * prepare before its next use tries again, so a broken resource does not re-run
 * its prepare for every draw.
 *
 * @type {number}
 */
export const PREPARE_RETRY_SECONDS = 1;

import { Backend } from "../../global/blueexposure/meta.js";
import { CjsLibraryBackendWebgpu } from "../CjsLibraryBackendWebgpu.js";
import { CjsLibraryBackendWebgl } from "../CjsLibraryBackendWebgl.js";

/**
 * Resolves unpublished device/effect inputs through the selected graphics owner.
 * @adapted Browser API owners configure from evidence without acquiring a device.
 * @param {string} name Graphics backend name.
 * @param {object} evidence Detached probe evidence.
 * @param {object} configuration Library configuration.
 * @returns {object} Unpublished inputs and unsatisfied requirements.
 */
export function ResolveBackendConfiguration(name, evidence, configuration)
{
    return name === Backend.WEBGL2
        ? CjsLibraryBackendWebgl.resolveConfiguration(evidence, configuration)
        : CjsLibraryBackendWebgpu.resolveConfiguration(evidence, configuration);
}

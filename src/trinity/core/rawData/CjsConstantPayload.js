import { meta } from "../../../global/blueexposure/index.js";

/**
 * Terminal constant-buffer bytes with an explicit upload dirty lifecycle.
 *
 * Logical layout, matrix packing, allocation, upload, and binding remain with
 * their owning runtime or engine layers.
 */
@meta.define("CjsConstantPayload")
export class CjsConstantPayload
{

    /**
     * Gets the terminal packed data without reinterpreting its layout.
     *
     * @abstract
     * @returns {ArrayBufferView} Packed constant data.
     */
    @meta.abstract
    GetData()
    {
    }

    /**
     * Checks whether the payload has changed since its last successful upload.
     *
     * @abstract
     * @returns {boolean} True when the terminal data needs uploading.
     */
    @meta.abstract
    IsDirty()
    {
    }

    /**
     * Marks the current terminal data as successfully uploaded.
     *
     * @abstract
     * @returns {CjsConstantPayload} This payload.
     */
    @meta.abstract
    ClearDirty()
    {
    }

}

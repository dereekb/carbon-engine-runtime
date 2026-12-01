import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";
import { Failed } from "../../trinityal/ALResult.js";
import { Tr2PerObjectData } from "../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_VS } from "../../trinity/core/Tr2Renderer.js";
import { TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { Tr2PerAreaDataSkinned } from "../trinity/trinityCore/Tr2PerAreaDataSkinned.js";
import { CjsSpacePerObjectDataSkinned } from "./CjsSpacePerObjectDataSkinned.js";

/**
 * A mesh area's joints for an avatar drawn in a space scene: `Tr2PerAreaDataSkinned`'s remapped palette, plus last
 * frame's, remapped the same way, which it writes from register 216 of its object's 427-register vertex buffer
 * (`CjsSpacePerObjectDataSkinned`).
 *
 * Ours: Carbon draws no interior object in a space scene; registered in non-carbon-extensions (`CjsSpaceInterior`).
 *
 * Modelled on: Tr2PerAreaDataSkinned (trinity/trinity/Tr2PerObjectData.h:152-189)
 */
@meta.define({
  name: "CjsSpacePerAreaDataSkinned",
  chainTo: Tr2PerAreaDataSkinned
})
export class CjsSpacePerAreaDataSkinned extends Tr2PerAreaDataSkinned
{
  /** Last frame's remapped palette, packed as the current one (`_jointTransforms`). */
  _lastJointTransforms = new Float32Array(TR2_MAX_BONES_PER_MESHAREA * 12); // alloc: retained palette buffer, as the base's

  /**
   * Copies one packed matrix of last frame's palette, as `SetJointTransform` copies the current one.
   *
   * @param {number} ix The area's joint.
   * @param {ArrayLike<number>} data Twelve packed floats.
   * @returns {void}
   */
  SetLastJointTransform(ix, data)
  {
    if (ix < 0 || ix >= TR2_MAX_BONES_PER_MESHAREA) throw new RangeError("Skinned joint index exceeds the per-area palette.");
    const offset = ix * 12;
    for (let i = 0; i < 12; i++) this._lastJointTransforms[offset + i] = data[i];
  }

  /**
   * Last frame's packed palette.
   *
   * @returns {Float32Array}
   */
  GetLastMatrices()
  {
    return this._lastJointTransforms;
  }

  /**
   * Uploads the object's transforms, the area's joints and last frame's joints into the 427-register vertex buffer,
   * then hands the other stages to the object. Modelled on: Tr2PerAreaDataSkinned::SetPerObjectDataToDevice
   * (Tr2PerObjectData.cpp:147-182).
   *
   * @adapted the buffer is 427 registers, and last frame's joints are written from register 216.
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask The technique's shader-type mask.
   * @param {object} renderContext The render context.
   * @returns {number} How many buffers were uploaded.
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    let uploaded = 0;
    const mask = constantTypeMask & Tr2PerObjectData.VertexFamilyMask;
    if (mask)
    {
      const buffer = buffers[ShaderType.VERTEX_SHADER];
      const size = CjsSpacePerObjectDataSkinned.vertexBufferSize;
      if (!buffer.IsValid() || buffer.GetSize() < size) buffer.Create__Size(size, renderContext);
      const mapped = buffer.Lock(renderContext);
      if (!Failed(mapped.result) && mapped.data)
      {
        this._perObjectDataPtr.UpdateVertexShaderCBMirror(mapped.data, renderContext);
        const jointBytes = this._jointCount * 48;
        mapped.data.set(new Uint8Array(this._jointTransforms.buffer, this._jointTransforms.byteOffset, jointBytes)); // alloc: byte view of the retained palette
        mapped.data.set(new Uint8Array(this._lastJointTransforms.buffer, this._lastJointTransforms.byteOffset, jointBytes), CjsSpacePerObjectDataSkinned.lastJointRegister * 16); // alloc: byte view of the retained palette
        buffer.Unlock(renderContext);
        uploaded += 1;
      }
      Tr2RenderUtils.setConstants(buffer, mask, PER_OBJECT_VS, renderContext);
    }
    const remainingMask = constantTypeMask & ~Tr2PerObjectData.VertexFamilyMask;
    if (remainingMask) uploaded += this._perObjectDataPtr.SetPerObjectDataToDevice(buffers, remainingMask, renderContext);
    return uploaded;
  }
}

import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { ShaderType } from "#consts/render-context";
import { Failed } from "../../trinityal/ALResult.js";
import { Tr2PerObjectData } from "../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2RenderUtils } from "../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_PS, PER_OBJECT_VS } from "../../trinity/core/Tr2Renderer.js";
import { Tr2PerObjectDataSkinned, TR2_MAX_BONES_PER_MESHAREA } from "../trinity/trinityCore/Tr2PerObjectDataSkinned.js";
import { CjsSpacePerAreaDataSkinned } from "./CjsSpacePerAreaDataSkinned.js";

/**
 * The per-object data of an avatar drawn in a space scene (`CjsAvatar.GetPerObjectData` while a `CjsSpaceInterior`
 * holds it): `Tr2PerObjectDataSkinned`'s world and mirror, written where it writes them, plus last frame's palette and
 * world transform for the velocity output, and the holder's SH lighting for the pixel stage. It fills the shaders'
 * `CharacterSkinnedObjectDataVS` (427 registers: joints 0-206, world 207-210, 211-215 Carbon's mirror at 212, last
 * frame's joints 216-422, last frame's world 423-426) and `CharacterObjectDataPS` (`ShLighting[7]`)
 * (`custom/interior/CharacterSpaceObjectData.fxh`). The joints are each area's (`CjsSpacePerAreaDataSkinned`), which it makes (`CreatePerAreaData`).
 *
 * Ours: Carbon draws no interior object in a space scene; registered in non-carbon-extensions (`CjsSpaceInterior`).
 *
 * Modelled on: Tr2PerObjectDataSkinned (trinity/trinity/Tr2PerObjectData.h:100-150)
 */
@meta.define({
  name: "CjsSpacePerObjectDataSkinned",
  chainTo: Tr2PerObjectDataSkinned
})
export class CjsSpacePerObjectDataSkinned extends Tr2PerObjectDataSkinned
{
  /** The vertex buffer: the interior's 216 registers, then last frame's joints and world transform. */
  static vertexBufferSize = (TR2_MAX_BONES_PER_MESHAREA * 3 + 5 + 4 + TR2_MAX_BONES_PER_MESHAREA * 3 + 4) * 16;

  /** The register of last frame's first joint: after the interior's 216. */
  static lastJointRegister = TR2_MAX_BONES_PER_MESHAREA * 3 + 5 + 4;

  /** The register of last frame's world transform: after last frame's joints. */
  static lastWorldRegister = CjsSpacePerObjectDataSkinned.lastJointRegister + TR2_MAX_BONES_PER_MESHAREA * 3;

  /** Last frame's packed 3x4 palette, borrowed as the current one is (`SetSkinningMatrices`). */
  _lastData = null;

  /** Last frame's world transform, copied raw at upload as the current one is. */
  _lastWorldMat = mat4.create(); // alloc: retained per-object transform

  /** The holder's packed SH lighting coefficients, seven vec4s, the pixel stage's whole buffer. */
  _shLighting = new Float32Array(7 * 4); // alloc: the per-object pixel buffer, Carbon's inline m_pixelShaderFloatConstantBuffer

  /** Whether the object's model had a skeleton when this was filled (`SetHasSkeleton`). */
  _hasSkeleton = false;

  /**
   * Records whether the object's model has a skeleton, which `CreatePerAreaData` tests as `GetBatches` tests
   * `GetSkeleton()`.
   *
   * @param {boolean} hasSkeleton Whether the model has a skeleton.
   * @returns {void}
   */
  SetHasSkeleton(hasSkeleton)
  {
    this._hasSkeleton = hasSkeleton;
  }

  /**
   * Borrows last frame's palette.
   *
   * @param {Float32Array} data Packed 3x4 matrices, one per animation-rig bone.
   * @returns {void}
   */
  SetLastSkinningMatrices(data)
  {
    this._lastData = data;
  }

  /**
   * One joint of last frame's palette, as `GetSkinningMatrix` answers for the current one, the unbound joint included.
   *
   * @param {number} ix The animation-rig bone.
   * @returns {Float32Array} Twelve packed floats.
   */
  GetLastSkinningMatrix(ix)
  {
    if (ix === 0xffffffff) return Tr2PerObjectDataSkinned.unboundJoint;
    return this._lastData.subarray(ix * 12, (ix + 1) * 12);
  }

  /**
   * Copies last frame's world transform without changing its byte orientation, as `SetWorldMatrix` does.
   *
   * @param {mat4} worldMat The transform.
   * @returns {void}
   */
  SetLastWorldMatrix(worldMat)
  {
    mat4.copy(this._lastWorldMat, worldMat);
  }

  /**
   * Copies the holder's SH lighting, as a space object's child copies its parent's (`EveSpaceObjectDecal.cpp:376-383`).
   *
   * @param {Float32Array} coefficients Seven packed vec4s (`IEveSpaceObject2::ParentData.shLighting`).
   * @returns {void}
   */
  SetShLighting(coefficients)
  {
    this._shLighting.set(coefficients);
  }

  /**
   * Makes a mesh area's data in this layout (`CjsSpacePerAreaDataSkinned`) with last frame's joints already in it,
   * remapped through the area's animation-rig mapping as `Tr2IntSkinnedObject.GetBatches` then remaps the current ones
   * (Tr2IntSkinnedObject.cpp:285-304): each of the area's joints where the model has a skeleton (`SetHasSkeleton`) and
   * the area a mapping, as `GetBatches` decides (cpp:285), or the identity for every joint otherwise.
   *
   * @param {import("../../trinity/core/mesh/Tr2MeshArea.js").Tr2MeshArea} area The mesh area.
   * @returns {CjsSpacePerAreaDataSkinned} A new per-area data.
   */
  CreatePerAreaData(area)
  {
    const data = new CjsSpacePerAreaDataSkinned();
    const mapping = area.GetJointMappingAnimRig();
    if (this._hasSkeleton && mapping !== null)
    {
      const count = area.GetJointCount();
      for (let joint = 0; joint < count; joint++) data.SetLastJointTransform(joint, this.GetLastSkinningMatrix(mapping[joint]));
    }
    else
    {
      for (let joint = 0; joint < TR2_MAX_BONES_PER_MESHAREA; joint++) data.SetLastJointTransform(joint, Tr2PerObjectDataSkinned.unboundJoint);
    }
    return data;
  }

  /**
   * Writes the world and mirror where `Tr2PerObjectDataSkinned` writes them, then last frame's world transform.
   *
   * @adapted the AL's mapped Uint8Array replaces void*, as in the base.
   * @param {Uint8Array} destination The mapped vertex buffer.
   * @param {object} renderContext The render context.
   * @returns {void}
   */
  UpdateVertexShaderCBMirror(destination, renderContext)
  {
    super.UpdateVertexShaderCBMirror(destination, renderContext);
    const floats = new Float32Array(destination.buffer, destination.byteOffset, destination.byteLength / 4); // alloc: view of the AL's mapped shader buffer
    floats.set(this._lastWorldMat, CjsSpacePerObjectDataSkinned.lastWorldRegister * 4);
  }

  /**
   * Uploads the SH lighting to the pixel stage, then the world, mirror and last world into the 427-register vertex
   * buffer. Modelled on: Tr2PerObjectDataSkinned::SetPerObjectDataToDevice (Tr2PerObjectData.cpp:75-111).
   *
   * @adapted the pixel buffer is this object's own 28 floats, filled with `Tr2RenderUtils.fillAndSetConstants` as
   *   Carbon fills its inline buffer; the vertex buffer is 427 registers, not 216.
   * @param {Array<object>} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask The technique's shader-type mask.
   * @param {object} renderContext The render context.
   * @returns {number} How many buffers were uploaded.
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    let uploaded = 0;
    const pixelMask = constantTypeMask & Tr2PerObjectData.StageBits.ps;
    if (pixelMask && Tr2RenderUtils.fillAndSetConstants(buffers[ShaderType.PIXEL_SHADER], this._shLighting, this._shLighting.byteLength, pixelMask, PER_OBJECT_PS, renderContext))
    {
      uploaded += 1;
    }

    const mask = constantTypeMask & Tr2PerObjectData.VertexFamilyMask;
    if (!mask) return uploaded;

    const buffer = buffers[ShaderType.VERTEX_SHADER];
    const size = CjsSpacePerObjectDataSkinned.vertexBufferSize;
    if (!buffer.IsValid() || buffer.GetSize() < size) buffer.Create__Size(size, renderContext);
    const mapped = buffer.Lock(renderContext);
    if (!Failed(mapped.result) && mapped.data)
    {
      this.UpdateVertexShaderCBMirror(mapped.data, renderContext);
      buffer.Unlock(renderContext);
      uploaded += 1;
    }
    Tr2RenderUtils.setConstants(buffer, mask, PER_OBJECT_VS, renderContext);
    return uploaded;
  }
}

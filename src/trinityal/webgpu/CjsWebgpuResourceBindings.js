// Source: trinity/trinityal/metal/Tr2ResourceBindingsMetal.h
// Source: trinity/trinityal/metal/Tr2ResourceBindingsMetal.mm
import { meta } from "#schema";
import { ALResult } from "../ALResult.js";
import { Tr2BufferAL } from "../Tr2BufferAL/Tr2BufferAL.js";
import { Tr2TextureAL } from "../Tr2TextureAL/Tr2TextureAL.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/Tr2SamplerStateAL.js";
import { MAX_RESOURCES_IN_STAGE } from "../Tr2ResourceSetAL/Tr2RegisterMapAL.js";
import { ShaderType } from "#consts/render-context";

const REGISTER_GROUPS = {
  srv: { indices: "srvs", size: "srvCount" },
  uav: { indices: "uavs", size: "uavCount" },
  sampler: { indices: "samplers", size: "samplerCount" }
};

/** Maps each WebGPU visibility bit to its Carbon shader stage. */
const STAGE_OF_VISIBILITY = [ ShaderType.VERTEX_SHADER, ShaderType.PIXEL_SHADER, ShaderType.COMPUTE_SHADER ];

/**
 * The logical slot a binding reads, trying each stage it is visible to.
 *
 * A binding two stages share was merged by the container because both read
 * the same register; whichever stage the material filled answers.
 */
function findBindingSlot(readSlot, kind, binding)
{
  for (let i = 0; i < STAGE_OF_VISIBILITY.length; ++i)
  {
    if ((binding.visibility & (1 << i)) === 0) continue;
    const stage = STAGE_OF_VISIBILITY[i];

    const slot = readSlot(kind, stage, binding.registerIndex);
    if (slot && slot.type !== 0) return slot;
  }

  return null;
}

/** Resolves a reflected WebGPU binding through its Carbon stage and register. */
function resolveBinding(readSlot, binding, renderContext, storage)
{
  if (binding.sampler)
  {
    const slot = findBindingSlot(readSlot, "sampler", binding);
    // The record holds a Tr2SamplerStateAL by value (Tr2ResourceSetAL.h:116);
    // Metal reads its implementation's state (`sampler.sampler.m_sampler->GetMetalSamplerState()`,
    // Tr2ResourceSetALMetal.mm:209); the null sampler takes the dummy.
    const state = slot?.type === 1 && slot.sampler && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
    const sampler = state ? state.GetSampler() : null;

    return sampler ?? renderContext.GetDummySampler(binding.sampler.type);
  }

  if (binding.texture)
  {
    const slot = findBindingSlot(readSlot, "srv", binding);
    const texture = slot?.type === 2 ? slot.texture : null;
    const dimension = binding.texture.viewDimension ?? "2d";
    const view = texture && texture.IsValid()
      ? texture.TrinityALImpl_GetObject().GetDeviceTextureView(dimension, slot.colorSpace, binding.texture.sampleType)
      : null;

    return view ?? renderContext.GetDummyTexture(dimension, binding.texture.sampleType);
  }

  // A storage texture is a UAV bound at one mip; the description keeps the mip
  // in the slot's colour-space word (Tr2ResourceSetDescriptionAL.SetUav).
  //
  // WEBGPU REFUSES TWO WRITABLE BINDINGS OF ONE SUBRESOURCE in a dispatch or
  // draw, where D3D allows them: Carbon binds CORTAO's pack slots past the
  // last mip to the last mip (Tr2SSAO.cpp:659-665), and the kernel never
  // writes those slots. A repeat takes a dummy instead, as an empty slot
  // does, and each dummy is the slot's own, so no two dummies alias either.
  // A texture's storage view is cached per mip, so the view is the
  // subresource's identity.
  if (binding.storageTexture)
  {
    const slot = findBindingSlot(readSlot, "uav", binding);
    const texture = slot?.type === 2 ? slot.texture : null;
    const storageTexture = binding.storageTexture;
    const view = texture && texture.IsValid()
      ? texture.TrinityALImpl_GetObject().GetDeviceStorageView(storageTexture.viewDimension, slot.colorSpace)
      : null;
    const writable = storageTexture.access !== "read-only";

    if (view && !(writable && storage.written.has(view)))
    {
      if (writable) storage.written.add(view);
      return view;
    }

    return renderContext.GetDummyStorageTexture(storageTexture.format, storageTexture.viewDimension, storage.dummies++);
  }

  // A storage buffer: read-only ones are SRVs, writable ones UAVs.
  const kind = binding.buffer && binding.buffer.type === "storage" ? "uav" : "srv";
  const slot = findBindingSlot(readSlot, kind, binding);
  const resource = slot?.type === 1 ? slot.buffer : null;
  const buffer = resource && resource.IsValid() ? resource.TrinityALImpl_GetObject().GetDeviceBuffer() : null;

  return { buffer: buffer ?? renderContext.GetNullBuffer(binding.buffer?.minBindingSize ?? 16, "STORAGE") };
}

/**
 * Resolves the active program’s non-uniform resources into WebGPU entries.
 * @param {object} program The backend shader program.
 * @param {Function} readSlot Reads a logical resource or sampler slot.
 * @param {object} renderContext Supplies typed dummy resources.
 * @returns {Map<string, object>} Resources keyed by group and binding.
 */
export function resolveWebgpuBindings(program, readSlot, renderContext)
{
  const entries = new Map();
  const storage = { written: new Set(), dummies: 0 };
  const bindings = program.GetBindings();
  for (let i = 0; i < bindings.length; ++i)
  {
    const binding = bindings[i];
    if (binding.buffer && binding.buffer.type === "uniform") continue;
    entries.set(binding.group + ":" + binding.binding, resolveBinding(readSlot, binding, renderContext, storage));
  }
  return entries;
}

/**
 * Reads the pixel sampler registers used by emulated addressing.
 * @param {Function} readSlot Reads a logical sampler slot.
 * @param {number} registerCount The number of registers covered.
 * @returns {Float32Array} Authored U, V and W modes, packed as vec4 rows.
 */
export function getWebgpuAddressModes(readSlot, registerCount)
{
  const modes = new Float32Array(registerCount * 4);
  for (let registerIndex = 0; registerIndex < registerCount; registerIndex += 1)
  {
    const slot = readSlot("sampler", ShaderType.PIXEL_SHADER, registerIndex);
    const state = slot?.type === 1 && slot.sampler && slot.sampler.IsValid() ? slot.sampler.TrinityALImpl_GetObject() : null;
    const description = state ? state.GetDescription() : null;
    if (!description) continue;
    const offset = registerIndex * 4;
    modes[offset] = description.addressU;
    modes[offset + 1] = description.addressV;
    modes[offset + 2] = description.addressW;
  }
  return modes;
}

/**
 * Retains direct resources for the program selected by the render context.
 * Carbon: Tr2ResourceBindings (trinityal/metal/Tr2ResourceBindingsMetal.h).
 * @carbon
 */
@meta.define({ name: "CjsWebgpuResourceBindings" })
export class CjsWebgpuResourceBindings
{
  _program = null;
  _records = { srv: [], uav: [], sampler: [] };
  _entries = null;
  _readSlot = (kind, stage, registerIndex) => this._records[kind][this._SlotIndex(kind, stage, registerIndex)] ?? null;

  /** Selects the program whose register map interprets direct writes. @implemented */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Reset();
    this._program = program;
  }

  /** Discards copied handles while keeping the selected program. @implemented */
  Reset()
  {
    this._Clear(this._records.srv);
    this._Clear(this._records.uav);
    this._Clear(this._records.sampler);
    this._entries = null;
    return ALResult.S_OK;
  }

  /** Releases the current resource batch when the next one starts. @implemented */
  _BeginBatch()
  {
    if (this._entries) this.Reset();
  }

  /** Releases the handle copies in one register space. */
  _Clear(records)
  {
    for (let i = 0; i < records.length; ++i)
    {
      const slot = records[i];
      if (slot && slot.handle) slot.handle.Destroy();
    }
    records.length = 0;
  }

  /** Finds the active dense slot. @adapted Uses an index across the three Carbon register spaces. */
  _SlotIndex(kind, stage, registerIndex)
  {
    if (!this._program) return -1;
    const group = REGISTER_GROUPS[kind];
    const map = this._program.GetRegisterMap();
    const index = map[group.indices][stage][registerIndex];
    return index < map[group.size] ? index : -1;
  }

  /** Copies a buffer SRV. @adapted Uses a named overload and explicit handle copying. */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._Set("srv", stage, registerIndex, buffer, Tr2BufferAL, "buffer", 1, 0);
  }

  /** Copies an SRV texture. @adapted Uses a named overload and explicit handle copying. */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._Set("srv", stage, registerIndex, texture, Tr2TextureAL, "texture", 2, colorSpace);
  }

  /** Copies a buffer UAV. @adapted Uses a named overload and explicit handle copying. */
  SetUav__BufferAL(stage, registerIndex, buffer)
  {
    return this._Set("uav", stage, registerIndex, buffer, Tr2BufferAL, "buffer", 1, 0);
  }

  /** Copies a texture mip UAV. @adapted Uses a named overload and explicit handle copying. */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    return this._Set("uav", stage, registerIndex, texture, Tr2TextureAL, "texture", 2, mip);
  }

  /** @notSupported WebGPU has no Carbon SRV heap view. */
  SetSrvHeapView(stage, registerIndex)
  {
    return this._SetHeapView("srv", stage, registerIndex);
  }

  /** @notSupported WebGPU has no Carbon UAV heap view. */
  SetUavHeapView(stage, registerIndex)
  {
    return this._SetHeapView("uav", stage, registerIndex);
  }

  /** @notSupported WebGPU has no Carbon sampler heap view. */
  SetSamplerHeapView(stage, registerIndex)
  {
    return this._SetHeapView("sampler", stage, registerIndex);
  }

  /** Rejects mapped heap views before touching the batch. @adapted WebGPU has no descriptor heaps. */
  _SetHeapView(kind, stage, registerIndex)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    if (this._SlotIndex(kind, stage, registerIndex) >= 0) return ALResult.E_FAIL;
    this._BeginBatch();
    return ALResult.S_OK;
  }

  /** Copies a sampler. @adapted Copies JavaScript handles explicitly. */
  SetSampler(stage, registerIndex, sampler)
  {
    return this._Set("sampler", stage, registerIndex, sampler, Tr2SamplerStateAL, "sampler", 1, 0);
  }

  /** Writes a mapped slot. @adapted Internal S_FALSE marks that no slot was written. */
  _Set(kind, stage, registerIndex, value, Handle, field, type, viewParameter)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_FALSE;
    this._BeginBatch();
    const index = this._SlotIndex(kind, stage, registerIndex);
    if (index < 0) return ALResult.S_FALSE;

    const records = this._records[kind];
    const handle = value ? new Handle({ copy: value }) : null;
    const old = records[index];
    if (old && old.handle) old.handle.Destroy();
    // Metal’s Resource union holds SRV color space or UAV mip.
    records[index] = { type, handle, [field]: handle, colorSpace: viewParameter };
    return ALResult.S_OK;
  }

  /** Resolves and seals the batch. @adapted WebGPU requires complete bind groups. */
  Commit(renderContext)
  {
    if (!this._program) return ALResult.E_INVALIDCALL;
    if (!this._entries) this._entries = resolveWebgpuBindings(this._program, this._readSlot, renderContext);
    return ALResult.S_OK;
  }

  /** Gets the resolved entries for the active program. @returns {Map<string, object>} WebGPU bindings. */
  GetEntries()
  {
    return this._entries;
  }

  /** Gets the pixel sampler register modes used by emulated addressing. @returns {Float32Array} Address modes. */
  GetAddressModes(registerCount)
  {
    return getWebgpuAddressModes(this._readSlot, registerCount);
  }
}

/** Tests the logical bounds before indexing the current program’s map. */
function isValidRegister(stage, registerIndex)
{
  return stage < ShaderType.SHADER_TYPE_COUNT && registerIndex < MAX_RESOURCES_IN_STAGE;
}

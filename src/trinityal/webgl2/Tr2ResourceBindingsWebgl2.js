// Source: trinity/trinityal/dx11/Tr2ResourceBindingsDx11.h
// Source: trinity/trinityal/dx11/Tr2ResourceBindingsDx11.cpp
import { meta } from "#schema";
import { ALResult } from "../ALResult.js";
import { Tr2BufferAL } from "../Tr2BufferAL/Tr2BufferAL.js";
import { Tr2TextureAL } from "../Tr2TextureAL/Tr2TextureAL.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/Tr2SamplerStateAL.js";
import { MAX_RESOURCES_IN_STAGE } from "../Tr2RegisterMapAL/Tr2RegisterMapAL.js";
import { ShaderType } from "#consts/render-context";
import { CARBON_BACKEND_ADDRESS_MODES_SYMBOL } from "#resource/format/carbonEffect/carbonEffectBackendBlock";

const REGISTER_COUNTS = { srvs: "srvCount", uavs: "uavCount", samplers: "samplerCount" };

/**
 * Lays out the linked GLSL texture units using logical registers and sampler pairing.
 * @param {object} program The linked WebGL2 program.
 * @param {Function} readResource The source of logical shader-resource slots.
 * @param {Function} readSampler The source of logical sampler slots.
 * @returns {object[]|null} Native texture units, or null for an invalid packed-light pair.
 */
export function placeWebgl2Units(program, readResource, readSampler)
{
  const textures = program.GetTextures();
  const units = [];
  for (let i = 0; i < textures.length; ++i)
  {
    const texture = textures[i];
    if (texture.localLightRole === "packed-texture")
    {
      if (texture.format !== "RGBA32UI"
        || !Number.isInteger(texture.lightIndexRegister) || texture.lightIndexRegister < 0 || texture.lightIndexRegister >= MAX_RESOURCES_IN_STAGE
        || !Number.isInteger(texture.lightDataRegister) || texture.lightDataRegister < 0 || texture.lightDataRegister >= MAX_RESOURCES_IN_STAGE) return null;
      const indices = readResource(texture.stage, texture.lightIndexRegister);
      const data = readResource(texture.stage, texture.lightDataRegister);
      let packedLocalLights = null;
      if (indices || data)
      {
        if (!indices?.isBuffer || !data?.isBuffer || !indices.resource.IsValid() || !data.resource.IsValid()) return null;
        const indexBuffer = indices.resource.TrinityALImpl_GetObject();
        const dataBuffer = data.resource.TrinityALImpl_GetObject();
        packedLocalLights = indexBuffer._GetPackedShaderResource(dataBuffer, texture.width, texture.dataTexelBase);
        if (!packedLocalLights) return null;
      }
      units.push({
        unit: texture.unit, resource: indices?.resource ?? null, colorSpace: 0, isBuffer: true,
        sampler: null, samplerConflict: false, packedLocalLights
      });
      continue;
    }
    const slot = texture.kind === "uavTexture"
      ? null
      : readResource(texture.stage, texture.registerIndex);
    const sampler = texture.samplerRegister === null ? null : readSampler(texture.stage, texture.samplerRegister);

    units.push({
      unit: texture.unit,
      resource: slot?.resource ?? null,
      colorSpace: slot?.colorSpace ?? 0,
      isBuffer: slot?.isBuffer ?? false,
      sampler,
      samplerConflict: texture.samplerConflict,
      ...(texture.rawDepthLinearState ? { rawDepthLinearState: texture.rawDepthLinearState } : {})
    });
  }
  return units;
}

/**
 * Maps authored paired-sampler modes to the corresponding GLSL address uniforms.
 * @param {object} program The linked WebGL2 program.
 * @param {Function} readSampler The source of logical sampler slots.
 * @returns {Map<object, Float32Array>} Packed U, V and W modes indexed by linked uniform.
 */
export function placeWebgl2AddressModes(program, readSampler)
{
  const addressModes = new Map();
  const bindings = program.GetConstantBuffers();
  const textures = program.GetTextures();
  for (let i = 0; i < bindings.length; ++i)
  {
    const binding = bindings[i];
    if (binding.symbol !== CARBON_BACKEND_ADDRESS_MODES_SYMBOL) continue;
    const modes = new Float32Array(binding.sizeInVec4 * 4);
    for (let j = 0; j < textures.length; ++j)
    {
      const texture = textures[j];
      if (texture.stage !== binding.stage || texture.samplerRegister === null
        || texture.registerIndex >= binding.sizeInVec4) continue;
      const sampler = readSampler(texture.stage, texture.samplerRegister);
      const description = sampler ? sampler.GetDescription() : null;
      if (!description) continue;
      const offset = texture.registerIndex * 4;
      modes[offset] = description.addressU;
      modes[offset + 1] = description.addressV;
      modes[offset + 2] = description.addressW;
    }
    addressModes.set(binding, modes);
  }
  return addressModes;
}

/**
 * Retains direct resources for the selected WebGL2 program.
 * Carbon: Tr2ResourceBindings (trinity/trinityal/dx11/Tr2ResourceBindingsDx11.h:27-60)
 * @carbon
 */
@meta.define({ name: "Tr2ResourceBindingsWebgl2" })
export class Tr2ResourceBindingsWebgl2
{
  _program = null;
  _srvs = [];
  _samplers = [];
  _units = null;
  _addressModes = new Map();
  _readResource = (stage, registerIndex) => this._srvs[this._SlotIndex("srvs", stage, registerIndex)] ?? null;
  _readSampler = (stage, registerIndex) => {
    const sampler = this._samplers[this._SlotIndex("samplers", stage, registerIndex)];
    return sampler && sampler.IsValid() ? sampler.TrinityALImpl_GetObject() : null;
  };

  /** Selects the program whose map interprets the direct register writes. @implemented */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Reset();
    this._program = program;
  }

  /** Drops current bindings while keeping the selected program. @implemented */
  Reset()
  {
    for (let i = 0; i < this._srvs.length; ++i)
    {
      const slot = this._srvs[i];
      if (slot) slot.resource.Destroy();
    }
    for (let i = 0; i < this._samplers.length; ++i)
    {
      const sampler = this._samplers[i];
      if (sampler) sampler.Destroy();
    }
    this._srvs.length = 0;
    this._samplers.length = 0;
    this._units = null;
    this._addressModes.clear();
    return ALResult.S_OK;
  }

  /** Releases the previous batch when the first setter of a new batch runs. @implemented */
  _BeginBatch()
  {
    if (this._units) this.Reset();
  }

  /** Finds a dense slot. @adapted Uses a shared lookup across the three Carbon register spaces. */
  _SlotIndex(kind, stage, registerIndex)
  {
    if (!this._program) return -1;
    const map = this._program.GetRegisterMap();
    const index = map[kind][stage][registerIndex];
    return index < map[REGISTER_COUNTS[kind]] ? index : -1;
  }

  /** Copies a buffer SRV. @adapted Uses a named overload and explicit handle copying. */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._SetSrv(stage, registerIndex, buffer, Tr2BufferAL, true, 0);
  }

  /** Copies a texture SRV. @adapted Uses a named overload and explicit handle copying. */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._SetSrv(stage, registerIndex, texture, Tr2TextureAL, false, colorSpace);
  }

  /** Writes a mapped SRV slot. @adapted Internal S_FALSE marks that no slot was written. */
  _SetSrv(stage, registerIndex, value, Handle, isBuffer, colorSpace)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_FALSE;
    this._BeginBatch();
    const index = this._SlotIndex("srvs", stage, registerIndex);
    if (index < 0) return ALResult.S_FALSE;

    const resource = value ? new Handle({ copy: value }) : null;
    const old = this._srvs[index];
    if (old) old.resource.Destroy();
    this._srvs[index] = resource ? { resource, colorSpace, isBuffer } : null;
    return ALResult.S_OK;
  }

  /** Accepts a mapped UAV buffer slot with no native view. @adapted WebGL2 lacks UAV buffers. */
  SetUav__BufferAL(stage, registerIndex, _buffer)
  {
    return this._SetUav(stage, registerIndex);
  }

  /** Accepts a mapped UAV texture slot with no native view. @adapted WebGL2 lacks UAV textures. */
  SetUav__TextureAL(stage, registerIndex, _texture, _mip = 0)
  {
    return this._SetUav(stage, registerIndex);
  }

  /** Checks a UAV request. @adapted WebGL2 pixel and compute slots bind no native view. */
  _SetUav(stage, registerIndex)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_FALSE;
    this._BeginBatch();
    if (this._SlotIndex("uavs", stage, registerIndex) < 0) return ALResult.S_FALSE;
    return stage === ShaderType.PIXEL_SHADER || stage === ShaderType.COMPUTE_SHADER ? ALResult.S_OK : ALResult.E_INVALIDARG;
  }

  /** Copies a sampler. @adapted Copies handles explicitly and reports an inactive slot internally. */
  SetSampler(stage, registerIndex, value)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_FALSE;
    this._BeginBatch();
    const index = this._SlotIndex("samplers", stage, registerIndex);
    if (index < 0) return ALResult.S_FALSE;

    const sampler = value ? new Tr2SamplerStateAL({ copy: value }) : null;
    const old = this._samplers[index];
    if (old) old.Destroy();
    this._samplers[index] = sampler;
    return ALResult.S_OK;
  }

  /** @notSupported WebGL2 has no Carbon SRV heap view. */
  SetSrvHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /** @notSupported WebGL2 has no Carbon UAV heap view. */
  SetUavHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /** @notSupported WebGL2 has no Carbon sampler heap view. */
  SetSamplerHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /** Resolves and seals the resource batch. @adapted GLSL combines each resource with its paired sampler. */
  Commit()
  {
    if (!this._program) return ALResult.E_INVALIDCALL;
    if (!this._units)
    {
      const units = placeWebgl2Units(this._program, this._readResource, this._readSampler);
      if (!units) return ALResult.E_INVALIDARG;
      this._addressModes = placeWebgl2AddressModes(this._program, this._readSampler);
      this._units = units;
    }
    return ALResult.S_OK;
  }

  /** Gets the resolved texture/sampler units. @returns {object[]} Linked texture units. */
  GetUnits()
  {
    return this._units;
  }

  /** Gets the packed address modes for one GLSL uniform. @returns {Float32Array|null} Packed modes. */
  GetAddressModes(binding)
  {
    return this._addressModes.get(binding) ?? null;
  }
}

/** Tests the logical bounds before indexing the current map. */
function isValidRegister(stage, registerIndex)
{
  return stage < ShaderType.SHADER_TYPE_COUNT && registerIndex < MAX_RESOURCES_IN_STAGE;
}

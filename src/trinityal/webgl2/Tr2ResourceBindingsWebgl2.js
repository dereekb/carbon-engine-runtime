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

/** @import { Tr2ShaderProgramALWebgl2 } from "./Tr2ShaderProgramALWebgl2.js" */

/**
 * One shader-resource slot: Carbon's Resource (Tr2ResourceBindingsDx11.h:63-80).
 * @typedef {object} SrvSlot
 * @property {Tr2BufferAL|Tr2TextureAL} resource The copied handle.
 * @property {number} colorSpace The `Tr2ColorSpace` a texture is read in.
 * @property {boolean} isBuffer Whether the resource is a buffer.
 */

const REGISTER_COUNTS = { srvs: "srvCount", uavs: "uavCount", samplers: "samplerCount" };

/**
 * Lays out the linked GLSL texture units using logical registers and sampler pairing.
 * @param {object} program The linked WebGL2 program.
 * @param {Function} readResource The source of logical shader-resource slots.
 * @param {Function} readSampler The source of logical sampler slots.
 * @returns {object[]} Native texture units.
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
      // A pair that is incomplete, not two valid buffers, or not representable
      // commits an empty unit, as dx11 binds a null SRV for a slot without a
      // valid resource (Tr2ResourceBindingsDx11.cpp:321-341, :445-457). The null
      // SRV reads zero and GL has no null binding, so the render context binds a
      // texture of zeros to the empty unit. A register outside the program's map
      // reads no slot.
      const indices = readResource(texture.stage, texture.lightIndexRegister);
      const data = readResource(texture.stage, texture.lightDataRegister);
      const packedLocalLights = texture.format === "RGBA32UI"
        && indices && indices.isBuffer && data && data.isBuffer && indices.resource.IsValid() && data.resource.IsValid()
        ? indices.resource.TrinityALImpl_GetObject()._GetPackedShaderResource(data.resource.TrinityALImpl_GetObject(), texture.width, texture.dataTexelBase)
        : null;
      units.push({
        unit: texture.unit, resource: packedLocalLights ? indices.resource : null, colorSpace: 0, isBuffer: true,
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
      resource: slot ? slot.resource : null,
      colorSpace: slot ? slot.colorSpace : 0,
      isBuffer: slot ? slot.isBuffer : false,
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
    const modes = new Float32Array(binding.sizeInVec4 * 4); // alloc: once per bindings, at the first Commit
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
  /**
   * m_program: the program whose register map places the bindings, or null.
   * @type {Tr2ShaderProgramALWebgl2|null}
   */
  _program = null;

  /**
   * m_srvs: the shader-resource slots in the program's dense order.
   * @type {Array<SrvSlot|null>}
   */
  _srvs = [];

  /**
   * m_samplers: the copied sampler handles in the program's dense order.
   * @type {Array<Tr2SamplerStateAL|null>}
   */
  _samplers = [];

  /**
   * The texture units the last `Commit` resolved; null until the batch is
   * committed, and while it is, the batch is sealed (Carbon's m_sealed).
   * @type {object[]|null}
   */
  _units = null;

  /**
   * The address modes the last `Commit` resolved, by linked uniform.
   * @type {Map<object, Float32Array>}
   */
  _addressModes = new Map();

  /**
   * Reads the shader-resource slot at a stage register of the selected program.
   * @type {(stage: number, registerIndex: number) => SrvSlot|null}
   */
  _readResource = (stage, registerIndex) => this._srvs[this._SlotIndex("srvs", stage, registerIndex)] ?? null;

  /**
   * Reads the sampler implementation at a stage register of the selected program.
   * @type {(stage: number, registerIndex: number) => object|null}
   */
  _readSampler = (stage, registerIndex) => {
    const sampler = this._samplers[this._SlotIndex("samplers", stage, registerIndex)];
    return sampler && sampler.IsValid() ? sampler.TrinityALImpl_GetObject() : null;
  };

  /**
   * Selects the program whose register map places the following bindings, and
   * drops what was set for the previous one.
   * Carbon: Tr2ResourceBindings::SetProgram (Tr2ResourceBindingsDx11.cpp:92-101).
   * @implemented
   * @param {Tr2ShaderProgramALWebgl2|null} program The program, or null.
   * @returns {void}
   */
  SetProgram(program)
  {
    if (program === this._program) return;
    this.Reset();
    this._program = program;
  }

  /**
   * The program the bindings are for, or null.
   * Carbon: Tr2ResourceBindings::GetProgram (Tr2ResourceBindingsDx11.h:36-39).
   * @implemented
   * @returns {Tr2ShaderProgramALWebgl2|null} The program.
   */
  GetProgram()
  {
    return this._program;
  }

  /**
   * Empties the selected program's slots; without a program there is nothing to empty.
   * Carbon: Tr2ResourceBindings::Clear (Tr2ResourceBindingsDx11.cpp:51-61).
   * @adapted The slots are arrays that hold only what the program placed, so they are emptied rather than refilled
   *   to the register counts, and each slot's handle copy is released.
   * @returns {void}
   */
  Clear()
  {
    if (!this._program) return;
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
  }

  /**
   * Drops every binding and keeps the selected program.
   * Carbon: Tr2ResourceBindings::Reset (Tr2ResourceBindingsDx11.cpp:134-141).
   * @implemented
   * @returns {number} `S_OK`.
   */
  Reset()
  {
    this.Clear();
    this._units = null;
    this._addressModes.clear();
    return ALResult.S_OK;
  }

  /**
   * Drops every binding and the program, as the render context does when it is destroyed.
   * Carbon: Tr2ResourceBindings::Discard (Tr2ResourceBindingsDx11.cpp:118-131).
   * @adapted Carbon also zeroes the device's bound SRV, sampler and UAV tables; this backend keeps none, since the
   *   render context binds every unit at each draw.
   * @returns {void}
   */
  Discard()
  {
    this.Clear();
    this._program = null;
    this._units = null;
    this._addressModes.clear();
  }

  /**
   * Drops the previous batch when the first setter of a new one runs.
   * Carbon: Tr2ResourceBindings::BeginBatch (Tr2ResourceBindingsDx11.cpp:104-115).
   * @implemented
   * @returns {void}
   */
  _BeginBatch()
  {
    if (this._units) this.Reset();
  }

  /**
   * Finds the dense slot of a stage register in the selected program's
   * register map, as each of Carbon's Get*Slot does (Tr2ResourceBindingsDx11.cpp:171-213).
   * @adapted One lookup serves the three register spaces, named by `kind`.
   * @param {"srvs"|"uavs"|"samplers"} kind The register space.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} The slot, or -1 where the program does not use the register.
   */
  _SlotIndex(kind, stage, registerIndex)
  {
    const map = this._program.GetRegisterMap();
    const index = map[kind][stage][registerIndex];
    return index < map[REGISTER_COUNTS[kind]] ? index : -1;
  }

  /**
   * Sets a buffer shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsDx11.cpp:216-229).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._SetSrv(stage, registerIndex, buffer, Tr2BufferAL, true, 0);
  }

  /**
   * Sets a texture shader resource at a stage register.
   * Carbon: Tr2ResourceBindings::SetSrv (Tr2ResourceBindingsDx11.cpp:232-246).
   * @adapted Named overload; the handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [colorSpace] The `Tr2ColorSpace` it is read in.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._SetSrv(stage, registerIndex, texture, Tr2TextureAL, false, colorSpace);
  }

  /**
   * Writes a shader-resource slot; a register the program does not use, or no
   * selected program, writes nothing, as GetSrvSlot's null does
   * (Tr2ResourceBindingsDx11.cpp:171-183).
   * @adapted Both SRV overloads share one body.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|Tr2TextureAL|null} value The resource handle.
   * @param {typeof Tr2BufferAL|typeof Tr2TextureAL} Handle The handle class the copy is made with.
   * @param {boolean} isBuffer Whether the resource is a buffer.
   * @param {number} colorSpace The `Tr2ColorSpace` a texture is read in.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  _SetSrv(stage, registerIndex, value, Handle, isBuffer, colorSpace)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._SlotIndex("srvs", stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const resource = value ? new Handle({ copy: value }) : null;
    const old = this._srvs[index];
    if (old) old.resource.Destroy();
    this._srvs[index] = resource ? { resource, colorSpace, isBuffer } : null;
    return ALResult.S_OK;
  }

  /**
   * Sets a buffer unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsDx11.cpp:249-262).
   * @adapted WebGL2 has no unordered-access views, so nothing is kept.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} _buffer The buffer.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__BufferAL(stage, registerIndex, _buffer)
  {
    return this._SetUav(stage, registerIndex);
  }

  /**
   * Sets a texture mip unordered-access view at a stage register.
   * Carbon: Tr2ResourceBindings::SetUav (Tr2ResourceBindingsDx11.cpp:265-279).
   * @adapted WebGL2 has no unordered-access views, so nothing is kept.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} _texture The texture.
   * @param {number} [_mip] The mip level.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetUav__TextureAL(stage, registerIndex, _texture, _mip = 0)
  {
    return this._SetUav(stage, registerIndex);
  }

  /**
   * Checks an unordered-access request and starts a new batch, as GetUavSlot
   * does (Tr2ResourceBindingsDx11.cpp:186-198); every stage is accepted.
   * @adapted WebGL2 has no unordered-access views, so no slot is written.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  _SetUav(stage, registerIndex)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (this._program) this._BeginBatch();
    return ALResult.S_OK;
  }

  /**
   * Sets a sampler at a stage register; a register the program does not use,
   * or no selected program, writes nothing.
   * Carbon: Tr2ResourceBindings::SetSampler (Tr2ResourceBindingsDx11.cpp:282-294).
   * @adapted The handle is copied explicitly.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2SamplerStateAL|null} value The sampler state.
   * @returns {number} `E_INVALIDARG` for a register out of range, otherwise `S_OK`.
   */
  SetSampler(stage, registerIndex, value)
  {
    stage >>>= 0;
    registerIndex >>>= 0;
    if (!isValidRegister(stage, registerIndex)) return ALResult.E_INVALIDARG;
    if (!this._program) return ALResult.S_OK;
    this._BeginBatch();
    const index = this._SlotIndex("samplers", stage, registerIndex);
    if (index < 0) return ALResult.S_OK;

    const sampler = value ? new Tr2SamplerStateAL({ copy: value }) : null;
    const old = this._samplers[index];
    if (old) old.Destroy();
    this._samplers[index] = sampler;
    return ALResult.S_OK;
  }

  /**
   * Refuses a shader-resource heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1970-1973).
   * @notSupported WebGL2 has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSrvHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Refuses an unordered-access heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1976-1979).
   * @notSupported WebGL2 has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetUavHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Refuses a sampler heap view, as dx11's context does
   * (Tr2RenderContextDx11.cpp:1982-1985).
   * @notSupported WebGL2 has no descriptor heaps.
   * @param {number} _stage The `ShaderType` stage.
   * @param {number} _registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSamplerHeapView(_stage, _registerIndex)
  {
    return ALResult.E_INVALIDCALL;
  }

  /**
   * Resolves the batch into texture units and address modes and seals it; a
   * sealed batch resolves once.
   * Carbon: Tr2ResourceBindings::Commit (Tr2ResourceBindingsDx11.cpp:297-464).
   * @adapted GLSL pairs each resource with its sampler in one texture unit, so
   *   the batch resolves to units, bound at the draw.
   * @returns {number} `E_INVALIDCALL` with no selected program, otherwise `S_OK`.
   */
  Commit()
  {
    if (!this._program) return ALResult.E_INVALIDCALL;
    if (!this._units)
    {
      this._units = placeWebgl2Units(this._program, this._readResource, this._readSampler);
      this._addressModes = placeWebgl2AddressModes(this._program, this._readSampler);
    }
    return ALResult.S_OK;
  }

  /**
   * Gets the texture units the last `Commit` resolved.
   * @returns {object[]|null} The units, or null before a commit.
   */
  GetUnits()
  {
    return this._units;
  }

  /**
   * Gets the address modes the last `Commit` resolved for one linked uniform.
   * @param {object} binding The program's constant-buffer record for the uniform.
   * @returns {Float32Array|null} Packed U, V and W modes, or null for another uniform.
   */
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

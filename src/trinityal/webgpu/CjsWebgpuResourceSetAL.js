import { Tr2ResourceSetDescriptionAL } from "../Tr2ResourceSetAL/Tr2ResourceSetDescriptionAL.js";
// Source: trinity/trinityal/include/Tr2ResourceSetAL.h
//   trinity/trinityal/metal/Tr2ResourceSetALMetal.mm
//   trinity/trinityal/dx12/Tr2ResourceSetALDx12.cpp
//
// A `Tr2ResourceSetAL` for WebGPU: the description's textures, samplers and
// buffers resolved against the program's bindings, ready to become bind groups.
//
// WHAT IT HOLDS AND WHAT IT DOES NOT. Carbon's description carries SRVs, UAVs
// and samplers; constant buffers are NOT in it (`Tr2ResourceSetAL.h:57-65` has
// no `SetConstantBuffer`) - they travel `SetConstants` and are bound beside the
// set at the draw (DX12 root CBVs via `m_cbRegisters`, Metal's const-buffer
// offset region). So this resolves every non-uniform slot of the program's
// layout at Create, as Metal's `Create` fills its per-stage native arrays
// (`Tr2ResourceSetALMetal.mm:57-279`), and the render context assembles each
// `GPUBindGroup` from these entries plus the bound constant buffers when it
// draws - a bind group being immutable, it can only exist once both halves are
// known.
//
// UNFILLED SLOTS GET DUMMIES, AS METAL'S DO. Metal seeds its masks from the
// program's requirements and fills what the description left empty with
// `GetDummyTexture` / `GetDummySampler` (`:240-265`); DX12 substitutes null
// views (`Tr2ResourceSetALDx12.cpp:145-146`). A WebGPU bind group with a hole
// is a validation error, so the same substitution happens here.
//
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult } from "#trinityal";
import { getWebgpuAddressModes, resolveWebgpuBindings } from "./CjsWebgpuResourceBindings.js";

let nextResourceSetId = 1;

/** Reads one register from an existing resource-set description. */
function descriptionSlot(description, kind, stage, registerIndex)
{
  const map = description._registerMap;
  const slots = kind === "srv" ? map.srvs : kind === "uav" ? map.uavs : map.samplers;
  const records = kind === "srv" ? description._srv : kind === "uav" ? description._uav : description._samplers;
  return records ? records[slots[stage][registerIndex]] ?? null : null;
}

/**
 * A `Tr2ResourceSetAL` holding the resolved bindings a draw's bind groups are
 * assembled from.
 *
 * Carbon: Tr2ResourceSetAL (trinity/trinityal/include/Tr2ResourceSetAL.h:129)
 */
export class CjsWebgpuResourceSetAL
{
  /** A process-unique identity, for the context's bind-group cache. Zero until Create. */
  _id = 0;

  _description = null;

  _program = null;

  /** `"group:binding"` to the `GPUBindingResource` that fills it, non-uniform slots only. */
  _entries = new Map();

  /**
   * Resolves the description against the program.
   *
   *
   * @adapted WebGPU resolves native dense records into bind-group entries, validates the
   *   program map and fills missing resources with dummies. Descriptor heap views have no
   *   WebGPU representation and return E_FAIL.
   * @param {object} description A `Tr2ResourceSetDescriptionAL`.
   * @param {object} shaderProgram The `Tr2ShaderProgramAL` this set binds against.
   * @param {object} renderContext The WebGPU render context AL.
   * @returns {number} An `ALResult` value.
   */
  Create(description, shaderProgram, renderContext)
  {
    this.Destroy();

    if (!renderContext || !renderContext.IsValid()) return ALResult.E_INVALIDARG;
    if (!description) return ALResult.E_INVALIDARG;

    // Metal reads the program's implementation as a friend
    // (`program.m_program`, `Tr2ResourceSetALMetal.mm:79-80`); so does this.
    const program = shaderProgram.TrinityALImpl_GetObject();

    // DX12 refuses a description whose register map is not the program's
    // (`Tr2ResourceSetALDx12.cpp:78-81`).
    if (!program || !program.IsValid()) return ALResult.E_INVALIDARG;

    if (!description._registerMap.equals(program.GetRegisterMap())) return ALResult.E_INVALIDARG;

    if (description._srv?.some(record => record.type === 3)
      || description._uav?.some(record => record.type === 3)
      || description._samplers?.some(record => record.type === 2)) return ALResult.E_FAIL;

    this._entries = resolveWebgpuBindings(program, (kind, stage, registerIndex) =>
      descriptionSlot(description, kind, stage, registerIndex), renderContext);
    this._description = new Tr2ResourceSetDescriptionAL({ copy: description });
    this._program = program;
    this._id = nextResourceSetId;
    nextResourceSetId += 1;

    return ALResult.S_OK;
  }

  /**
   * The authored address modes of this set's pixel-stage sampler states, one
   * `vec4` (U, V, W, 0) per sampler register, for the emulated-addressing
   * modes buffer (`CARBON_BACKEND_ADDRESS_MODES_SYMBOL`). Zero where no state
   * is bound, which the shader reads as "nothing to emulate".
   *
   * @param {number} registerCount How many sampler registers the buffer covers.
   * @returns {Float32Array} The buffer's contents.
   */
  GetAddressModes(registerCount)
  {
    return getWebgpuAddressModes((kind, stage, registerIndex) => this._description
      ? descriptionSlot(this._description, kind, stage, registerIndex) : null, registerCount);
  }

  /** The resolved entries by `"group:binding"`. @returns {Map<string, object>} */
  GetEntries()
  {
    return this._entries;
  }

  /** The `Tr2ResourceSetDescriptionAL` it was created from, or null. */
  GetDescription()
  {
    return this._description;
  }

  /** The shader program whose bindings were resolved, or null. */
  GetProgram()
  {
    return this._program;
  }

  /**
   * Whether the set has been created and carries an identity.
   *
   * @implemented
   */
  IsValid()
  {
    return this._id !== 0;
  }

  /**
   * Drops the resolved entries, leaving the set invalid.
   *
   * @implemented
   */
  Destroy()
  {
    this._entries = new Map();
    if (this._description) this._description.ClearResources();
    this._description = null;
    this._program = null;
    this._id = 0;
  }

  /**
   * Where the set lives, which is managed memory rather than the device.
   *
   * @implemented
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Fills in a device-resource description.
   *
   * @adapted
   * @param {object} description The description to fill.
   * @returns {object} The description, filled.
   */
  Describe(description)
  {
    if (!description) return description;

    description.memoryClass = this.GetMemoryClass();

    return description;
  }

  /**
   * Nothing here carries a label - the bind groups the context builds do.
   *
   * @adapted
   * @returns {number} `S_OK`.
   */
  SetName(_name)
  {
    return ALResult.S_OK;
  }
}

// DECLARED AS A CALL, NOT A DECORATOR, for the reason recorded in
// Tr2BitmapDimensions.js: the layer is imported straight from source by its
// tests and raw Node cannot parse decorator syntax.
//
// The donor is NAMED rather than left to be derived from this class's name.
// Carbon calls every backend's class the same thing and carries the backend in
// the FILE name, because only one backend compiles at a time; we ship them
// together, so the backend moves onto the class name. That divergence is the
// author's to declare, never a checker's to guess.
// Donor: metal/Tr2ResourceSetALMetal.mm (IsValid, Destroy clears the bound resources and validity, memory class AL_MEMORY_MANAGED). Describe writes memoryClass only and SetName does not store the name.
meta.define("CjsWebgpuResourceSetAL")(CjsWebgpuResourceSetAL);

// Source: trinity/trinity/Shader/Tr2StaticResourceBindings.h (1bcd480b)
import { meta } from "#schema";
import { ShaderType } from "#consts/render-context";
import { ALResult, Failed } from "../../trinityal/ALResult.js";
import { Tr2SamplerStateAL } from "../../trinityal/Tr2SamplerStateAL/Tr2SamplerStateAL.js";
import { MAX_RESOURCES_IN_STAGE } from "../../trinityal/Tr2RegisterMapAL/Tr2RegisterMapAL.js";

/**
 * Retains a pass's static sampler and descriptor-heap bindings in insertion order.
 * Carbon: Tr2StaticResourceBindings (trinity/trinity/Shader/Tr2StaticResourceBindings.h:7-43)
 * @carbon
 */
@meta.define({ name: "Tr2StaticResourceBindings" })
export class Tr2StaticResourceBindings
{
  /** m_entries (std::vector<Entry>) @carbon */
  _entries = [];

  /**
   * Releases the vector's retained sampler values.
   * Carbon: ~Tr2StaticResourceBindings, implicit: m_entries (trinity/trinity/Shader/Tr2StaticResourceBindings.h:42).
   * @adapted Explicitly clears the retained entries in place of C++ vector destruction.
   * @returns {void}
   */
  _Destructor()
  {
    this.Clear();
  }

  /**
   * Copies ordered entries and their sampler values.
   * Carbon: implicit copy constructor (trinity/Shader/Tr2StaticResourceBindings.h:43; 1bcd480b).
   * @adapted A static factory replaces C++ vector value copy construction.
   * @param {Tr2StaticResourceBindings} source Bindings to copy.
   * @returns {Tr2StaticResourceBindings} An independent value copy.
   */
  static create__Copy(source)
  {
    const copy = new Tr2StaticResourceBindings();
    for (let i = 0; i < source._entries.length; i++)
    {
      const entry = source._entries[i];
      copy._entries.push({ kind: entry.kind, stage: entry.stage, registerIndex: entry.registerIndex,
        sampler: new Tr2SamplerStateAL({ copy: entry.sampler }) });
    }
    return copy;
  }

  /**
   * Stores a sampler, replacing a sampler-heap entry at the same register.
   * Carbon: SetSampler (trinity/Shader/Tr2StaticResourceBindings.cpp:6-9; 1bcd480b).
   * @implemented
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The sampler register.
   * @param {Tr2SamplerStateAL} sampler The sampler; a copy is stored.
   * @returns {boolean} Whether the bindings changed.
   */
  SetSampler(stage, registerIndex, sampler)
  {
    return this._Set(Tr2StaticResourceBindings._Kind.KIND_SAMPLER, stage, registerIndex, sampler);
  }

  /**
   * Stores an SRV heap view.
   * Carbon: SetSrvHeapView (trinity/Shader/Tr2StaticResourceBindings.cpp:11-14; 1bcd480b).
   * @implemented
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The SRV register.
   * @returns {boolean} Whether the bindings changed.
   */
  SetSrvHeapView(stage, registerIndex)
  {
    return this._Set(Tr2StaticResourceBindings._Kind.KIND_SRV_HEAP_VIEW, stage, registerIndex, new Tr2SamplerStateAL());
  }

  /**
   * Stores a UAV heap view.
   * Carbon: SetUavHeapView (trinity/Shader/Tr2StaticResourceBindings.cpp:16-19; 1bcd480b).
   * @implemented
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The UAV register.
   * @returns {boolean} Whether the bindings changed.
   */
  SetUavHeapView(stage, registerIndex)
  {
    return this._Set(Tr2StaticResourceBindings._Kind.KIND_UAV_HEAP_VIEW, stage, registerIndex, new Tr2SamplerStateAL());
  }

  /**
   * Stores a sampler heap view, replacing a sampler at the same register.
   * Carbon: SetSamplerHeapView (trinity/Shader/Tr2StaticResourceBindings.cpp:21-24; 1bcd480b).
   * @implemented
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The sampler register.
   * @returns {boolean} Whether the bindings changed.
   */
  SetSamplerHeapView(stage, registerIndex)
  {
    return this._Set(Tr2StaticResourceBindings._Kind.KIND_SAMPLER_HEAP_VIEW, stage, registerIndex, new Tr2SamplerStateAL());
  }

  /**
   * Drops the retained entries.
   * Carbon: Clear (trinity/Shader/Tr2StaticResourceBindings.cpp:26-29; 1bcd480b).
   * @implemented
   * @returns {void}
   */
  Clear()
  {
    this._entries.length = 0;
  }

  /**
   * Reports whether there are no static bindings.
   * Carbon: IsEmpty (trinity/Shader/Tr2StaticResourceBindings.cpp:31-34; 1bcd480b).
   * @implemented
   * @returns {boolean} Whether no entry is retained.
   */
  IsEmpty()
  {
    return this._entries.length === 0;
  }

  /**
   * Compares ordered binding entries and sampler implementation identities.
   * Carbon: operator== (trinity/Shader/Tr2StaticResourceBindings.cpp:36-56; 1bcd480b).
   * @adapted JavaScript spells the C++ equality operator as a method.
   * @renamed operator==
   * @param {Tr2StaticResourceBindings} other The bindings compared with these.
   * @returns {boolean} Whether the bindings are equal.
   */
  Equals(other)
  {
    if (this._entries.length !== other._entries.length) return false;
    for (let i = 0; i < this._entries.length; i++)
    {
      const entry = this._entries[i];
      const otherEntry = other._entries[i];
      if (entry.kind !== otherEntry.kind || entry.stage !== otherEntry.stage || entry.registerIndex !== otherEntry.registerIndex) return false;
      if (!entry.sampler.Equals(otherEntry.sampler)) return false;
    }
    return true;
  }

  /**
   * Applies entries in order, returning the first backend failure.
   * Carbon: Apply (trinity/Shader/Tr2StaticResourceBindings.cpp:58-80; 1bcd480b).
   * @implemented
   * @param {object} renderContext The render context the bindings are set on; Carbon's is a Tr2RenderContextAL.
   * @returns {number} An ALResult.
   */
  Apply(renderContext)
  {
    const Kind = Tr2StaticResourceBindings._Kind;
    for (let i = 0; i < this._entries.length; i++)
    {
      const entry = this._entries[i];
      let result;
      switch (entry.kind)
      {
        case Kind.KIND_SAMPLER:
          result = renderContext.SetSampler(entry.stage, entry.registerIndex, entry.sampler);
          break;
        case Kind.KIND_SRV_HEAP_VIEW:
          result = renderContext.SetSrvHeapView(entry.stage, entry.registerIndex);
          break;
        case Kind.KIND_UAV_HEAP_VIEW:
          result = renderContext.SetUavHeapView(entry.stage, entry.registerIndex);
          break;
        case Kind.KIND_SAMPLER_HEAP_VIEW:
          result = renderContext.SetSamplerHeapView(entry.stage, entry.registerIndex);
          break;
      }
      if (Failed(result)) return result;
    }
    return ALResult.S_OK;
  }

  /**
   * Identifies kinds occupying the same native register namespace.
   * Carbon: SharesRegisterSpace (trinity/Shader/Tr2StaticResourceBindings.cpp:82-87; 1bcd480b).
   * @implemented
   * @param {number} a A `Kind`.
   * @param {number} b A `Kind`.
   * @returns {boolean} Whether the kinds share registers.
   */
  static _sharesRegisterSpace(a, b)
  {
    const Kind = Tr2StaticResourceBindings._Kind;
    const aIsSampler = a === Kind.KIND_SAMPLER || a === Kind.KIND_SAMPLER_HEAP_VIEW;
    const bIsSampler = b === Kind.KIND_SAMPLER || b === Kind.KIND_SAMPLER_HEAP_VIEW;
    return a === b || (aIsSampler && bIsSampler);
  }

  /**
   * Updates a matching entry or appends one, ignoring out-of-range registers.
   * Carbon: Set (trinity/Shader/Tr2StaticResourceBindings.cpp:89-117; 1bcd480b).
   * @adapted Copies sampler handles explicitly and applies the native uint32 register conversion.
   * @param {number} kind A `Kind`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @param {Tr2SamplerStateAL} sampler The sampler; a copy is stored.
   * @returns {boolean} Whether the binding changed.
   */
  _Set(kind, stage, registerIndex, sampler)
  {
    registerIndex >>>= 0;
    if (stage >= ShaderType.SHADER_TYPE_COUNT || registerIndex >= MAX_RESOURCES_IN_STAGE) return false;
    for (let i = 0; i < this._entries.length; i++)
    {
      const entry = this._entries[i];
      if (entry.stage !== stage || entry.registerIndex !== registerIndex || !Tr2StaticResourceBindings._sharesRegisterSpace(entry.kind, kind)) continue;
      if (entry.kind === kind && entry.sampler.Equals(sampler)) return false;
      entry.kind = kind;
      entry.sampler = new Tr2SamplerStateAL({ copy: sampler });
      return true;
    }
    this._entries.push({ kind, stage, registerIndex, sampler: new Tr2SamplerStateAL({ copy: sampler }) });
    return true;
  }

  /**
   * Carbon's private `Kind` (`Tr2StaticResourceBindings.h:22-28`): what an entry binds.
   *
   * @carbon
   */
  static _Kind = {
    KIND_SAMPLER: 0,
    KIND_SRV_HEAP_VIEW: 1,
    KIND_UAV_HEAP_VIEW: 2,
    KIND_SAMPLER_HEAP_VIEW: 3
  };
}

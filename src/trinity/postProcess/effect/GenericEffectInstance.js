// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h:77-87
// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:263-294
import { meta } from "#schema";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

/** @import { Tr2PPGenericEffect } from "./Tr2PPGenericEffect.js" */

/**
 * One generic post effect ready to draw, with the blended values of its blendable parameters, index for index with
 * the effect's blendable lists. SetParameters swaps the blended values into the effect's parameters for the draw;
 * RestoreParameters swaps them back.
 *
 * Carbon: Tr2AccumulatedGenericEffects::GenericEffectInstance (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h:77-87)
 * @carbon
 */
@meta.define("GenericEffectInstance")
export class GenericEffectInstance
{

  /**
   * The effect drawn. Carbon: effect (Tr2PPGenericEffectPtr, h:82).
   * @type {Tr2PPGenericEffect|null}
   * @carbon
   */
  effect = null;

  /**
   * Values for the effect's blendableFloatParameters. Carbon: floatValues (h:83).
   * @type {Array<number>}
   * @carbon
   */
  floatValues = [];

  /**
   * Values for the effect's blendableVector2Parameters. Carbon: vector2Values (h:84).
   * @type {Array<vec2>}
   * @carbon
   */
  vector2Values = [];

  /**
   * Values for the effect's blendableVector3Parameters. Carbon: vector3Values (h:85).
   * @type {Array<vec3>}
   * @carbon
   */
  vector3Values = [];

  /**
   * Values for the effect's blendableVector4Parameters. Carbon: vector4Values (h:86).
   * @type {Array<vec4>}
   * @carbon
   */
  vector4Values = [];

  /**
   * Swaps each held value with its parameter's current value.
   *
   * @implemented
   * @returns {void}
   * Carbon: Tr2AccumulatedGenericEffects::GenericEffectInstance::SetParameters (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:263-289).
   * @carbon
   */
  SetParameters()
  {
    const effect = this.effect;

    for (let i = 0; i < effect.blendableFloatParameters.length; i++)
    {
      const parameter = effect.blendableFloatParameters[i].parameter;
      const value = parameter.GetValue();
      parameter.SetValue(this.floatValues[i]);
      this.floatValues[i] = value;
    }

    const value2 = GenericEffectInstance._vector2Scratch;
    for (let i = 0; i < effect.blendableVector2Parameters.length; i++)
    {
      const parameter = effect.blendableVector2Parameters[i].parameter;
      parameter.GetValue(value2);
      parameter.SetValue(this.vector2Values[i]);
      vec2.copy(this.vector2Values[i], value2);
    }

    const value3 = GenericEffectInstance._vector3Scratch;
    for (let i = 0; i < effect.blendableVector3Parameters.length; i++)
    {
      const parameter = effect.blendableVector3Parameters[i].parameter;
      parameter.GetValue(value3);
      parameter.SetValue(this.vector3Values[i]);
      vec3.copy(this.vector3Values[i], value3);
    }

    const value4 = GenericEffectInstance._vector4Scratch;
    for (let i = 0; i < effect.blendableVector4Parameters.length; i++)
    {
      const parameter = effect.blendableVector4Parameters[i].parameter;
      parameter.GetValue(value4);
      parameter.SetValue(this.vector4Values[i]);
      vec4.copy(this.vector4Values[i], value4);
    }
  }

  /**
   * Swaps the values back: SetParameters again.
   *
   * @implemented
   * @returns {void}
   * Carbon: Tr2AccumulatedGenericEffects::GenericEffectInstance::RestoreParameters (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:291-294).
   * @carbon
   */
  RestoreParameters()
  {
    this.SetParameters();
  }

  /** Scratch for a float2 parameter's value during the swap. */
  static _vector2Scratch = vec2.create();

  /** Scratch for a float3 parameter's value during the swap. */
  static _vector3Scratch = vec3.create();

  /** Scratch for a float4 parameter's value during the swap. */
  static _vector4Scratch = vec4.create();

}

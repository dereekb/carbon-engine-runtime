// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h
import { exposure as be } from "#be";
import { type } from "#schema";
import { blueEnums, EnumRegistrationType } from "#enums/CjsBlueEnumRegistry";
import { Tr2PPEffect } from "./Tr2PPEffect.js";
import { Quality } from "../../generated/postProcess/enums.js";

/** Tr2PPGenericEffect::ExecutionSlot (Tr2PPGenericEffect.h:34-38): where in the post-process pipeline the effect runs. */
const ExecutionSlot = Object.freeze({
  BEFORE_UPSCALING: 0,
  AFTER_TONEMAP: 1
});

// BLUE_REGISTER_ENUM_EX( "Tr2PostProcessExecutionSlot", Tr2PPGenericEffect::ExecutionSlot, Tr2PostProcessExecutionSlotChooser,
// ENUM_REG_ENUM_OBJECT_ON_MODULE ) (Tr2PPGenericEffect_Blue.cpp:6-19).
blueEnums.Create("trinity.Tr2PPGenericEffect.ExecutionSlot", ExecutionSlot, {
  exposedName: "Tr2PostProcessExecutionSlot", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "BEFORE_UPSCALING", value: ExecutionSlot.BEFORE_UPSCALING, description: "Render effect before upscaling" },
    { name: "AFTER_TONEMAP", value: ExecutionSlot.AFTER_TONEMAP, description: "Render effect after tonemapping" }
  ]
});

/**
 * Post-process slot wrapping an arbitrary authored Tr2Effect together with the quality level it needs before a frame
 * will run it, the execution slot in the pipeline it runs in, and its order among the generic effects of that slot.
 */
@be.define({
  name: "Tr2PPGenericEffect",
  // Tr2PPGenericEffect.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  // Tr2PPGenericEffect_Blue.cpp:27-40, in Carbon's order.
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.PERSIST | be.ENUM, "trinity.PostProcess.Quality" ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "executionSlot", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2PPGenericEffect.ExecutionSlot" ],
    [ be.ATTR, "order", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPGenericEffect extends Tr2PPEffect
{
  /**
   * m_quality (PostProcess::Quality) [READWRITE, PERSIST, ENUM]: the lowest post-process quality this effect runs at.
   * Carbon: Tr2PPGenericEffect.h:31-32; MAP_ATTRIBUTE_WITH_CHOOSER (Tr2PPGenericEffect_Blue.cpp:29-30); chooser
   * PostProcessQualityChooser (Tr2PPEffect_Blue.cpp:7).
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.PostProcess.Quality")
  quality = Quality.LOW;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /**
   * m_executionSlot (ExecutionSlot) [READWRITE, PERSIST, ENUM]: the place in the post-process pipeline where this
   * effect runs. Carbon: Tr2PPGenericEffect.h:41-42; MAP_ATTRIBUTE_WITH_CHOOSER (Tr2PPGenericEffect_Blue.cpp:36). Nothing
   * reads it yet: its readers are in the unported generic post-processing slots (see Tr2PostProcessAttributes.MergeInto).
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.Tr2PPGenericEffect.ExecutionSlot")
  executionSlot = ExecutionSlot.BEFORE_UPSCALING;

  /**
   * m_order (int32_t) [READWRITE, PERSIST]: order of execution among the generic effects of one execution slot; lower
   * runs first. Carbon: Tr2PPGenericEffect.h:43-44; MAP_ATTRIBUTE (Tr2PPGenericEffect_Blue.cpp:37). Nothing reads it
   * yet: its reader is in the unported generic post-processing slots (see Tr2PostProcessAttributes.MergeInto).
   * @type {number}
   */
  @type.int32
  order = 0;

  /** Returns the wrapped effect, which may be null when none was authored. */
  GetEffect()
  {
    return this.effect;
  }

  static Quality = Quality;

  /**
   * Tr2PPGenericEffect::ExecutionSlot (Tr2PPGenericEffect.h:34-38).
   * @type {Object<string, number>}
   */
  static ExecutionSlot = ExecutionSlot;

}

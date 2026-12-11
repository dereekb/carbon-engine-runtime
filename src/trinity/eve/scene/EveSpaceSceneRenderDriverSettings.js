// Source: trinity/trinity/Eve/EveSpaceSceneRenderDriver.h:46-65
import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { AmbientOcclusionQuality, AntiAliasingQuality, EveVisualizeMethod } from "../../generated/eve/enums.js";
import { ShadowQuality, Tr2VolumerticQuality } from "../../generated/trinityCore/enums.js";
import { Quality } from "../../generated/postProcess/enums.js";
import { LightingQuality, ReflectionQuality } from "../../core/lighting/enums.js";

/**
 * Carbon EveSpaceSceneRenderDriver::Settings (public, h:46-65): the quality
 * and debug switches a driver renders with, handed in whole through
 * SetSettings (h:75-78). Carbon does not expose the struct to Blue; the
 * driver's Blue map exposes its members one by one as driver attributes
 * (EveSpaceSceneRenderDriver_Blue.cpp:148-231).
 *
 * Every default is Carbon's member initializer (h:48-64).
 */
@meta.define({"name":"EveSpaceSceneRenderDriver::Settings","carbon":"EveSpaceSceneRenderDriver::Settings"})
export class EveSpaceSceneRenderDriverSettings
{

  /** shadowQuality (ShadowQuality), SHADOW_HIGH (h:48). */
  @type.int32
  @type.enum("trinity.ShadowQuality")
  shadowQuality = ShadowQuality.SHADOW_HIGH;

  /** antiAliasingQuality (AntiAliasingQuality), High (h:49). */
  @type.int32
  @type.enum("trinity.EveSpaceSceneRenderDriver.AntiAliasingQuality")
  antiAliasingQuality = AntiAliasingQuality.High;

  /** aoQuality (AmbientOcclusionQuality), High (h:50). */
  @type.int32
  @type.enum("trinity.EveSpaceSceneRenderDriver.AmbientOcclusionQuality")
  aoQuality = AmbientOcclusionQuality.High;

  /** postProcessingQuality (PostProcess::Quality), HIGH (h:51). */
  @type.int32
  @type.enum("trinity.PostProcess.Quality")
  postProcessingQuality = Quality.HIGH;

  /** volumetricQuality (Tr2VolumerticQuality), High (h:52). */
  @type.int32
  @type.enum("trinity.Tr2VolumerticQuality")
  volumetricQuality = Tr2VolumerticQuality.High;

  /** lightingQuality (LightingQuality), HIGH (h:53). */
  @type.int32
  @type.enum("trinity.LightingQuality")
  lightingQuality = LightingQuality.HIGH;

  /** reflectionQuality (ReflectionQuality), OFF (h:54); PropagateSettings sets it from eveReflectionSetting. */
  @type.int32
  @type.enum("trinity.ReflectionQuality")
  reflectionQuality = ReflectionQuality.OFF;

  /** clearColor (Color), opaque black (h:56). */
  @type.color
  clearColor = vec4.fromValues(0, 0, 0, 1);

  /** forceOpaqueBuffer (bool), false (h:58). */
  @type.boolean
  forceOpaqueBuffer = false;

  /** forceNormalMap (bool), false (h:59). */
  @type.boolean
  forceNormalMap = false;

  /** forceVelocityMap (bool), false (h:60). */
  @type.boolean
  forceVelocityMap = false;

  /** enableUpscaling (bool), true (h:61). */
  @type.boolean
  enableUpscaling = true;

  /** enableDistortion (bool), true (h:62); Carbon notes it should be tied to shader quality. */
  @type.boolean
  enableDistortion = true;

  /** showFPS (bool), false (h:63). */
  @type.boolean
  showFPS = false;

  /** visualizeMethod (EveSpaceScene::EveVisualizeMethod), VM_NONE (h:64). */
  @type.int32
  @type.enum("trinity.EveSpaceScene.EveVisualizeMethod")
  visualizeMethod = EveVisualizeMethod.VM_NONE;

}

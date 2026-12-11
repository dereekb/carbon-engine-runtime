// Source: trinity/trinity/Eve/EveEntity.h
// Source: trinity/trinity/Eve/EveEntity.cpp
// Shared component-name vocabulary for the EveComponentRegistry. Carbon binds
// each registry collection to a compile-time interface through
// REGISTER_COMPONENT_TYPE(name, interface); JavaScript has no template
// specialization, so the verbatim name strings are the load-bearing contract.
import { ReflectionMode } from "#consts/graphics";
import { ReflectionSetting } from "../generated/eve/enums.js";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { exposure as be } from "#be";
import { SettingCategory } from "#schema";

export { ReflectionMode, ReflectionSetting };

// Carbon does not register this enum (EveEntity.h:17-24); it is registered for the eveReflectionSetting settings record.
blueEnums.Create("trinity.EntityComponents.ReflectionSetting", ReflectionSetting);

/**
 * The ten Carbon component-name strings (VERBATIM). Each entry cites the
 * REGISTER_COMPONENT_TYPE declaration that binds the name to its interface.
 */
export const EveComponentType = Object.freeze({
  /** ITr2Renderable (ITr2Renderable.h:58). */
  ReflectionRenderable: "ReflectionRenderable",

  /** ITr2VolumetricRenderable (ITr2VolumetricRenderable.h:55). */
  VolumetricRenderable: "VolumetricRenderable",

  /** ITr2MeshMorph (ITr2MeshMorph.h:14). */
  MeshMorph: "MeshMorph",

  /** ITr2PostProcessOwner (PostProcess/ITr2PostProcessOwner.h:15). */
  PostProcessOwner: "PostProcessOwner",

  /** IEveInstanceMeshProvider (Eve/EveInstancedMeshManager.h:302). */
  InstancedMeshProvider: "InstancedMeshProvider",

  /** ITr2LightOwner (Lights/ITr2LightOwner.h:18). */
  LightOwner: "LightOwner",

  /** ITr2FroxelFogSettings (Tr2VolumetricsRenderer.h:59). */
  FroxelFogSettings: "FroxelFogSettings",

  /** IEveShadowCaster (Eve/IEveShadowCaster.h:164). */
  ShadowCaster: "ShadowCaster",

  /** IEveLightingOverride (EveChildLightingOverride.h:35). */
  EveLightingOverride: "EveLightingOverride",

  /** IEveUnboundedRenderable (Eve/IEveUnboundedRenderable.h:20). */
  UnboundedRenderable: "UnboundedRenderable"
});

/**
 * Required methods for component interfaces that do not yet have nominal
 * runtime roots: each Carbon interface's
 * pure-virtual surface (methods Carbon gives default implementations - e.g.
 * ITr2Renderable::IsVisible, ITr2LightOwner::AddLight/ClearLights,
 * IEveShadowCaster::PushRtGeometry/MarkRtDirty/IsShadowCastingDirty and the
 * sphere-overload IsCastingShadow - are not required). ITr2Renderable,
 * ITr2VolumetricRenderable, ITr2PostProcessOwner and ITr2FroxelFogSettings
 * are enforced nominally by EveComponentRegistry.
 */
export const EveComponentRequiredMethods = {
  /** ITr2MeshMorph.h:11. */
  MeshMorph: ["UpdateMeshMorphs"],

  /** Eve/EveInstancedMeshManager.h:299. */
  InstancedMeshProvider: ["AddMeshesToManager"],

  /** Lights/ITr2LightOwner.h:13. */
  LightOwner: ["GetLights"],

  /** Tr2VolumetricsRenderer.h:55. */
  FroxelFogSettings: ["GetFroxelFogSettings"],

  /** Eve/IEveShadowCaster.h:143-149 pure virtuals. */
  ShadowCaster: ["IsCastingShadow__ShadowFrustum", "GetShadowBatches", "GetShadowPerObjectData"],

  /** EveChildLightingOverride.h:31. */
  EveLightingOverride: ["GetOverrides"],

  /** Eve/IEveUnboundedRenderable.h:16-17. */
  UnboundedRenderable: ["GetUnboundedRenderables", "AddUnboundedQuads"]
};

/** Reflection helpers matching Carbon's EntityComponents namespace. */
export class EntityComponents
{
  /** Alias of the shared per-entity reflection enum. */
  static ReflectionMode = ReflectionMode;

  /** Alias of the shared reflection quality enum. */
  static ReflectionSetting = ReflectionSetting;

  /**
   * g_eveReflectionMode ("eveReflectionSetting", EveSpaceScene.cpp:112-113): a ReflectionSetting, which shouldReflect
   * (EveEntity.cpp:13-33) and the scene's reflection pass read.
   *
   * @adapted a static of EntityComponents, not of EveSpaceScene, whose .cpp defines the global: EveSpaceScene imports
   *   this module, which registers the ReflectionSetting enum the setting names, so on EveSpaceScene the setting is
   *   declared before its enum is registered, and loading the library fails.
   * Quirk (EveSpaceScene.cpp:112; Carbon quirk, reproduced): Carbon starts it at EntityComponents::REFLECT_NEVER (3), a
   * ReflectionMode, which read as a ReflectionSetting is REFLECTION_SETTING_HIGH; it starts at that value here.
   */
  @be.setting({
    name: "eveReflectionSetting",
    category: SettingCategory.LIGHTING,
    enum: ReflectionSetting
  })
  static eveReflectionSetting = ReflectionSetting.REFLECTION_SETTING_HIGH;

  /**
   * Carbon EntityComponents::ShouldReflect (EveEntity.cpp:13-33): whether an
   * entity with the given per-entity ReflectionMode registers as
   * "ReflectionRenderable" under the scene's ReflectionSetting, g_eveReflectionMode (`eveReflectionSetting`).
   * @param {Number} mode - a ReflectionMode value
   * @returns {Boolean}
   */
  static shouldReflect(mode)
  {
    const eveReflectionSetting = EntityComponents.eveReflectionSetting;
    if (eveReflectionSetting === ReflectionSetting.REFLECTION_SETTING_OFF)
    {
      return false;
    }

    switch (mode)
    {
      case ReflectionMode.REFLECT_NEVER:
        return false;
      case ReflectionMode.REFLECT_LOW_MEDIUM_HIGH:
        return true;
      case ReflectionMode.REFLECT_MEDIUM_AND_HIGH:
        // Carbon: "we have either medium, high or highest settings".
        return eveReflectionSetting !== ReflectionSetting.REFLECTION_SETTING_LOW;
      case ReflectionMode.REFLECT_HIGH:
        return eveReflectionSetting === ReflectionSetting.REFLECTION_SETTING_HIGH ||
          eveReflectionSetting === ReflectionSetting.REFLECTION_SETTING_ULTRA;
      default:
        return false;
    }
  }
}

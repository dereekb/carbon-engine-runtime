// Source: trinity/trinity/Tr2LightManager.h:35-49
// Source: trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:32-37, 61
import { blue, EnumRegistrationType } from "#blue";

/**
 * Carbon's `LightingQuality` (Tr2LightManager.h:35-40): the lighting quality the
 * light manager runs at. The lights filter on it (Tr2Light.cpp:124;
 * EveSmartLightPointLight.cpp:74) and the space-scene render driver sets it
 * (EveSpaceSceneRenderDriver.cpp:925).
 */
export const LightingQuality = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2
};

// BLUE_REGISTER_ENUM_EX( "LightingQuality", LightingQuality, LightingQualityChooser, ENUM_REG_ENUM_OBJECT_ON_MODULE )
// (EveSpaceSceneRenderDriver_Blue.cpp:32-37, 61).
blue.enums.Create("trinity.LightingQuality", LightingQuality, {
  exposedName: "LightingQuality",
  exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "Low", value: LightingQuality.LOW, description: "" },
    { name: "Medium", value: LightingQuality.MEDIUM, description: "" },
    { name: "High", value: LightingQuality.HIGH, description: "" }
  ]
});

/**
 * Carbon's `ReflectionQuality` (Tr2LightManager.h:42-49): the reflection
 * quality the light manager runs at, which a light's reflection tag filters on
 * (Tr2LightManager.cpp:427-431). Carbon neither registers it nor gives it a
 * chooser; only Tr2Light's ReflectionQualityFilter names its values.
 */
export const ReflectionQuality = {
  OFF: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  ULTRA: 4
};

// Carbon neither registers this nor gives it a chooser.
blue.enums.Create("trinity.ReflectionQuality", ReflectionQuality);

import { blueEnums, EnumRegistrationType } from "../enums/CjsBlueEnumRegistry.js";
export { Tr2DxtCompressionFormat, Tr2DxtCompressionSquishQuality, COMPRESS_SQUISH_QUALITY_DEFAULT } from "./dxtCompression.js";
// Source: trinity/trinity/Resources/Tr2LodResource.h

/**
 * Shared Trinity level-of-detail values.
 */
export const Tr2Lod = {
    TR2_LOD_UNSPECIFIED: -1,
    TR2_LOD_LOW: 0,
    TR2_LOD_MEDIUM: 1,
    TR2_LOD_HIGH: 2,
    TR2_LOD_ULTRA: 3,
    TR2_LOD_COUNT: 4
};

// Source: trinity/trinity/Curves/Tr2CurveScalar.h:9-35

/**
 * Shared Trinity curve key interpolation values.
 */
export const Tr2CurveInterpolation = {
    CONSTANT: 0,
    LINEAR: 1,
    HERMITE: 2
};

/**
 * Shared Trinity curve key tangent types.
 */
export const Tr2CurveTangentType = {
    AUTO_CLAMP: 0,
    AUTO: 1,
    FREE_JOINED: 2,
    FREE_SPLIT: 3
};

// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h:66-70

/**
 * How a space object child was created: in space or by the SOF (EveSpaceObjectChild::Origin).
 */
export const Origin = {
    SPACE: 0,
    SOF: 1
};


// Source: every TRI_REGISTER_SETTING in trinity (TriSettingsRegistrar.h:13-14),
// 70 names; emulateDriverReset is registered by both TriDevice11 and TriDevice12.

/**
 * The names Carbon registers engine settings under: `be.setting` takes only these, `meta.setting` none of them
 * (lint:setting-names).
 */
export const TriSettingNames = Object.freeze([
    "alphaCutoutShadowsEnabled",
    "bindlessRenderingEnabled",
    "buildDecalBuffers",
    "controllerFunctionOverrideEnabled",
    "controllerServerTime",
    "controllerShipMaxSpeed",
    "controllerShipSpeed",
    "cpuMaxParticleCount",
    "debugBoneLabelFont",
    "debugLODShader",
    "dynamicExposureQualityRequirement",
    "ellipseRibbonEffectPath",
    "emulateDriverReset",
    "enableMetalCounters",
    "enablePostProcessDebugging",
    "eveAudioOcclusionLodFallback",
    "eveIsAudioOcclusionGeometryEnabled",
    "eveIsSpaceObjectResourceUnloadingEnabled",
    "eveReflectionSetting",
    "eveSpaceObjectImpactEffectEnabled",
    "eveSpaceObjectResourceUnloadingTimeThreshold",
    "eveSpaceObjectTrailsEnabled",
    "eveSpaceObjectTrailsMaxLength",
    "eveSpaceObjectTrailsMaxLengthFade",
    "eveSpaceObjectTrailsMinLength",
    "eveSpaceObjectTrailsMinLengthFade",
    "eveSpaceSceneDefaultReflectionIntensity",
    "eveSpaceSceneDynamicLighting",
    "eveSpaceSceneGammaBrightness",
    "eveSpaceSceneHighDetailThreshold",
    "eveSpaceSceneLODFactor",
    "eveSpaceSceneLowDetailThreshold",
    "eveSpaceSceneLowUpdateRate",
    "eveSpaceSceneMediumDetailThreshold",
    "eveSpaceSceneMediumUpdateRate",
    "eveSpaceSceneVisibilityThreshold",
    "expressionCurveFakeRandom",
    "fixFullscreenBehaviorForOldWindows",
    "forceAnisotropy",
    "frameGenDebugView",
    "frustumCullingDisabled",
    "gatherPipelineStatistics",
    "gdrEnabled",
    "generateMipsOnTextureLoad",
    "grannyDeprecationLevel",
    "imageWarnLoadTime",
    "lensflaresInReflections",
    "maxParticleCountCap",
    "newBloom",
    "newUpscalersEnabled",
    "postprocessDofEnabled",
    "preloadTextureToDeviceOnPrepare",
    "primitiveDistanceScaleMultiplier",
    "raytracingEnabled",
    "scaleLightBrightnessByRadiusDefault",
    "secondaryLightingRadiusCutoffFactor",
    "skinnedHighMediumMargin",
    "skinnedLowDetailThreshold",
    "skinnedMediumDetailThreshold",
    "skinnedMediumLowMargin",
    "streamlineAppID",
    "textureLoadRequests",
    "textureLodChanges",
    "textureLodCpuBudget",
    "textureLodGpuBudget",
    "textureLodSimulateDiskLatency",
    "unloadLODMaxFrametime",
    "upscalingDebugView",
    "useDynamicLightsShadows",
    "volumetricTrailPath"
]);

// Definition-site Blue registration preserves Carbon chooser order and exposure.
// No native chooser or BLUE_REGISTER_ENUM was found for Tr2Lod in Trinity.
// Register its declared identifiers without inventing Python exposure metadata.
// Source: trinity/trinity/Resources/Tr2LodResource.h
blueEnums.Create("trinity.Tr2Lod", Tr2Lod);

// Registered as Carbon registers them (Tr2CurveScalar_Blue.cpp:9-35, :56-57).
blueEnums.Create("trinity.Tr2CurveInterpolation", Tr2CurveInterpolation, {
    exposedName: "Tr2CurveInterpolation", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
    chooser: [
        { name: "CONSTANT", value: Tr2CurveInterpolation.CONSTANT, description: "Performs a constant interpolation" },
        { name: "LINEAR", value: Tr2CurveInterpolation.LINEAR, description: "Performs a linear interpolation" },
        { name: "HERMITE", value: Tr2CurveInterpolation.HERMITE, description: "Performs a hermite interpolation" }
    ]
});

blueEnums.Create("trinity.Tr2CurveTangentType", Tr2CurveTangentType, {
    exposedName: "Tr2CurveTangentType", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
    chooser: [
        { name: "AUTO_CLAMP", value: Tr2CurveTangentType.AUTO_CLAMP, description: "Automatically adjust tangents clamping overshoots" },
        { name: "AUTO", value: Tr2CurveTangentType.AUTO, description: "Automatically adjust tangents" },
        { name: "FREE_JOINED", value: Tr2CurveTangentType.FREE_JOINED, description: "Manually adjusted unified tangents" },
        { name: "FREE_SPLIT", value: Tr2CurveTangentType.FREE_SPLIT, description: "Manually adjusted broken tangents" }
    ]
});

// Registered as Carbon registers it (EveChildContainer_Blue.cpp:7-12).
// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h
blueEnums.Create("trinity.EveSpaceObjectChild.Origin", Origin, {
    exposedName: "EveSpaceObjectChildOrigin", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
    chooser: [
        { name: "SPACE", value: Origin.SPACE, description: "Origin in Space" },
        { name: "SOF", value: Origin.SOF, description: "Origin in SOF" }
    ]
});

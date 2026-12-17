import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";

// The migrated declarations: these borrowed targets keep their native pointer type and independent row ownership.
const DECLARATIONS = [
  [ "sof/EveSOFDNA.js", "EveSOFDNA", ["dataMgr"] ],
  [ "trinity/core/Tr2AtlasTexture.js", "Tr2AtlasTexture", ["atlas"] ],
  [ "trinity/eve/EveUpdateContext.js", "EveUpdateContext", ["dataTextureManager", "gpuParticleSystem", "ballpark"] ],
  [ "trinity/shader/Tr2EffectStateManager.js", "Tr2EffectStateManager", ["renderContext"] ],
  [ "trinity/shader/parameter/Tr2GeometryBufferParameter.js", "Tr2GeometryBufferParameter", ["gpuBuffer"] ],
  [ "trinity/resources/geometry/TriGeometryResLodData.js", "TriGeometryResLodData", ["mesh"] ],
  [ "trinity/renderJob/step/Tr2StepExecuteRenderNode.js", "Tr2StepExecuteRenderNode", ["destinationTarget"] ],
  [ "trinity/renderJob/step/TriStepCopyRenderTarget.js", "TriStepCopyRenderTarget", ["Destination", "Source", "sourceViewport", "destinationViewport"] ],
  [ "trinity/renderJob/step/TriStepGenerateMipMaps.js", "TriStepGenerateMipMaps", ["renderTarget"] ],
  [ "trinity/renderJob/step/TriStepPresentSwapChain.js", "TriStepPresentSwapChain", ["swapChain"] ],
  [ "trinity/renderJob/step/TriStepPushDepthStencil.js", "TriStepPushDepthStencil", ["depthStencil"] ],
  [ "trinity/renderJob/step/TriStepPushRenderTarget.js", "TriStepPushRenderTarget", ["renderTarget"] ],
  [ "trinity/renderJob/step/TriStepRenderEffect.js", "TriStepRenderEffect", ["shaderBuffer", "effect"] ],
  [ "trinity/renderJob/step/TriStepRenderSceneDebug.js", "TriStepRenderSceneDebug", ["scene"] ],
  [ "trinity/renderJob/step/TriStepRenderTexture.js", "TriStepRenderTexture", ["texture"] ],
  [ "trinity/renderJob/step/TriStepResolve.js", "TriStepResolve", ["source", "destination"] ],
  [ "trinity/renderJob/step/TriStepRunComputeShader.js", "TriStepRunComputeShader", ["effect"] ],
  [ "trinity/renderJob/step/TriStepSetDebugRenderer.js", "TriStepSetDebugRenderer", ["renderer"] ],
  [ "trinity/renderJob/step/TriStepSetDepthStencil.js", "TriStepSetDepthStencil", ["depthStencil"] ],
  [ "trinity/renderJob/step/TriStepSetRenderTarget.js", "TriStepSetRenderTarget", ["renderTarget"] ],
  [ "trinity/renderJob/step/TriStepSetVisualizationMode.js", "TriStepSetVisualizationMode", ["object"] ],
  [ "trinity/renderJob/step/TriStepUpdate.js", "TriStepUpdate", ["object"] ],
  [ "trinity/eve/camera/EveCamera.js", "EveCamera", ["errorHandler", "audio2Listener", "interest", "parent"] ],
  [ "trinity/eve/child/EveChildBulletStorm.js", "EveChildBulletStorm", ["sourceObject"] ],
  [ "trinity/eve/child/EveChildContainer.js", "EveChildContainer", ["animationOwner"] ],
  [ "trinity/eve/child/EveChildLink.js", "EveChildLink", ["target"] ],
  [ "trinity/eve/child/EveChildMesh.js", "EveChildMesh", ["armorDamageShader"] ],
  [ "trinity/eve/instancedMeshManager/EveInstancedMeshManagerDataHandle.js", "EveInstancedMeshManagerDataHandle", ["owner"] ],
  [ "trinity/eve/instancedMeshManager/EveInstancedMeshManagerMeshGroup.js", "EveInstancedMeshManagerMeshGroup", ["handle"] ],
  [ "trinity/eve/instancedMeshManager/EveInstancedMeshManagerSphereGroup.js", "EveInstancedMeshManagerSphereGroup", ["handle"] ],
  [ "trinity/eve/scene/EveSpaceScene.js", "EveSpaceScene", ["debugRenderer", "quadRenderer"] ],
  [ "trinity/eve/scene/EveSpaceSceneRenderDriver.js", "EveSpaceSceneRenderDriver", ["projection"] ],
  [ "trinity/eve/spaceObject/EveMissile.js", "EveMissile", ["target"] ],
  [ "trinity/eve/ui/EveSprite2dBracketRenderer.js", "EveSprite2dBracketRenderer", ["iconAtlas"] ],
  [ "trinity/eve/virtualCamera/transition/EveVirtualCameraTransitionBase.js", "EveVirtualCameraTransitionBase", ["sourceCamera", "targetCamera"] ],
  [ "trinity/eve/ui/tacticalOverlay/EveTacticalTrails.js", "EveTacticalTrails", ["egoBall"] ],
  [ "trinity/eve/renderable/stretch/EveLocalPositionCurve.js", "EveLocalPositionCurve", ["parentRotationCurve"] ],
  [ "trinity/eve/renderable/stretch/EveStretch3.js", "EveStretch3", ["sourceSpaceObject", "destSpaceObject"] ],
  [ "trinity/eve/effect/lensflare/EveLensflare.js", "EveLensflare", ["translationCurve"] ],
  [ "trinity/eve/effect/multiEffect/EveMultiEffectParameter.js", "EveMultiEffectParameter", ["object"] ],
  [ "trinity/eve/attachment/banner/EveBannerSet.js", "EveBannerSet", ["primaryTextureParameter"] ],
  [ "trinity/eve/attachment/plane/EvePlaneSet.js", "EvePlaneSet", ["imageMapParameter", "layerMap1Parameter", "layerMap2Parameter", "maskMapParameter"] ],
  [ "trinity/curves/curve/Tr2BoneMatrixCurve.js", "Tr2BoneMatrixCurve", ["skinnedObject"] ],
  [ "trinity/core/binding/Tr2ExternalParameter.js", "Tr2ExternalParameter", ["destinationObject"] ],
  [ "trinity/core/binding/TriValueBinding.js", "TriValueBinding", ["_sourceObject", "sourceObject", "_destinationObject", "destinationObject"] ],
  [ "trinity/core/device/TriDevice.js", "TriDevice", ["scene"] ],
  [ "trinity/core/scene/Tr2PrimitiveScene.js", "Tr2PrimitiveScene", ["manipulator"] ],
  [ "trinity/controllers/expression/Tr2BindingPoint.js", "Tr2BindingPoint", ["object"] ],
  [ "character/avatar/compose/CjsAvatarTattooBake.js", "CjsAvatarTattooBake", ["model"] ],
  [ "blue/services/BlueObjectProxy.js", "BlueObjectProxy", ["builder"] ],
  [ "audio/trinity/audio/AudEventCurve.js", "AudEventCurve", ["audioEmitter"] ],
  [ "audio/trinity/audio/AudGameObjResource.js", "AudGameObjResource", ["parentBall"] ],
  [ "audio/trinity/audio/AudManager.js", "AudManager", ["log", "settings", "obstructionQuery"] ]
];
const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

test("migrated non-owning declarations retain all native pointer rows", async () =>
{
  for (const [path, name, keys] of DECLARATIONS)
  {
    const module = await import("../../npm/dist/" + path);
    const rows = ClassInfo.findNearest(module[name]).GetAllObjectMembers(ALL);
    for (const key of keys)
    {
      const found = rows.filter(row => row.key === key);
      assert.ok(found.length, `${name}.${key} has rows`);
      for (const row of found)
      {
        assert.equal(row.notOwned, true, `${name}.${key} ownership`);
        assert.equal(row.edgeKind, "ref", `${name}.${key} edge`);
        assert.equal(row.type, VARTYPE.IROOTPTR, `${name}.${key} native type`);
      }
    }
  }
});

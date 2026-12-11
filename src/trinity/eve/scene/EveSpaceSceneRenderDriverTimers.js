// Source: trinity/trinity/Eve/EveSpaceSceneRenderDriver.h:156-169 (trinity 2387352d)
import { meta, type } from "#schema";
import { Tr2ProfileTimer } from "../../core/Tr2ProfileTimer.js";

/**
 * Carbon's unnamed struct behind EveSpaceSceneRenderDriver::m_timers
 * (private, h:156-169 at trinity 2387352d, the revision the driver follows):
 * one Tr2ProfileTimer per section of the frame, held by value. The struct has
 * no type name in Carbon, so the class is named after its owner and the
 * member, and its `carbon:` names the member it types.
 *
 * Execute times each section with TimeSection (EveSpaceSceneRenderDriver.cpp:74-116
 * at 2387352d; `EveSpaceSceneRenderDriver._TimeSection`): under the root timer's
 * name, with its capture flags. Render3dUI is not ported, so `ui3d` is never
 * timed. Carbon 8122108a moves the sections into per-view timers; they move
 * with the driver when it is ported to that revision.
 */
@meta.define({ name: "EveSpaceSceneRenderDriverTimers", carbon: "EveSpaceSceneRenderDriver::m_timers" })
export class EveSpaceSceneRenderDriverTimers
{

  /** update (h:158): the "Update" section (cpp:480). */
  @type.object.embed("Tr2ProfileTimer")
  update = new Tr2ProfileTimer();

  /** beginRender (h:159): the "BeginRender" section (cpp:490). */
  @type.object.embed("Tr2ProfileTimer")
  beginRender = new Tr2ProfileTimer();

  /** endRender (h:160): the "EndRender" section (cpp:610). */
  @type.object.embed("Tr2ProfileTimer")
  endRender = new Tr2ProfileTimer();

  /** postProcess (h:161): the "PostProcess" section (cpp:623). */
  @type.object.embed("Tr2ProfileTimer")
  postProcess = new Tr2ProfileTimer();

  /** ui3d (h:162): the "Render3dUI" section (cpp:628). */
  @type.object.embed("Tr2ProfileTimer")
  ui3d = new Tr2ProfileTimer();

  /** background (h:163): the "BackgroundPass" section (cpp:520). */
  @type.object.embed("Tr2ProfileTimer")
  background = new Tr2ProfileTimer();

  /** depthPass (h:164): the "DepthPass" section (cpp:534). */
  @type.object.embed("Tr2ProfileTimer")
  depthPass = new Tr2ProfileTimer();

  /** mainPass (h:165): the "MainPass" section (cpp:570). */
  @type.object.embed("Tr2ProfileTimer")
  mainPass = new Tr2ProfileTimer();

  /** reflections (h:166): the "RenderReflections" section (cpp:508). */
  @type.object.embed("Tr2ProfileTimer")
  reflections = new Tr2ProfileTimer();

  /** shadows (h:167): the "Shadows" section (cpp:546). */
  @type.object.embed("Tr2ProfileTimer")
  shadows = new Tr2ProfileTimer();

  /** ssao (h:168): the "SSAO" section (cpp:549). */
  @type.object.embed("Tr2ProfileTimer")
  ssao = new Tr2ProfileTimer();
}

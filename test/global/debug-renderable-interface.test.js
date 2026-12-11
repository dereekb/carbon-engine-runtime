import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ITr2DebugRenderable } from "@carbonenginejs/runtime/blue";
import { ITr2DebugRenderer2 } from "@carbonenginejs/runtime/blue";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js"; // BlueClasses.initialize sets BeClasses.
import { vec3 } from "@carbonenginejs/runtime/math/vec3";
import { vec4 } from "@carbonenginejs/runtime/math/vec4";
import { ITr2DebugRenderable as DirectDebugRenderable } from "../../npm/dist/blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 as DirectDebugRenderer } from "../../npm/dist/blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../npm/dist/blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../npm/dist/blue/interfaces/Tr2DebugObjectReference.js";
import { exposedInterfacesOf } from "../support/exposedInterfacesOf.js";
import { MarkerTag } from "../support/markerTags.js";

const exposedInterfaces = exposedInterfacesOf(ClassInfo);
const { memberRows, propertyRows } = classRows(ClassInfo);

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

test("ITr2DebugRenderable has one registered identity and its two native abstract methods", () =>
{
  assert.equal(ITr2DebugRenderable, DirectDebugRenderable);
  assert.equal(getRegisteredClassName(ITr2DebugRenderable), "ITr2DebugRenderable");
  assert.equal(getRegisteredConstructor("ITr2DebugRenderable"), ITr2DebugRenderable);
  for (const method of ["GetDebugOptions", "RenderDebugInfo"])
  {
    assert.equal(MarkerTag("ITr2DebugRenderable", method), "abstract");
  }
  assert.deepEqual(memberRows(ITr2DebugRenderable), []);
  assert.deepEqual(propertyRows(ITr2DebugRenderable), []);
  assert.deepEqual(Object.getOwnPropertyNames(ITr2DebugRenderable.prototype), [
    "constructor", "GetDebugOptions", "RenderDebugInfo"
  ]);
  assert.equal(Object.getPrototypeOf(ITr2DebugRenderable.prototype), ExposureRoot.prototype);
  // An interface has no exposure block (BLUE_INTERFACE), so no table; its IID reaches a query only through an
  // implementer's MAP_INTERFACE (BlueExposureMacros.h:171-175).
  assert.deepEqual(Array.from(exposedInterfaces(ITr2DebugRenderable)), []);
});

test("ITr2DebugRenderable requires both concrete debug operations", () =>
{
  class MissingDebugRenderable extends ITr2DebugRenderable {}
  for (const renderable of [new ITr2DebugRenderable(), new MissingDebugRenderable()])
  {
    assert.throws(() => renderable.GetDebugOptions(new Set()), /ITr2DebugRenderable\.GetDebugOptions\(options\) must be implemented/u);
    assert.throws(() => renderable.RenderDebugInfo({}), /ITr2DebugRenderable\.RenderDebugInfo\(renderer\) must be implemented/u);
  }
});

test("the shared debug contract imports without Trinity, audio, model or device startup", () =>
{
  const guard = String.raw`
    export async function load(url, context, nextLoad)
    {
      if (/\/(?:src|dist)\/(?:audio|character|trinity|trinityal|sof)\//.test(url)
        || /\/(?:src|dist)\/global\/model\/(?!graph\/)/.test(url))
      {
        throw new Error("Shared debug contract import reached a domain or model: " + url);
      }
      return nextLoad(url, context);
    }
  `;
  const probe = spawnSync(process.execPath, [
    ...process.execArgv,
    "--experimental-loader", `data:text/javascript,${encodeURIComponent(guard)}`,
    "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      for (const name of ["document", "window", "navigator", "AudioContext", "webkitAudioContext", "Worker"])
      {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() { throw new Error("Shared debug contract import touched " + name); }
        });
      }
      for (const name of ["fetch", "setTimeout", "setInterval", "requestAnimationFrame"])
      {
        globalThis[name] = () => { throw new Error("Shared debug contract import started " + name); };
      }
      const { ITr2DebugRenderable, ITr2DebugRenderer2 } = await import("@carbonenginejs/runtime/blue");
      const { blue: probeBlue } = await import("@carbonenginejs/runtime/blue");
      assert.equal(probeBlue.classes.GetClassRegistration("ITr2DebugRenderable")?.type ?? null, ITr2DebugRenderable);
      assert.equal(probeBlue.classes.GetClassRegistration("ITr2DebugRenderer2")?.type ?? null, ITr2DebugRenderer2);
    `
  ], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    encoding: "utf8"
  });
  assert.equal(probe.status, 0, probe.stderr || probe.stdout);
});

test("ITr2DebugRenderer2 declares every unique native operation as an abstract obligation", () =>
{
  const methods = [
    "HasOption", "IsSelected__Root", "IsSelected__Reference", "DrawLine",
    "DrawTriangle__VertexNormals", "DrawTriangle__FaceNormal",
    "DrawBox__MinMax", "DrawBox__Transform",
    "DrawSphere__Sphere", "DrawSphere__CenterRadius", "DrawSphere__Transform",
    "DrawSphere__TransformRadius", "DrawSphere__TransformCenterRadius",
    "DrawCylinder__TransformHeight", "DrawCylinder__Caps", "DrawCylinder__TransformCaps",
    "DrawCone__TransformRadius", "DrawCone__BaseFocal", "DrawCone__TransformAngle",
    "DrawCapsule__TransformHeight", "DrawCapsule__Caps",
    "DrawArrow", "DrawDoubleArrow", "DrawSphereArrow", "DrawAxis", "DrawExtrusionShape",
    "DrawText", "GetColorForOption", "SetColorForOption", "DrawAudioSpeaker"
  ];
  assert.equal(ITr2DebugRenderer2, DirectDebugRenderer);
  assert.equal(getRegisteredConstructor("ITr2DebugRenderer2"), ITr2DebugRenderer2);
  assert.deepEqual(Object.getOwnPropertyNames(ITr2DebugRenderer2.prototype), ["constructor", ...methods]);
  assert.equal(Object.getPrototypeOf(ITr2DebugRenderer2.prototype), ExposureRoot.prototype);
  assert.deepEqual(memberRows(ITr2DebugRenderer2), []);
  assert.deepEqual(propertyRows(ITr2DebugRenderer2), []);
  // An interface has no exposure block (BLUE_INTERFACE), so no table; its IID reaches a query only through an
  // implementer's MAP_INTERFACE (BlueExposureMacros.h:171-175).
  assert.deepEqual(Array.from(exposedInterfaces(ITr2DebugRenderer2)), []);
  class MissingRenderer extends ITr2DebugRenderer2 {}
  for (const renderer of [new ITr2DebugRenderer2(), new MissingRenderer()])
  {
    for (const method of methods)
    {
      assert.equal(MarkerTag("ITr2DebugRenderer2", method), "abstract");
      assert.throws(() => renderer[method](), new RegExp(`ITr2DebugRenderer2\\.${method}\\(.*\\) must be implemented`, "u"));
    }
  }
});

test("Tr2DebugColor factories build Carbon's four words", () =>
{
  const fromWord = Tr2DebugColor.create__Uint32(0x80102030);
  assert.equal(fromWord.color, 0x80102030);
  assert.equal(fromWord.zFailColor, 0);
  // Each RGB channel gains 0.7f and clamps at one, all in float32; alpha stays.
  assert.equal(fromWord.colorSelected, 0x80c3d3e3);
  assert.equal(fromWord.zFailColorSelected, 0);

  const pair = Tr2DebugColor.create__Uint32ZFail(0xff000000, 0xffffffff);
  assert.equal(pair.colorSelected, 0xffb3b3b3);
  assert.equal(pair.zFailColorSelected, 0xffffffff);

  const fromColor = Tr2DebugColor.create__Color(vec4.fromValues(1, 0, 0, 1));
  assert.equal(fromColor.color, 0xffff0000);

  const explicit = Tr2DebugColor.create__ColorZFailSelected(
    vec4.fromValues(1, 0, 0, 1), vec4.fromValues(0, 1, 0, 1), vec4.fromValues(0, 0, 1, 1), vec4.fromValues(0, 0, 0, 0));
  assert.deepEqual([explicit.color, explicit.zFailColor, explicit.colorSelected, explicit.zFailColorSelected],
    [0xffff0000, 0xff00ff00, 0xff0000ff, 0]);
});

test("Tr2DebugObjectReference compares object and area as Carbon's operators do", () =>
{
  const object = {};
  const whole = Tr2DebugObjectReference.create__Object(object);
  const area = Tr2DebugObjectReference.create__ObjectArea(object, 3);
  assert.equal(whole.area, 0);
  assert.equal(whole.IsValid(), true);
  assert.equal(new Tr2DebugObjectReference().IsValid(), false);
  assert.equal(whole.Equals(Tr2DebugObjectReference.create__Object(object)), true);
  assert.equal(whole.NotEquals(area), true);
  assert.equal(getRegisteredClassName(Tr2DebugColor), "Tr2DebugColor");
  assert.equal(getRegisteredClassName(Tr2DebugObjectReference), "Tr2DebugObjectReference");
});

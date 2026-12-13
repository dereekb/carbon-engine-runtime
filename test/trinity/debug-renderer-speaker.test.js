// DrawAudioSpeaker passes four cone normals to DrawExtrusionShape, which reads two per edge of the four-point profile,
// six in all (Tr2DebugRenderer.cpp:987-989, 708-709; Carbon known defect CE-326). Carbon reads past the array and
// draws on; ours draws the Lit cone with zeros for the two normals that are not there.
import assert from "node:assert/strict";
import test from "node:test";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { Tr2DebugRenderer } from "../../npm/dist/trinity/core/line/Tr2DebugRenderer.js";
import { Tr2DebugColor } from "../../npm/dist/blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../npm/dist/blue/interfaces/Tr2DebugObjectReference.js";
import { ITr2DebugRenderer2 } from "../../npm/dist/blue/interfaces/ITr2DebugRenderer2.js";

const { Lit, Solid } = ITr2DebugRenderer2.Effect;

function speaker(effect, segments)
{
  const renderer = new Tr2DebugRenderer();
  renderer.DrawAudioSpeaker(Tr2DebugObjectReference.create__Object({}), mat4.create(), 2, segments, effect, Tr2DebugColor.create__Uint32(0xffffffff));
  return renderer;
}

test("DrawAudioSpeaker draws its Lit cone, with zero normals on the edge Carbon reads past the array for (CE-326)", () =>
{
  const segments = 12;
  const lit = speaker(Lit, segments);

  assert.equal(lit._triangles.length, speaker(Solid, segments)._triangles.length, "the Lit cone has the Solid cone's triangles");
  const zero = lit._triangles.filter(vertex => vertex.normal[0] === 0 && vertex.normal[1] === 0 && vertex.normal[2] === 0);
  // The profile's third edge: two triangles of three vertices for each segment.
  assert.equal(zero.length, segments * 6);
  assert.ok(lit._lines.length > 0, "the sound-wave arcs are drawn after the cone");
});

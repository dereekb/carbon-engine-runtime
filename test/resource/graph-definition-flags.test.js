import assert from "node:assert/strict";
import test from "node:test";
import "../../npm/dist/blue/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../npm/dist/global/blueexposure/ClassInfoCompile.js";

class Parent {}
class Face {}
class Chained {}
class Thing extends Parent
{
  readable = 1;
  only = 2;
  load = 3;
  noted = 4;
  mask = 5;
  live = null;
}

meta.define(Parent, { name: "GraphFlagsParent", members: [] });
meta.define(Face, { name: "GraphFlagsFace", members: [] });
meta.define(Chained, { name: "GraphFlagsChained", members: [] });
for (const key of [ "readable", "only", "load", "noted", "mask" ]) meta.decorateField(Thing, key, type.int32);
meta.decorateField(Thing, "live", type.resource());
meta.define(Thing, { name: "GraphFlagsThing", inherit: [ Face ], chainTo: Chained, members: [
  [ be.ATTR, "readable", be.READ ],
  [ be.ATTR, "only", be.PERSISTONLY ],
  [ be.ATTR, "load", be.RPERSIST ],
  [ be.ATTR, "noted", be.READ | be.WRITE | be.PERSIST | be.NOTIFY ],
  [ be.ATTR, "mask", be.READWRITE | be.FLAGS ],
  [ be.ATTR, "live", be.READ ]
] });

// Nothing here defines a class to the graph: each define above did, the bases before the class that names them.
const info = ClassInfo.exposeToBlue(Thing);
const flagsOf = name => info.GetEntry(name, ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS).editFlags;

test("a member's flags are Carbon's EDITFLAGS, its one flag word", () =>
{
  assert.equal(flagsOf("readable"), EDITFLAGS.READ);
  assert.equal(flagsOf("only"), EDITFLAGS.PERSISTONLY);
  assert.equal(flagsOf("load"), EDITFLAGS.RPERSIST);
  assert.equal(flagsOf("noted"), EDITFLAGS.READWRITE | EDITFLAGS.PERSIST | EDITFLAGS.NOTIFY);
  assert.equal(flagsOf("mask"), EDITFLAGS.READWRITE | EDITFLAGS.FLAGS);
  assert.equal(flagsOf("live"), EDITFLAGS.READ, "a resource is a row without PERSIST");
});

test("the base list and the exposure chain are separate facts", () =>
{
  const info = ClassInfo.exposeToBlue(Thing);
  assert.deepEqual([ Object.getPrototypeOf(Thing), ...info.baseList ], [ Parent, Face ]);
  assert.equal(info.parentClassInfo, ClassInfo.exposeToBlue(Chained));
  assert.deepEqual(ClassInfoCompile.getExposureChain(ClassInfo.exposeToBlue(Thing)), [ ClassInfo.exposeToBlue(Thing), ClassInfo.exposeToBlue(Chained) ],
    "member lookup follows the chain, never the base list");
});

import assert from "node:assert/strict";
import test from "node:test";
import * as trinity from "../../npm/dist/trinity/index.js";
import * as shader from "../../npm/dist/trinity/shader/index.js";
import * as core from "../../npm/dist/trinity/core/index.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";

test("dropped material classes are neither exported nor registered by Trinity", () =>
{
  const names = [ "Tr2MaterialRes", "Tr2MaterialMesh", "Tr2MaterialArea", "Tr2MaterialParameterStore" ];
  const actual = names.map(name => ({
    name,
    trinity: Object.hasOwn(trinity, name),
    shader: Object.hasOwn(shader, name),
    core: Object.hasOwn(core, name),
    registered: BeClasses.GetClassRegistration(name) !== null
  }));
  assert.deepEqual(actual, names.map(name => ({ name, trinity: false, shader: false, core: false, registered: false })));
});

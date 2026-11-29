import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { CjsCharacterDataListForm } from "../../npm/dist/character/avatar/data/CjsCharacterDataListForm.js";
import { CjsCharacterDataListFormPositional } from "../../npm/dist/character/avatar/data/CjsCharacterDataListFormPositional.js";
import { CjsCharacterDataListFormRecords } from "../../npm/dist/character/avatar/data/CjsCharacterDataListFormRecords.js";
import { CjsCharacterLibraryConfiguration } from "../../npm/dist/character/avatar/data/CjsCharacterLibraryConfiguration.js";
import { CjsCharacterObjectBuilder } from "../../npm/dist/character/formats/CjsCharacterObjectBuilder.js";
// The shipped configuration validates every character source class, as the public builder entry does.
import "../../npm/dist/character/index.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";

// The base declares rows, so it has its table (IRoot, then the class: BlueExposureMacrosPython.h:39-42), and each form
// reaches it through EXPOSURE_CHAINTO, as QueryThisInterface walks mParentClassInfo (BlueClasses.cpp:376-400).
test("real character list forms map the base they chain to, so QI admits both forms", () =>
{
  class Root { forms = []; }
  const base = ClassInfo.exposeToBlue(CjsCharacterDataListForm);
  assert.deepEqual([...base.compiled.interfaces], [ "IRoot", "CjsCharacterDataListForm" ]);
  const root = new Root();
  for (const Type of [ CjsCharacterDataListFormPositional, CjsCharacterDataListFormRecords ])
  {
    const info = ClassInfo.exposeToBlue(Type), value = new Type();
    assert.equal(info.parentClassInfo, base);
    assert.equal(info.compiled.interfaces.has(base.classId), true);
    assert.equal(new BlueClasses().QueryThisInterface(value, CjsCharacterDataListForm, Type, BlueClasses.BLUEQIOPT.BEQI_SILENT), value);
    root.forms.push(value);
  }
  meta.decorateField(Root, "forms", type.object.embed.array(CjsCharacterDataListForm));
  meta.define({
    name: "CharacterListFormGraphRoot",
    members: [
      [ meta.ATTR, "forms", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const selection = CjsGraph.compileSelection({ matchClass: info => root.forms.some(value => value.constructor === info.ctor) });
  assert.equal(CjsGraph.traverse(root, () => {}), 3);
  assert.deepEqual(Select(root, selection), root.forms);
  assert.deepEqual(Full(root, selection), root.forms);
});

test("shipped character configuration constructs both forms and full/pruned selection agrees", () =>
{
  const config = CjsCharacterLibraryConfiguration.shippedGeneric();
  const forms = config.sourceListForms;
  assert.ok(forms.some(form => form.constructor === CjsCharacterDataListFormPositional));
  assert.ok(forms.some(form => form.constructor === CjsCharacterDataListFormRecords));
  const selection = CjsGraph.compileSelection({ matchClass: info => info.ctor === CjsCharacterDataListFormPositional || info.ctor === CjsCharacterDataListFormRecords });
  assert.deepEqual(Select(config, selection), forms);
  assert.deepEqual(Full(config, selection), forms);
});

test("the character builder reads a configured tuple after constructing the polymorphic list-form defaults", () =>
{
  const builder = new CjsCharacterObjectBuilder("!!python/tuple [hair/example, v1, ink, [5, 6]]", "types", "res:/test/record-chain.type", CjsCharacterLibraryConfiguration);
  const record = builder.CreateObject();
  assert.deepEqual([ record.partPath, record.variation, record.colorVariant, Array.from(record.bloodlineIDs) ], [ "hair/example", "v1", "ink", [ 5, 6 ] ]);
});

/** The objects a plan matches, through select. */
function Select(root, selection)
{
  const found = [];
  CjsGraph.select(root, selection, object => { found.push(object); });
  return found;
}

/** The objects a plan matches, by a full traverse over the plan's edges and members: what select must equal. */
function Full(root, selection)
{
  const found = [];
  CjsGraph.traverse(root, (object, info) => { if (selection.matchClass(info)) found.push(object); }, selection);
  return found;
}

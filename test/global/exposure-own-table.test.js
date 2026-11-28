// A class's interface table is its own define's, and every typed member admits a value by QueryInterface against the
// member's interface (IRootReader.cpp:190-238; BlueClasses.cpp:376-400). A define with rows has IRoot and the class
// (BlueExposureMacrosPython.h:39-42); a name-only define has no table, so it is refused where an interface is required.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { type, meta } from "../../src/global/blueexposure/index.js";
import "../../src/blue/index.js";
import { BlueClasses } from "../../src/blue/exposure/BlueClasses.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { IRootReaderException } from "../../src/blue/format/IRootReaderException.js";
import { DictReader } from "../../src/blue/formats/graph/DictReader.js";
import { GraphReader } from "../../src/blue/formats/graph/GraphReader.js";

const url = path => new URL(path, import.meta.url);

/**
 * Loads the shipped class from its source, its decorators compiled, against this test's runtime copy.
 *
 * @returns {Promise<Function>} CjsCharacterDataNamedValue.
 */
async function loadNamedValue()
{
  const source = readFileSync(url("../../src/character/model/source/CjsCharacterDataNamedValue.js"), "utf8")
    .replace(`from "#schema"`, `from ${JSON.stringify(url("../../src/global/blueexposure/index.js").href)}`);
  const code = transformSync(source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).CjsCharacterDataNamedValue;
}

const CjsCharacterDataNamedValue = await loadNamedValue();

class NamedValueOwner { values = []; }
meta.decorateField(NamedValueOwner, "values", type.list("CjsCharacterDataNamedValue"));
meta.define({ name: "ExposureOwnTableNamedValueOwner", members: [
  [ meta.ATTR, "values", meta.READWRITE | meta.PERSIST ]
] })(NamedValueOwner);

class RequiredInterface {}
meta.define({ name: "ExposureOwnTableRequired" })(RequiredInterface);
class Implementer {}
meta.define({ name: "ExposureOwnTableImplementer", interfaces: [ RequiredInterface ] })(Implementer);
class NameOnly extends Implementer {}
meta.define("ExposureOwnTableNameOnly")(NameOnly);

class RequiringOwner { held = null; }
meta.decorateField(RequiringOwner, "held", type.object.ref("ExposureOwnTableRequired"));
meta.define({ name: "ExposureOwnTableRequiringOwner", members: [
  [ meta.ATTR, "held", meta.READWRITE | meta.PERSIST ]
] })(RequiringOwner);

test("CjsCharacterDataNamedValue's rows give it its table, so a type.list of it admits it by QueryInterface", () =>
{
  assert.deepEqual(ClassInfo.getData(CjsCharacterDataNamedValue).interfaceTable, [ "IRoot", "CjsCharacterDataNamedValue" ]);
  const value = new CjsCharacterDataNamedValue();
  assert.equal(new BlueClasses().QueryThisInterface(value, CjsCharacterDataNamedValue, CjsCharacterDataNamedValue, BlueClasses.BLUEQIOPT.BEQI_SILENT), value);

  const made = new DictReader().CreateObject({
    _type: "ExposureOwnTableNamedValueOwner",
    values: [ { _type: "CjsCharacterDataNamedValue", name: "a", value: "1" }, { _type: "CjsCharacterDataNamedValue", name: "a", value: "2" } ]
  });
  assert.deepEqual(made.values.map(item => [ item.constructor, item.name, item.value ]), [
    [ CjsCharacterDataNamedValue, "a", "1" ],
    [ CjsCharacterDataNamedValue, "a", "2" ]
  ]);
});

test("a name-only class is refused for a member typed as an interface it lacks, though its JavaScript parent maps it", () =>
{
  assert.deepEqual(ClassInfo.getData(NameOnly).interfaceTable, []);
  const accepted = new DictReader().CreateObject({ _type: "ExposureOwnTableRequiringOwner", held: { _type: "ExposureOwnTableImplementer" } });
  assert.equal(accepted.held.constructor, Implementer);
  assert.throws(
    () => new DictReader().CreateObject({ _type: "ExposureOwnTableRequiringOwner", held: { _type: "ExposureOwnTableNameOnly" } }),
    error => error instanceof IRootReaderException && /Incorrect type for member/u.test(error.message)
  );
  // A list item is checked against the item type, and a refused one is dropped, as BlueList_Impl::Append drops it
  // (BlueListUtil.h:592-602).
  // GraphReader, Red's values form, does the same (graph-plan: Graph is Red with JSON as its text form).
  for (const Reader of [ DictReader, GraphReader ])
  {
    const listed = new Reader().CreateObject({
      _type: "ExposureOwnTableNamedValueOwner",
      values: [ { _type: "ExposureOwnTableNameOnly" }, { _type: "CjsCharacterDataNamedValue", name: "kept" } ]
    });
    assert.deepEqual(listed.values.map(item => [ item.constructor, item.name ]), [ [ CjsCharacterDataNamedValue, "kept" ] ], Reader.name);
  }
  assert.throws(
    () => new GraphReader().CreateObject({ _type: "ExposureOwnTableRequiringOwner", held: { _type: "ExposureOwnTableNameOnly" } }),
    error => error instanceof IRootReaderException && /Incorrect type for member/u.test(error.message),
    "a member, unlike an item, fails the read"
  );
});

test("a class with no define of its own answers as its nearest declared ancestor", () =>
{
  class Undeclared extends Implementer {}
  assert.equal(ClassInfo.getData(Undeclared), null);
  const value = new Undeclared();
  assert.equal(new BlueClasses().QueryThisInterface(value, RequiredInterface, Undeclared, BlueClasses.BLUEQIOPT.BEQI_SILENT), value);
});

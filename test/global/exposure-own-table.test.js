// A class's interface table is its own define's, and every typed member admits a value by QueryInterface against the
// member's interface (IRootReader.cpp:190-238; BlueClasses.cpp:376-400). A define with rows has IRoot and the class
// (BlueExposureMacrosPython.h:39-42); a name-only define has no table, so it is refused where an interface is required.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import decoratorsPlugin from "@babel/plugin-proposal-decorators";
import { type, meta } from "../../npm/dist/global/blueexposure/index.js";
import "../../npm/dist/blue/index.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { IRootReaderException } from "../../npm/dist/blue/format/IRootReaderException.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";

const url = path => new URL(path, import.meta.url);

/**
 * Loads the shipped class from its source, its decorators compiled, against this test's runtime copy.
 *
 * @returns {Promise<Function>} CjsDataString.
 */
async function loadNamedValue()
{
  const source = readFileSync(url("../../src/global/data/CjsDataString.js"), "utf8")
    .replace(`from "#schema"`, `from ${JSON.stringify(url("../../npm/dist/global/blueexposure/index.js").href)}`)
    .replace(`from "../graph/ICjsGraphRoot.js"`, `from ${JSON.stringify(url("../../npm/dist/global/graph/ICjsGraphRoot.js").href)}`);
  const code = transformSync(source, { configFile: false, babelrc: false, plugins: [ [ decoratorsPlugin, { version: "2023-11" } ] ] }).code;
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).CjsDataString;
}

const CjsDataString = await loadNamedValue();

class NamedValueOwner { values = []; }
meta.decorateField(NamedValueOwner, "values", type.list("CjsDataString"));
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

test("CjsDataString's rows give it its table, so a type.list of it admits it by QueryInterface", () =>
{
  assert.deepEqual(ClassInfo.getData(CjsDataString).interfaceTable, [ "IRoot", "CjsDataString" ]);
  const value = new CjsDataString();
  assert.equal(new BlueClasses().QueryThisInterface(value, CjsDataString, CjsDataString, BlueClasses.BLUEQIOPT.BEQI_SILENT), value);

  const made = new DictReader().CreateObject({
    _type: "ExposureOwnTableNamedValueOwner",
    values: [ { _type: "CjsDataString", name: "a", value: "1" }, { _type: "CjsDataString", name: "a", value: "2" } ]
  });
  assert.deepEqual(made.values.map(item => [ item.constructor, item.name, item.value ]), [
    [ CjsDataString, "a", "1" ],
    [ CjsDataString, "a", "2" ]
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
  {
    const listed = new DictReader().CreateObject({
      _type: "ExposureOwnTableNamedValueOwner",
      values: [ { _type: "ExposureOwnTableNameOnly" }, { _type: "CjsDataString", name: "kept" } ]
    });
    assert.deepEqual(listed.values.map(item => [ item.constructor, item.name ]), [ [ CjsDataString, "kept" ] ], "DictReader");
  }
});

test("a class with no define of its own answers as its nearest declared ancestor", () =>
{
  class Undeclared extends Implementer {}
  assert.equal(ClassInfo.getData(Undeclared), null);
  const value = new Undeclared();
  assert.equal(new BlueClasses().QueryThisInterface(value, RequiredInterface, Undeclared, BlueClasses.BLUEQIOPT.BEQI_SILENT), value);
});

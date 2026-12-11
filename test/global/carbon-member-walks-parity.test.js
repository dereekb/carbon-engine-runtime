import assert from "node:assert/strict";
import test from "node:test";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { EDITFLAGS, VARTYPE } from "../../npm/dist/global/consts/blue.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import * as Carbon from "../../src/references/CarbonMemberWalks.js";

// Each of Carbon's walks of a class's member rows (src/references/CarbonMemberWalks.js) against the ClassInfo.GetEntries
// or GetEntry call that stands for it, with the walk's own row tests applied by the caller: the same rows, the same
// order, for every registered class. Each walk's Carbon file and lines are on its reference.

await ImportAllDistModules();

const { PERSIST, WRITE, HIDDEN } = EDITFLAGS;
const isObjectType = row => row.type === VARTYPE.IROOT || row.type === VARTYPE.IROOTPTR;

/**
 * A row as its class, name and place in its class's table, so two rows of one name in one class differ.
 * @param {?object} row The row.
 * @returns {string} The label.
 */
const label = row => row === null || row === undefined ? "null" : `${row.owner.classId}.${row.name}#${row.owner.memberTable.indexOf(row)}`;

/**
 * Every record that builds, and the count that do not.
 * @returns {{records: object[], refused: number}} The records.
 */
function Records()
{
  const records = [];
  let refused = 0;
  for (const info of [ ...ClassInfo._byType.values() ])
  {
    try
    {
      ClassInfo.ready(info);
      records.push(info);
    }
    catch
    {
      refused++;
    }
  }
  return { records, refused };
}

/**
 * The names a search is asked for on a class: each of its chain's Carbon row names, "name", and one no row has.
 * @param {object} info The class record.
 * @returns {string[]} The names.
 */
function Names(info)
{
  const names = new Set([ "name", "noSuchMemberName" ]);
  for (let type = info; type; type = type.parentClassInfo) for (const row of Carbon.MemberTable(type)) names.add(row.name);
  return [ ...names ];
}

// An enumeration: the reference's rows against the call's.
const ENUMERATIONS = [
  [ "W1 IRootWriter::WriteMembers", Carbon.WriteMembers, info => info.GetEntries(PERSIST) ],
  [ "W2 BlueClasses::GetPersistedClassesReport", Carbon.GetPersistedClassesReport, info => info.GetEntries(PERSIST) ],
  [ "W6 BlueRttiType::Init", Carbon.BlueRttiType_Init, info => info.GetEntries().filter(row => !(row.editFlags & HIDDEN)) ],
  [ "W7 BlueWrapper::PyGetAttr __dict__", Carbon.BlueWrapper_PyGetAttr_dict, info => info.GetEntries().filter(row => !(row.editFlags & HIDDEN)) ],
  [ "W8 BlueRegisterPyMemberDefs", Carbon.BlueRegisterPyMemberDefs, info => info.GetEntries() ],
  [ "W9 PyGetTypeInfo", Carbon.PyGetTypeInfo, info => info.GetEntries() ],
  [ "W10 Copier::CopyToInternal", Carbon.Copier_CopyToInternal, info => info.GetEntries(PERSIST) ],
  [ "W11 EnumerateChildren (FindSingle)", info => Carbon.EnumerateChildren(info, entry => (entry.editFlags & PERSIST) !== 0),
    info => info.GetEntries(PERSIST).filter(row => !row.getProperty && isObjectType(row)) ],
  [ "W11 EnumerateChildren (no filter)", info => Carbon.EnumerateChildren(info),
    info => info.GetEntries().filter(row => !row.getProperty && isObjectType(row)) ],
  [ "W12 PyValidate_Rec", Carbon.PyValidate_Rec, info => info.GetEntries().filter(isObjectType) ],
  [ "W13 EveChildExplosion::FindSharedObjects", Carbon.EveChildExplosion_FindSharedObjects, info => info.GetEntries(PERSIST).filter(isObjectType) ]
];

// A search by name: the reference's row against the call's.
const notProperty = (info, name) => info.GetEntries().find(row => !row.getProperty && row.name === name) ?? null;
const SEARCHES = [
  [ "W3 IList_Thunk::PyFindByName", info => Carbon.PyFindByName(info), info =>
  {
    const row = info.GetEntry("name", PERSIST);
    return row !== null && !row.getProperty ? row : null;
  }, true ],
  [ "W4 IRootReaderBase::FindEntry", (info, name) => Carbon.IRootReaderBase_FindEntry(name, info), (info, name) => info.GetEntry(name, PERSIST) ],
  [ "W5 DictReader::FindEntry (persisted only)", (info, name) => Carbon.DictReader_FindEntry(name, info, true), (info, name) => info.GetEntry(name, PERSIST) ],
  [ "W5 DictReader::FindEntry (writable attributes too)", (info, name) => Carbon.DictReader_FindEntry(name, info, false),
    (info, name) => info.GetEntries(PERSIST | WRITE).find(row => row.name === name && ((row.editFlags & PERSIST) || !row.getProperty)) ?? null ],
  [ "W6 BlueRttiType::FindAttribute", (info, name) => Carbon.BlueRttiType_FindAttribute(info, name),
    (info, name) => info.GetEntries().find(row => row.name === name && !(row.editFlags & HIDDEN)) ?? null ],
  [ "W14 FindEntry (Tr2BindingPoint)", (info, name) => Carbon.Tr2BindingPoint_FindEntry(info, name), notProperty ],
  [ "W15 FindEntry (Tr2DynamicBinding)", (info, name) => Carbon.Tr2DynamicBinding_FindEntry(info, name), notProperty ],
  [ "W16 FindEntry (Tr2ExternalParameter)", (info, name) => Carbon.Tr2ExternalParameter_FindEntry(name, info), notProperty ],
  [ "W17 TriValueBinding::FindEntry", (info, name) => Carbon.TriValueBinding_FindEntry(name, info), notProperty ]
];

const { records, refused } = Records();

test("the sweep reaches every registered class that builds", () =>
{
  assert.ok(records.length > 1000, `${records.length} records built, ${refused} refused`);
});

for (const [ walk, reference, call ] of ENUMERATIONS)
{
  test(`${walk} visits the rows GetEntries gives, in order, for every class`, () =>
  {
    const mismatches = [];
    for (const info of records)
    {
      const expected = reference(info).map(label), actual = call(info).map(label);
      if (expected.join() !== actual.join()) mismatches.push(`${info.classId}: Carbon [${expected}] GetEntries [${actual}]`);
    }
    assert.deepEqual(mismatches, [], `${mismatches.length} classes differ:\n${mismatches.slice(0, 20).join("\n")}`);
  });
}

for (const [ walk, reference, call, nameless ] of SEARCHES)
{
  test(`${walk} finds the row GetEntries or GetEntry finds, for every class and name`, () =>
  {
    const mismatches = [];
    for (const info of records)
    {
      for (const name of nameless ? [ "name" ] : Names(info))
      {
        const expected = label(reference(info, name)), actual = label(call(info, name));
        if (expected !== actual) mismatches.push(`${info.classId}.${name}: Carbon ${expected} GetEntries ${actual}`);
      }
    }
    assert.deepEqual(mismatches, [], `${mismatches.length} searches differ:\n${mismatches.slice(0, 20).join("\n")}`);
  });
}

test("W18 GetAttributeName finds the attribute row of each Tr2PostProcessAttributes member", () =>
{
  const rtti = ClassInfo._byName.get("Tr2PostProcessAttributes");
  ClassInfo.ready(rtti);
  assert.equal(rtti.parentClassInfo, null, "EXPOSURE_END: its own table is its chain (Tr2PostProcessAttributes_Blue.cpp:116)");
  for (const key of new Set(rtti.memberTable.map(row => row.key)))
  {
    const row = rtti.GetEntries().find(entry => !entry.getProperty && entry.key === key);
    assert.equal(Carbon.GetAttributeName(rtti, key), row === undefined ? "unknown" : row.name, key);
  }
});

test("ClientBall: a parent's PERSIST row under a nearer row of its name without PERSIST", () =>
{
  // destiny/src/Ball_Blue.cpp:56-64 (Ball.maxAngularVelocity READWRITE|NOTIFY|PERSIST on mMaxAngVel) and :578-583
  // (ClientBall.maxAngularVelocity READWRITE on mMaxAngularVelocity). Ball and ClientBall are not ported.
  class Ball { maxAngVel = 0; }
  meta.decorateField(Ball, "maxAngVel", type.float32);
  meta.define(Ball, { name: "CarbonWalksBall", members: [
      [ be.ATTR, "maxAngularVelocity", be.READWRITE | be.NOTIFY | be.PERSIST, "maxAngVel" ]
    ] });
  class ClientBall extends Ball { maxAngularVelocity = 0; }
  meta.decorateField(ClientBall, "maxAngularVelocity", type.float32);
  meta.define(ClientBall, { name: "CarbonWalksClientBall", chainTo: Ball, members: [
      [ be.ATTR, "maxAngularVelocity", be.READWRITE ]
    ] });
  const info = ClassInfo.exposeToBlue(ClientBall);

  // Writer, reader and Copier use Ball's row; Python's get and set, and the FindEntrys, ClientBall's.
  assert.deepEqual(Carbon.WriteMembers(info).map(label), [ "CarbonWalksBall.maxAngularVelocity#0" ]);
  assert.deepEqual(info.GetEntries(PERSIST).map(label), [ "CarbonWalksBall.maxAngularVelocity#0" ]);
  assert.equal(label(Carbon.IRootReaderBase_FindEntry("maxAngularVelocity", info)), "CarbonWalksBall.maxAngularVelocity#0");
  assert.equal(label(info.GetEntry("maxAngularVelocity", PERSIST)), "CarbonWalksBall.maxAngularVelocity#0");
  assert.equal(label(Carbon.BlueRttiType_FindAttribute(info, "maxAngularVelocity")), "CarbonWalksClientBall.maxAngularVelocity#0");
  assert.equal(label(info.GetEntry("maxAngularVelocity")), "CarbonWalksClientBall.maxAngularVelocity#0");
  assert.equal(label(Carbon.Tr2BindingPoint_FindEntry(info, "maxAngularVelocity")), "CarbonWalksClientBall.maxAngularVelocity#0");
});

test("Tr2Sprite2dLayer.children: one name repeated across the chain with different flags", () =>
{
  // Tr2Sprite2dLayer_Blue.cpp:51-55 (READ|PERSIST) over the container's children (READ), one m_children.
  const info = ClassInfo._byName.get("Tr2Sprite2dLayer");
  const children = rows => rows.filter(row => row.name === "children").map(row => row.owner.classId);
  assert.deepEqual(children(Carbon.EnumerateChildren(info)), [ "Tr2Sprite2dLayer", "Tr2Sprite2dContainerBase" ], "visited twice");
  assert.deepEqual(children(info.GetEntries().filter(row => !row.getProperty && isObjectType(row))), [ "Tr2Sprite2dLayer", "Tr2Sprite2dContainerBase" ]);
  assert.deepEqual(children(Carbon.EnumerateChildren(info, entry => (entry.editFlags & PERSIST) !== 0)), [ "Tr2Sprite2dLayer" ]);
  assert.deepEqual(children(info.GetEntries(PERSIST).filter(row => !row.getProperty && isObjectType(row))), [ "Tr2Sprite2dLayer" ]);
});

test("AudListener.ID: one name repeated across the chain with the same flags", () =>
{
  // AudListener_Blue.cpp:14 and AudGameObjResource_Blue.cpp:19, both READ on m_ID. Our AudListener does not declare
  // its row yet, so this is a fixture of the same shape.
  class GameObjResource { ID = 0; }
  meta.decorateField(GameObjResource, "ID", type.uint32);
  meta.define(GameObjResource, { name: "CarbonWalksAudGameObjResource", members: [ [ be.ATTR, "ID", be.READ ] ] });
  class Listener extends GameObjResource {}
  meta.define(Listener, { name: "CarbonWalksAudListener", chainTo: GameObjResource, members: [ [ be.ATTR, "ID", be.READ ] ] });
  const info = ClassInfo.exposeToBlue(Listener);

  // PyGetTypeInfo writes both; its dict keeps the last, the parent's (TypeInfo.cpp:154).
  const written = Carbon.PyGetTypeInfo(info);
  assert.deepEqual(written.map(label), [ "CarbonWalksAudListener.ID#0", "CarbonWalksAudGameObjResource.ID#0" ]);
  assert.deepEqual(info.GetEntries().map(label), written.map(label));
  const dict = {};
  for (const row of info.GetEntries()) dict[row.name] = row.owner.classId;
  assert.deepEqual(dict, { ID: "CarbonWalksAudGameObjResource" });
});

test("EveSpaceSceneRenderDriver.scene: a property and an attribute of one name in one class", () =>
{
  // EveSpaceSceneRenderDriver_Blue.cpp:84-91: MAP_PROPERTY "scene" (READWRITE), then MAP_ATTRIBUTE "scene" (PERSISTONLY).
  const info = ClassInfo._byName.get("EveSpaceSceneRenderDriver");
  const [ property, attribute ] = info.memberTable.filter(row => row.name === "scene");
  assert.ok(property.getProperty && !attribute.getProperty, "the property is declared first");

  // The FindEntrys skip the property; the reader takes the PERSIST row; Python's lookup skips the HIDDEN attribute.
  assert.equal(Carbon.Tr2BindingPoint_FindEntry(info, "scene"), attribute);
  assert.equal(notProperty(info, "scene"), attribute);
  assert.equal(Carbon.IRootReaderBase_FindEntry("scene", info), attribute);
  assert.equal(info.GetEntry("scene", PERSIST), attribute);
  assert.equal(Carbon.BlueRttiType_FindAttribute(info, "scene"), property);
  assert.equal(info.GetEntries().find(row => row.name === "scene" && !(row.editFlags & HIDDEN)), property);
});

test("Tr2FactionLight.rotation: one name persisted twice in one class", () =>
{
  // Tr2FactionLight_Blue.cpp:20 and :32, both READWRITE|PERSIST on m_lightData.rotation. Our Tr2FactionLight declares
  // one row, so this is a fixture of the same shape.
  class FactionLight { rotation = 0; }
  meta.decorateField(FactionLight, "rotation", type.float32);
  meta.define(FactionLight, { name: "CarbonWalksFactionLight", members: [
      [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
      [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ]
    ] });
  const info = ClassInfo.exposeToBlue(FactionLight);

  // WriteMembers writes it twice; the reader finds the first.
  assert.deepEqual(Carbon.WriteMembers(info).map(label), [ "CarbonWalksFactionLight.rotation#0", "CarbonWalksFactionLight.rotation#1" ]);
  assert.deepEqual(info.GetEntries(PERSIST).map(label), Carbon.WriteMembers(info).map(label));
  assert.equal(info.GetEntry("rotation", PERSIST), Carbon.IRootReaderBase_FindEntry("rotation", info));
  assert.equal(label(info.GetEntry("rotation", PERSIST)), "CarbonWalksFactionLight.rotation#0");
});

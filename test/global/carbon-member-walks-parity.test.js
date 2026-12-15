import assert from "node:assert/strict";
import test from "node:test";
import { ImportAllDistModules } from "../support/allDistClasses.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { EDITFLAGS, VARTYPE } from "../../npm/dist/global/consts/blue.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { BlueMemberIterator } from "../../npm/dist/global/blueexposure/BlueMemberIterator.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { BlueRttiType } from "../../npm/dist/blue/exposure/BlueRttiType.js";
import { BlueWrapper } from "../../npm/dist/blue/exposure/BlueWrapper.js";
import { IRootReaderBase } from "../../npm/dist/blue/format/IRootReaderBase.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { Tr2BindingPoint } from "../../npm/dist/trinity/controllers/expression/Tr2BindingPoint.js";
import { Tr2ExternalParameter } from "../../npm/dist/trinity/core/binding/Tr2ExternalParameter.js";
import { TriValueBinding } from "../../npm/dist/trinity/core/binding/TriValueBinding.js";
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

// Our ports of the same walks, which keep their own loops, against the references, so a port that drifts fails.
const iterated = info =>
{
  const rows = [];
  for (const it = BlueMemberIterator.create__ClassInfo(info); !it.Eof(); it.Next()) rows.push(it.Entry());
  return rows;
};
const PORT_ENUMERATIONS = [
  [ "BlueMemberIterator (W1, W2, W3, W10)", Carbon.WriteMembers, iterated ]
];
// DictReader also finds our rows (BLUE_IMPOSTER), which Carbon does not have: a key only they name is null here. One
// found where Carbon finds a row of its own is null too, so it fails.
const carbonRow = row => row !== null && row.origin === "BLUE_IMPOSTER" ? null : row;
const PORT_SEARCHES = [
  [ "BlueRttiType._FindAttribute (W6)", (info, name) => Carbon.BlueRttiType_FindAttribute(info, name),
    (info, name) => BlueRttiType.prototype._FindAttribute.call({ _classInfo: info }, name) ],
  [ "IRootReaderBase._FindEntry (W4)", (info, name) => Carbon.IRootReaderBase_FindEntry(name, info),
    (info, name) => IRootReaderBase.prototype._FindEntry.call(null, name, info) ],
  [ "DictReader._FindEntry, persisted only (W5)", (info, name) => Carbon.DictReader_FindEntry(name, info, true),
    (info, name) => carbonRow(DictReader.prototype._FindEntry.call({ persistedAttributesOnly: true }, name, info)) ],
  [ "DictReader._FindEntry, writable attributes too (W5)", (info, name) => Carbon.DictReader_FindEntry(name, info, false),
    (info, name) => carbonRow(DictReader.prototype._FindEntry.call({ persistedAttributesOnly: false }, name, info)) ],
  [ "Tr2BindingPoint._FindEntry (W14)", (info, name) => Carbon.Tr2BindingPoint_FindEntry(info, name),
    (info, name) => Tr2BindingPoint._FindEntry({ constructor: info.ctor }, name) ],
  [ "Tr2ExternalParameter.findEntry (W16)", (info, name) => Carbon.Tr2ExternalParameter_FindEntry(name, info),
    (info, name) => Tr2ExternalParameter.findEntry(name, info) ],
  [ "TriValueBinding.findEntry (W17)", (info, name) => Carbon.TriValueBinding_FindEntry(name, info),
    (info, name) => TriValueBinding.findEntry(name, info) ]
];

for (const [ port, reference, call ] of PORT_ENUMERATIONS)
{
  test(`our ${port} visits the reference's rows, for every class`, () =>
  {
    const mismatches = [];
    for (const info of records)
    {
      const expected = reference(info).map(label), actual = call(info).map(label);
      if (expected.join() !== actual.join()) mismatches.push(`${info.classId}: Carbon [${expected}] port [${actual}]`);
    }
    assert.deepEqual(mismatches, [], `${mismatches.length} classes differ:\n${mismatches.slice(0, 20).join("\n")}`);
  });
}

for (const [ port, reference, call ] of PORT_SEARCHES)
{
  test(`our ${port} finds the reference's row, for every class and name`, () =>
  {
    const mismatches = [];
    for (const info of records)
    {
      if (info.ctor === null) continue;
      for (const name of Names(info))
      {
        const expected = label(reference(info, name)), actual = label(call(info, name));
        if (expected !== actual) mismatches.push(`${info.classId}.${name}: Carbon ${expected} port ${actual}`);
      }
    }
    assert.deepEqual(mismatches, [], `${mismatches.length} searches differ:\n${mismatches.slice(0, 20).join("\n")}`);
  });
}

test("our BlueWrapper __dict__ (W7) holds the names of the reference's rows, in its order, for every class", () =>
{
  const SPECIAL = [ "__doc__", "__typename__", "__bluetype__", "__iroot__" ];
  const mismatches = [];
  for (const info of records)
  {
    // PyGetAttr on a wrapper of the class: no Python methods, an object to answer for.
    const wrapper = { CheckObjPtr: () => ({}), GetPyMethods: () => null, Type: () => info };
    const dict = BlueWrapper.prototype.PyGetAttr.call(wrapper, "__dict__");
    const expected = [ ...SPECIAL, ...new Set(Carbon.BlueWrapper_PyGetAttr_dict(info).map(row => row.name)) ];
    if (expected.join() !== Object.keys(dict).join()) mismatches.push(`${info.classId}: Carbon [${expected}] port [${Object.keys(dict)}]`);
  }
  assert.deepEqual(mismatches, [], `${mismatches.length} classes differ:\n${mismatches.slice(0, 20).join("\n")}`);
});

test("our BlueClasses._typeInfo (W9) lists each name where PyGetTypeInfo's dict puts it, holding the last row written", () =>
{
  const mismatches = [];
  for (const info of records)
  {
    if (info.ctor === null) continue;
    const members = BlueClasses._typeInfo(info.ctor, 0)[2];
    const dict = new Map();
    for (const row of Carbon.PyGetTypeInfo(info)) dict.set(row.name, row);
    if ([ ...dict.keys() ].join() !== Object.keys(members).join()) mismatches.push(`${info.classId}: names [${[ ...dict.keys() ]}] port [${Object.keys(members)}]`);
    for (const [ name, row ] of dict)
    {
      const member = members[name];
      if (member === undefined || member.editflags !== row.editFlags || member.type !== row.type || member.description !== row.description)
        mismatches.push(`${info.classId}.${name}: Carbon ${label(row)}`);
    }
  }
  assert.deepEqual(mismatches, [], `${mismatches.length} differ:\n${mismatches.slice(0, 20).join("\n")}`);
});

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
  // AudListener_Blue.cpp:14 and AudGameObjResource_Blue.cpp:19, both READ on m_ID.
  const info = ClassInfo._byName.get("AudListener");
  const ids = rows => rows.filter(row => row.name === "ID").map(row => row.owner.classId);

  // PyGetTypeInfo writes both; its dict keeps the last, the parent's (TypeInfo.cpp:154).
  const written = Carbon.PyGetTypeInfo(info);
  assert.deepEqual(ids(written), [ "AudListener", "AudGameObjResource" ]);
  assert.deepEqual(info.GetEntries().map(label), written.map(label));
  const dict = {};
  for (const row of info.GetEntries()) dict[row.name] = row.owner.classId;
  assert.equal(dict.ID, "AudGameObjResource");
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
  // Tr2FactionLight_Blue.cpp:20 and :32, both READWRITE|PERSIST on m_lightData.rotation.
  const info = ClassInfo._byName.get("Tr2FactionLight");
  const [ first, second ] = info.memberTable.filter(row => row.name === "rotation");

  // WriteMembers writes it twice; the reader finds the first.
  const rotations = rows => rows.filter(row => row.name === "rotation");
  assert.deepEqual(rotations(Carbon.WriteMembers(info)), [ first, second ]);
  assert.deepEqual(info.GetEntries(PERSIST).map(label), Carbon.WriteMembers(info).map(label));
  assert.equal(Carbon.IRootReaderBase_FindEntry("rotation", info), first);
  assert.equal(info.GetEntry("rotation", PERSIST), first);
});

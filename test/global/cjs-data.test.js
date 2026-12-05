import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// The CjsData<Type> family (non-carbon-extensions.md, `CjsData<Type>` named values): each class saves a name and one
// typed value, and a list of them reads back through DictReader as it was written.
const { type, meta } = await ImportDist("global/blueexposure/index.js");
const { ClassInfo } = await ImportDist("global/blueexposure/ClassInfo.js");
const { DictReader } = await ImportDist("blue/formats/graph/DictReader.js");
const data = await ImportDist("global/index.js");

const IDENTITY_QUAT = [ 0, 0, 0, 1 ];
const IDENTITY_MAT4 = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ];

/** Each class, its value key, its default and a value to save. */
const CASES = [
  [ "CjsDataString", "value", "", "text" ],
  [ "CjsDataBool", "value", false, true ],
  [ "CjsDataFloat", "value", 0, 0.5 ],
  [ "CjsDataDouble", "value", 0, 0.1 ],
  [ "CjsDataInt32", "value", 0, -5 ],
  [ "CjsDataUint32", "value", 0, 5 ],
  [ "CjsDataInt64", "value", 0, -7 ],
  [ "CjsDataUint64", "value", 0, 7 ],
  [ "CjsDataVector2", "value", [ 0, 0 ], [ 1, 2 ] ],
  [ "CjsDataVector3", "value", [ 0, 0, 0 ], [ 1, 2, 3 ] ],
  [ "CjsDataVector4", "value", [ 0, 0, 0, 0 ], [ 1, 2, 3, 4 ] ],
  [ "CjsDataQuaternion", "value", IDENTITY_QUAT, [ 0, 0, 0.5, 0.5 ] ],
  [ "CjsDataColor", "value", [ 0, 0, 0, 0 ], [ 0.25, 0.5, 0.75, 1 ] ],
  [ "CjsDataMatrix4", "value", IDENTITY_MAT4, IDENTITY_MAT4.map((x, i) => x + i) ],
  [ "CjsDataPath", "resFilePath", "", "res:/texture/a.dds" ]
];

/** A vector held in a typed array compares as a plain array. */
const plain = value => ArrayBuffer.isView(value) ? Array.from(value) : value;

for (const [ name, key, defaultValue, saved ] of CASES)
{
  test(`${name} saves a name and a ${key}, and a list of it reads back`, () =>
  {
    const Class = data[name];
    const fresh = new Class();
    assert.equal(fresh.name, "");
    assert.deepEqual(plain(fresh[key]), defaultValue);

    class Owner { items = []; }
    meta.decorateField(Owner, "items", type.list(name));
    meta.define({ name: `CjsDataTestOwner${name}`, members: [
      [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
    ] })(Owner);

    const owner = new DictReader().CreateObject({
      _type: `CjsDataTestOwner${name}`,
      items: [ { _type: name, name: "a", [key]: saved }, { _type: name, name: "b", [key]: saved } ]
    });
    const again = owner.items.map(item => new DictReader().CreateObject(item.GetValues()));
    assert.deepEqual(again.map(item => [ item.constructor, item.name, plain(item[key]) ]), [
      [ Class, "a", saved ],
      [ Class, "b", saved ]
    ]);

    assert.deepEqual(ClassInfo.getData(Class).memberTable.map(row => [ row.name, row.editFlags ]), [
      [ "name", meta.READWRITE | meta.PERSIST ],
      [ key, meta.READWRITE | meta.PERSIST ]
    ]);
  });
}

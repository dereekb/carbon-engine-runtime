// The fresh Blue readers and writers: Graph's round trip (GraphWriter, then GraphReader) and Red's leg (YamlWriter,
// then YamlReader, then Graph) for the same objects. Members are compared through the rows, ours included
// (ClassInfo.valuesOrigins), in the VALUES form, which is the comparison's, not the files'; an object met again is
// compared as the first meeting, so sharing counts. Each stage's write, read, write gives the same text.
import assert from "node:assert/strict";
import test from "node:test";
import { install } from "../blue/install.js";
import { IBlueDict } from "../blue/IBlueDict.js";
import "../blue/BlueDict.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { IList } from "../../npm/dist/blue/exposure/IList.js";
import { IBlueStructureList } from "../../npm/dist/blue/exposure/IBlueStructureList.js";
import { BlueMemberIterator } from "../../npm/dist/global/blueexposure/BlueMemberIterator.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { ClassInfoCompile } from "../../npm/dist/global/blueexposure/ClassInfoCompile.js";
import { meta, type } from "../../npm/dist/global/blueexposure/index.js";
import { exposure as be } from "../../npm/dist/global/blueexposure/be.js";
import { BLUE_FORMAT, VARTYPE } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
import "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import "../../npm/dist/trinity/core/mesh/Tr2MeshArea.js";
import "../../npm/dist/trinity/curves/TriCurveSet.js";
import "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import "../../npm/dist/trinity/eve/EveCustomMask.js";
import "../../npm/dist/trinity/eve/child/EveChildEffectPropagator.js";
import "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import "../../npm/dist/character/model/catalog/CjsCharacterModifier.js";
import { Tr2ActionPython } from "../../npm/dist/trinity/controllers/action/Tr2ActionPython.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";
import "../../npm/dist/blue/formats/graph/GraphWriter.js";
import "../../npm/dist/blue/formats/graph/GraphReader.js";
import "../../npm/dist/blue/formats/yaml/YamlWriter.js";
import "../../npm/dist/blue/formats/yaml/YamlReader.js";
import { BeObjectMetadata } from "../../npm/dist/blue/services/BlueObjectMetadata.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

/**
 * A test stand-in for a Carbon class with a dictionary member: no class of the library holds one (the library's
 * IBlueDict is not ported), and the writers and readers walk a dict only as a member.
 */
class NextDictHolder extends IRoot
{
  dict = BeClasses.CreateInstance("Dict");
}
meta.decorateField(NextDictHolder, "dict", type.object.embed("Dict"));
be.define({ name: "NextDictHolder", inherit: [ IRoot ], members: [ [ be.ATTR, "dict", be.READ | be.PERSIST ] ] })(NextDictHolder);

/** The fresh writers and readers registered over the library's for the test. */
function Install(t)
{
  t.after(install());
}

/**
 * An object's persisted members through its rows, ours included, in the VALUES form, with its type and metadata; an
 * object met before is `{ seen: n }`, its first meeting's number.
 */
function Members(object, seen = new Map())
{
  if (object === null)
  {
    return null;
  }
  if (seen.has(object))
  {
    return { seen: seen.get(object) };
  }
  seen.set(object, seen.size);

  const metadata = BeObjectMetadata.GetMetadata(object);
  const members = { type: object.ClassType().classId, metadata: metadata === null ? null : { ...metadata } };
  for (const it = new BlueMemberIterator(object, ClassInfo.valuesOrigins); !it.Eof(); it.Next())
  {
    const entry = it.Entry();
    members[entry.name] = MemberValue(entry, it.Var()[entry.slot], seen);
  }
  return members;
}

/** One member's value, as Members gives it. */
function MemberValue(entry, value, seen)
{
  switch (entry.type)
  {
    case VARTYPE.IROOT:
      {
        // A wrapped math member holds its storage, which is compared as it is.
        if (entry.wrapped !== null)
        {
          return Array.from(value);
        }
        const list = BeClasses.QueryThisInterface(value, IList, value.constructor, BEQI_SILENT);
        if (list !== null)
        {
          return Array.from({ length: list.GetSize() }, (_, i) => Members(list.GetAt(i), seen));
        }
        const dict = BeClasses.QueryThisInterface(value, IBlueDict, value.constructor, BEQI_SILENT);
        if (dict !== null)
        {
          return Array.from({ length: dict.GetLength() }, (_, i) => [ dict.GetKey(i), Members(dict.Subscript(dict.GetKey(i)), seen) ]);
        }
        const structureList = BeClasses.QueryThisInterface(value, IBlueStructureList, value.constructor, BEQI_SILENT);
        if (structureList !== null)
        {
          return Array.from({ length: structureList.GetSize() }, (_, i) =>
          {
            const item = structureList.GetAt(i);
            return ClassInfoCompile.structureLayout(item.constructor).fields.map(field =>
            {
              const holder = field.index < 0 ? item : item[field.key];
              return field.variable.ConvertTo(BLUE_FORMAT.VALUES, field, holder[field.index < 0 ? field.key : field.index]);
            });
          });
        }
        return Members(value, seen);
      }
    case VARTYPE.IROOTPTR:
    case VARTYPE.IROOTWEAKREF:
      return Members(entry.variable.ConvertTo(BLUE_FORMAT.CARBON, entry, value), seen);
    case VARTYPE.BINARYBLOCK:
      return Array.from(value);
    default:
      return entry.variable.ConvertTo(BLUE_FORMAT.VALUES, entry, value);
  }
}

/**
 * Writes `object` with a fresh writer, reads the text back with the reader, and writes what was read again. The reader
 * does not Initialize what it reads: Initialize is the class's (EveTransform's moves meshLod into mesh), not the file's.
 */
function RoundTrip(writerName, readerName, object, skipDefaults = true)
{
  const writer = BeClasses.CreateInstance(writerName);
  writer._skipDefaults = skipDefaults;
  const text = writer.WriteObjectToString(object);

  const reader = BeClasses.CreateInstance(readerName);
  reader.SetDoInitialize(false);
  const read = reader.ReadFromStream(new TextEncoder().encode(text));

  const again = BeClasses.CreateInstance(writerName);
  again._skipDefaults = skipDefaults;
  return { text, read, error: reader.GetErrorMessage(), again: read === null ? null : again.WriteObjectToString(read) };
}

/**
 * Graph: the object read back has the original's members, and writing it gives the same text. Red, then Graph: Red's
 * write, read, write gives the same text, and Graph's round trip of what Red read keeps its members.
 */
function Check(object, skipDefaults = true)
{
  const graph = RoundTrip("GraphWriter", "GraphReader", object, skipDefaults);
  assert.notEqual(graph.read, null, "Graph read: " + graph.error);
  assert.deepEqual(Members(graph.read), Members(object), "Graph members");
  assert.equal(graph.again, graph.text, "Graph write, read, write");

  const red = RoundTrip("YamlWriter", "YamlReader", object, skipDefaults);
  assert.notEqual(red.read, null, "Red read: " + red.error);
  assert.equal(red.again, red.text, "Red write, read, write");

  const after = RoundTrip("GraphWriter", "GraphReader", red.read, skipDefaults);
  assert.notEqual(after.read, null, "Graph after Red read: " + after.error);
  assert.deepEqual(Members(after.read), Members(red.read), "Graph members after Red");
  assert.equal(after.again, after.text, "Graph after Red write, read, write");
  return { graph, red, after };
}

/** A Tr2CurveQuaternion key. */
function Key(time, value, id, interpolation)
{
  const key = BeClasses.CreateInstance("Tr2CurveQuaternionKey");
  key.time = time;
  key.value.set(value);
  key.id = id;
  key.interpolation = interpolation;
  return key;
}

/** The writers' scene: metadata, a mesh shared by two children, a child listed twice, a structure list. */
function Scene(t)
{
  const root = BeClasses.CreateInstance("EveTransform");
  root.name = "root \"quoted\" \\ tab\t é";
  root.visibilityThreshold = 1 / 256;
  root.hideOnLowQuality = true;
  root.translation.set([ 1, -2.5, 123.456789 ]);
  root.rotation.set([ 0, 0, 0.7071068, 0.7071068 ]);
  root.modifier = 3;

  const mesh = BeClasses.CreateInstance("Tr2Mesh");
  mesh.name = "shared mesh";
  const first = BeClasses.CreateInstance("EveTransform");
  first.name = "first";
  first.meshLod = mesh;
  const second = BeClasses.CreateInstance("EveTransform");
  second.name = "second";
  second.meshLod = mesh;
  second.display = false;
  root.children.Append(first);
  root.children.Append(second);
  root.children.Append(first);

  const curveSet = BeClasses.CreateInstance("TriCurveSet");
  curveSet.name = "spin";
  const curve = BeClasses.CreateInstance("Tr2CurveQuaternion");
  curve.name = "rotation";
  curve.keys.Append(Key(0, [ 0, 0, 0, 1 ], 1, 1));
  curve.keys.Append(Key(0.5, [ 0, 0.7071068, 0, 0.7071068 ], 2, 2));
  curveSet.curves.Append(curve);
  root.curveSets.Append(curveSet);

  BeObjectMetadata.Set(root, "nodePosition", "10 20");
  t.after(() => BeObjectMetadata.DeleteObject(root));
  return root;
}

test("Round trip: the scene's shared objects, _ref after _id, lists, a structure list, metadata and booleans", t =>
{
  Install(t);
  const { graph } = Check(Scene(t));
  assert.ok(graph.text.indexOf("\"_id\":\"ID1\"") < graph.text.indexOf("\"_ref\":\"ID1\""));

  // Sharing survives: the second child's mesh is the first's, and the third child is the first.
  const children = graph.read.children;
  assert.equal(children[1].meshLod, children[0].meshLod);
  assert.equal(children[2], children[0]);
});

test("Round trip with skipDefaults off: the scene and a new EveTransform", { todo: "library: a float32 member defaults to a double (EveTransform distanceBasedScaleArg1 0.2, Arg2 0.63), which Graph writes as held and BlueVariable reads back rounded to float32, so the two writes differ; the class defaults are the library's (a float display in BlueVariable was withdrawn, 29 November)" }, t =>
{
  Install(t);
  Check(Scene(t), false);
  Check(BeClasses.CreateInstance("EveTransform"), false);
});

test("Round trip: a dictionary member", t =>
{
  Install(t);
  const holder = BeClasses.CreateInstance("NextDictHolder");
  const a = BeClasses.CreateInstance("EveTransform");
  a.name = "a";
  const b = BeClasses.CreateInstance("EveTransform");
  b.name = "b";
  holder.dict.AssignSubscript("first", a);
  holder.dict.AssignSubscript("second", b);
  holder.dict.AssignSubscript("again", a);
  Check(holder);
});

test("Round trip: a binary block", t =>
{
  Install(t);
  const previous = Tr2ActionPython.registerFactory(() => ({ OnSave: () => new Uint8Array([ 1, 2, 3, 255, 0, 64 ]) }));
  t.after(() => Tr2ActionPython.registerFactory(previous));
  const action = BeClasses.CreateInstance("Tr2ActionPython");
  action.module = "m";
  action.className = "c";
  action.Initialize();

  // The block is the host's save, written once; the members are compared after the first write keeps it.
  const { graph } = Check(action);
  assert.deepEqual(Array.from(graph.read.state), [ 1, 2, 3, 255, 0, 64 ]);
});

test("Round trip: 64-bit integers beyond 2^53, a BYTE above 127", t =>
{
  Install(t);
  const propagator = BeClasses.CreateInstance("EveChildEffectPropagator");
  propagator.numTriggers = 2n ** 62n + 1n;
  const { graph } = Check(propagator);
  assert.equal(graph.read.numTriggers, 2n ** 62n + 1n);

  const mask = BeClasses.CreateInstance("EveCustomMask");
  mask.materialIndex = 200;
  assert.equal(Check(mask).graph.read.materialIndex, 200);
});

test("Round trip: our rows go through Graph; Red's leg does not carry them", t =>
{
  Install(t);
  const area = BeClasses.CreateInstance("Tr2MeshArea");
  area.name = "a";
  area.alphaCutout = true;
  area.minLod = 2;
  const { graph, red } = Check(area);
  assert.equal(graph.read.alphaCutout, true);
  assert.equal(graph.read.minLod, 2);
  // Red writes Carbon's rows only, so what Red reads has ours at their defaults.
  assert.equal(red.read.alphaCutout, false);
  assert.equal(red.read.minLod, -1);
});

/** A Tr2InteriorPlaceable with a non-identity transform: rotated a quarter turn about z, then moved. */
function Placeable()
{
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");
  placeable.name = "lamp";
  placeable.transform.set([ 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1.5, -2, 123.456789, 1 ]);
  return placeable;
}

test("Round trip, Red: a wrapped matrix (Tr2InteriorPlaceable.transform) as Carbon's embedded TriMatrix", t =>
{
  Install(t);
  const placeable = Placeable();
  const red = RoundTrip("YamlWriter", "YamlReader", placeable);
  assert.notEqual(red.read, null, red.error);
  assert.match(red.text, /transform:\s+type: TriMatrix/);
  assert.equal(red.again, red.text);
  assert.deepEqual(Array.from(red.read.transform), Array.from(placeable.transform));
});

test("Round trip, Graph: a wrapped matrix in its storage form", t =>
{
  Install(t);
  const placeable = Placeable();
  const { graph } = Check(placeable);
  assert.deepEqual(Array.from(graph.read.transform), Array.from(placeable.transform));
  Check(placeable, false);
});

test("Round trip: non-finite floats are written as JSON text and read as 0 (registered)", t =>
{
  Install(t);
  const transform = BeClasses.CreateInstance("EveTransform");
  transform.visibilityThreshold = Infinity;
  transform.translation.set([ NaN, -Infinity, 1 ]);

  const graph = RoundTrip("GraphWriter", "GraphReader", transform);
  assert.equal(graph.text, "{\"_type\":\"EveTransform\",\"visibilityThreshold\":\"Infinity\",\"translation\":[\"NaN\",\"-Infinity\",1]}");
  assert.equal(graph.read.visibilityThreshold, 0);
  assert.deepEqual(Array.from(graph.read.translation), [ 0, 0, 1 ]);
});

test("Round trip: a nullable row of ours holding null", { todo: "no object: no IRoot class in this build has a nullable row (CjsCharacterModifier is a character record, not IRoot, so the writers cannot write it; fable 2's CjsAvatarNextPartData* are not in the private dist)" }, t =>
{
  Install(t);
  const modifier = BeClasses.CreateInstance("CjsCharacterModifier");
  modifier.path = "p";
  modifier.weight = null;
  const graph = RoundTrip("GraphWriter", "GraphReader", modifier, false);
  assert.equal(graph.text, "{\"_type\":\"CjsCharacterModifier\",\"path\":\"p\",\"weight\":null}");
  assert.notEqual(graph.read, null, graph.error);
  assert.deepEqual(Members(graph.read), Members(modifier));
});

test("Round trip: an EveChildMesh", { todo: "held: EveChildMesh.ownedLocatorSets is one of our STD_VECTOR rows, which have no case in Carbon's reader switch; they are decided with SOF, outside this work" }, t =>
{
  Install(t);
  const mesh = BeClasses.CreateInstance("EveChildMesh");
  mesh.name = "child";
  const graph = RoundTrip("GraphWriter", "GraphReader", mesh);
  assert.notEqual(graph.read, null, graph.error);
  assert.deepEqual(Members(graph.read), Members(mesh));
  assert.equal(graph.again, graph.text);
});

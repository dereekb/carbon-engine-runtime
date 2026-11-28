// The fresh Blue readers and writers: a wrapped math member equal to its default is still written, as Carbon writes an
// embedded object whatever it holds (AreEqual<IROOT> is never true, BlueVariable.cpp:274-290). Black and Red write the
// wrapper's embedded object; Graph writes its storage flat.
import assert from "node:assert/strict";
import test from "node:test";
import { install } from "../blue/install.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import "../../npm/dist/character/trinity/interior/Tr2InteriorPlaceable.js";

test("a default Tr2InteriorPlaceable writes its transform in Black, Red and Graph", t =>
{
  t.after(install());
  const placeable = BeClasses.CreateInstance("Tr2InteriorPlaceable");

  const black = BeClasses.CreateInstance("BlackWriter");
  black.WriteObjectToStream(placeable, BeClasses.CreateInstance("MemStream"));
  assert.ok(black.GetStrings().includes("transform"), "Black names the member");
  assert.ok(black.GetStrings().includes("TriMatrix"), "Black writes the embedded wrapper object");

  const red = BeClasses.CreateInstance("YamlWriter").WriteObjectToString(placeable);
  assert.match(red, /^transform:/mu);
  assert.match(red, /type: TriMatrix/u);

  const graph = BeClasses.CreateInstance("GraphWriter").WriteObjectToString(placeable);
  assert.match(graph, /"transform":\[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1\]/u);
});

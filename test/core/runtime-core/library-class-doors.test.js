import assert from "node:assert/strict";
import test from "node:test";
import { CjsLibrary } from "../../../npm/dist/core/index.js";
import { blue } from "../../../npm/dist/blue/index.js";
import "../../support/frameLoop.js";

// CjsLibrary's class doors are thin wrappers over Blue's registry: a class set under a name is what Blue's factory
// creates by that name, so a test can stand a fresh class in for a registered one.
test("SetClass replaces a registered class; GetClass, HasClass and Blue's factory see the replacement", () =>
{
  const library = new CjsLibrary();
  const original = library.GetClass("Tr2FloatParameter");
  assert.equal(library.HasClass("Tr2FloatParameter"), true);
  assert.equal(library.HasClass("NoSuchClass"), false);
  assert.equal(library.GetClass("NoSuchClass"), null);

  class Replacement extends original {}
  try
  {
    library.SetClass("Tr2FloatParameter", Replacement);
    assert.equal(library.GetClass("Tr2FloatParameter"), Replacement);
    assert.equal(blue.classes.CreateInstanceFromName("Tr2FloatParameter").constructor, Replacement);
  }
  finally
  {
    library.SetClass("Tr2FloatParameter", original);
  }

  assert.equal(library.GetClass("Tr2FloatParameter"), original);
});

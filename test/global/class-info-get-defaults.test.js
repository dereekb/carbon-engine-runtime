import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// ClassInfo.getDefaults: one default instance per class, made through the registry on the first ask and kept on the
// class's record until a definition or a registration changes. Carbon's writer makes one per written object
// (IRootWriter.cpp:25-30).

const { ClassInfo } = await ImportDist("blue/index.js");
const { unregisterClass } = await ImportDist("global/blueexposure/registry.js");

test("getDefaults makes a class's default once, through its registration, and remakes it after a definition or a registration", () =>
{
  let made = 0;
  class DefaultsProbe
  {
    value = 1;

    Initialize()
    {
      throw new Error("a default instance is never initialized");
    }
  }
  class DefaultsProbeChild extends DefaultsProbe {}
  const ci = new ClassInfo(DefaultsProbe, { name: "DefaultsProbe" });
  ClassInfo.setData(DefaultsProbe, { exposed: true });
  const createFn = () =>
  {
    made++;
    return new DefaultsProbe();
  };
  ClassInfo.registerClassInfo({ name: "DefaultsProbe", type: DefaultsProbe, createFn, classInfo: ci });

  try
  {
    const defaults = ClassInfo.getDefaults(DefaultsProbe);
    assert.equal(defaults.constructor, DefaultsProbe);
    assert.equal(ClassInfo.getDefaults(DefaultsProbe), defaults, "kept");
    assert.equal(ClassInfo.getDefaults(DefaultsProbeChild), defaults, "a class with no record of its own: its nearest record's");
    assert.equal(made, 1);

    ClassInfo.setData(DefaultsProbe, { description: "changed" });
    const remade = ClassInfo.getDefaults(DefaultsProbe);
    assert.notEqual(remade, defaults, "a definition remakes it");
    assert.equal(ClassInfo.getDefaults(DefaultsProbe), remade);
    assert.equal(made, 2);

    unregisterClass("DefaultsProbe");
    ClassInfo.registerClassInfo({ name: "DefaultsProbe", type: DefaultsProbe, createFn, classInfo: ci });
    assert.notEqual(ClassInfo.getDefaults(DefaultsProbe), remade, "a registration remakes it");
    assert.equal(made, 3);
  }
  finally
  {
    unregisterClass("DefaultsProbe");
    ClassInfo.discard(DefaultsProbe);
  }
});

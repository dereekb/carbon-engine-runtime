// EveStretch3's slot setters register a child only when it is an EveEntity
// (Carbon BlueCastPtr<EveEntity>, EveStretch3.cpp:222-299). EveChildQuad is not
// one (EveChildQuad.h:14-18), so the cast skips it.
import test from "node:test";
import assert from "node:assert/strict";
import { EveStretch3, EveChildQuad, EveChildContainer } from "../../npm/dist/trinity/index.js";

function Registry()
{
  return {
    Register(entity) { entity.registry = this; },
    UnRegister(entity) { entity.registry = null; },
    RegisterComponent() {},
    UnRegisterComponent() {}
  };
}

test("EveStretch3 registers mapped entities only", t =>
{
  const stretch = new EveStretch3();
  stretch.Register(Registry());
  const quad = new EveChildQuad(), container = new EveChildContainer();
  const containerRegister = t.mock.method(container, "Register");
  assert.doesNotThrow(() => stretch.SetSourceObject(quad), "EveChildQuad is not an EveEntity; the cast skips it");
  stretch.SetDestObject(container);
  assert.equal("registry" in quad, false);
  assert.equal(containerRegister.mock.callCount(), 1, "EveChildContainer maps EveEntity");
});

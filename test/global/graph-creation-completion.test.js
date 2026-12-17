import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/graph/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { blue } from "../../npm/dist/blue/index.js";

let events = [];
class Node
{
  name = "";
  peer = null;
  ready = false;
  Initialize()
  {
    events.push(this.name);
    if (this.name === "first") assert.equal(this.peer.ready, true, "dependency initialized first");
    this.ready = true;
  }
}
class Owner { items = []; }
meta.decorateField(Node, "name", type.string);
meta.decorateField(Node, "peer", type.object.ref("CompletionOrderNode"));
meta.define({
  name: "CompletionOrderNode",
  interfaces: [ IInitialize ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "peer", meta.READWRITE | meta.PERSIST ]
  ]
})(Node);
meta.decorateField(Owner, "items", type.list("CompletionOrderNode"));
meta.define({
  name: "CompletionOrderOwner",
  members: [
    [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ]
  ]
})(Owner);
const options = { allowedOrigins: [ ClassInfo.Origin.BLUE, ClassInfo.Origin.BLUE_IMPOSTER, ClassInfo.Origin.CJS ] };

test("creation initializes forward dependencies before their users without reversing independent siblings", () =>
{
  events = [];
  const owner = blue.classes.graph.ClassFrom(Owner, { items: [
    { name: "independent" }, { name: "first", peer: { _ref: "later" } },
    { _type: "CompletionOrderNode", name: "later", _id: "later" }, { name: "last" }
  ] });
  assert.equal(owner.items[1].peer, owner.items[2]);
  assert.deepEqual(events, ["independent", "later", "first", "last"]);
});

test("creation completes cyclic and repeated references once, and honors initialization suppression", () =>
{
  const values = { items: [
    { _type: "CompletionOrderNode", name: "a", _id: "a", peer: { _ref: "b" } },
    { _type: "CompletionOrderNode", name: "b", _id: "b", peer: { _ref: "a" } }, { _ref: "a" }
  ] };
  events = [];
  const root = blue.classes.graph.ClassFrom(Owner, values);
  assert.equal(root.items[0], root.items[2]);
  assert.equal(root.items[1].peer, root.items[0]);
  assert.deepEqual(events, ["b", "a"]);
  events = [];
  blue.classes.graph.ClassFrom(Owner, values, { skipInitialize: true });
  assert.deepEqual(events, []);
});

test("a populated persisted property participates in dependency completion", () =>
{
  class PropertyUser
  {
    _peer = null;
    get peer() { return this._peer; }
    set peer(value) { this._peer = value; }
    Initialize() { assert.equal(this.peer.ready, true); events.push("property"); }
  }
  class Root { user = null; later = null; }
  meta.decorateField(PropertyUser, "peer", type.object.ref("CompletionOrderNode"));
  meta.define({
    name: "CompletionPropertyUser",
    interfaces: [ IInitialize ],
    members: [
      [ meta.PROP_PERSISTED, "peer" ]
    ]
  })(PropertyUser);
  meta.decorateField(Root, "user", type.object.ref("CompletionPropertyUser"));
  meta.decorateField(Root, "later", type.object.ref("CompletionOrderNode"));
  meta.define({
    name: "CompletionPropertyRoot",
    members: [
      [ meta.ATTR, "user", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "later", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  events = [];
  blue.classes.graph.ClassFrom(Root, { user: { peer: { _ref: "later" } }, later: { _type: "CompletionOrderNode", _id: "later", name: "later" } });
  assert.deepEqual(events, ["later", "property"]);
});

test("an initialization failure stops pending completions without leaking into the next operation", () =>
{
  const failure = new Error("initialization failure");
  class Failing extends Node { Initialize() { events.push("failed"); throw failure; } }
  meta.define({ name: "CompletionFailing", chainTo: Node, interfaces: [ IInitialize ] })(Failing);
  events = [];
  assert.throws(() => blue.classes.graph.ClassFrom(Owner, { items: [
    { _type: "CompletionFailing" }, { name: "not reached" }
  ] }), error => error === failure);
  assert.deepEqual(events, ["failed"]);
  events = [];
  blue.classes.graph.ClassFrom(Node, { name: "fresh" });
  assert.deepEqual(events, ["fresh"]);
});

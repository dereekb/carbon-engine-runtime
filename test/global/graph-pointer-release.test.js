import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, INotify } from "../../src/blue/index.js";
import { GraphUpdater } from "../../src/blue/exposure/GraphUpdater.js";
import { Copier } from "../../src/blue/exposure/Copier.js";
import { meta, type, be } from "../../src/global/blueexposure/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../../src/global/consts/resourceHandlerMode.js";

class ChildBase extends INotify
{
  value = 0;
  notices = [];
  _OnNotifyMember(key)
  {
    this.notices.push(key);
    return true;
  }
}
meta.decorateField(ChildBase, "value", type.int32);
be.define({ name: "PointerReleaseBase", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR, "value", be.PERSIST | be.NOTIFY]] })(ChildBase);
class ChildA extends ChildBase
{
}
be.define({ name: "PointerReleaseA", inherit: [ChildBase], chainTo: ChildBase })(ChildA);
class ChildB extends ChildBase
{
}
be.define({ name: "PointerReleaseB", inherit: [ChildBase], chainTo: ChildBase })(ChildB);
class WrongChild extends IRoot
{
}
be.define({ name: "PointerReleaseWrong", inherit: [IRoot], chainTo: IRoot })(WrongChild);
class ResourceChild extends ChildBase
{
  static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
}
be.define({ name: "PointerReleaseResource", inherit: [ChildBase], chainTo: ChildBase })(ResourceChild);

class Owner extends INotify
{
  child = null;
  other = 0;
  notices = [];
  _OnNotifyMember(key)
  {
    this.notices.push([key, this.child, this.other]);
    return true;
  }
}
meta.decorateField(Owner, "child", type.object.ref("PointerReleaseBase"));
meta.decorateField(Owner, "other", type.int32);
be.define({ name: "PointerReleaseOwner", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY], [be.ATTR, "other", be.PERSIST | be.NOTIFY]] })(Owner);

class BoundaryOwner extends Owner
{
  child = null;
}
meta.decorateField(BoundaryOwner, "child", type.object.ref("PointerReleaseBase"));
be.define({ name: "PointerReleaseBoundary", inherit: [Owner], chainTo: Owner, boundaries: ["child"],
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(BoundaryOwner);
class BorrowedOwner extends Owner
{
  child = null;
}
meta.decorateField(BorrowedOwner, "child", type.object.ref("PointerReleaseBase"));
be.define({ name: "PointerReleaseBorrowed", inherit: [Owner], chainTo: Owner, notOwned: ["child"],
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(BorrowedOwner);
class WeakOwner extends Owner
{
  child = null;
}
meta.decorateField(WeakOwner, "child", type.object.weak("PointerReleaseBase"));
be.define({ name: "PointerReleaseWeak", inherit: [Owner], chainTo: Owner,
  members: [[be.ATTR, "child", be.PERSIST | be.NOTIFY]] })(WeakOwner);

class IndexedOwner extends IRoot
{
  slots = [null];
}
meta.decorateField(IndexedOwner, "slots", type.object.ref.array("PointerReleaseBase", 1));
be.define({ name: "PointerReleaseIndexed", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR_INDEX, "first", be.PERSIST, 0, "slots"]] })(IndexedOwner);

// Start only the already composed manager; no Library, content, tick or provider substitution.
const manager = blue.desMan;
await manager.Initialize(blue);
const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
const rowFor = (ctor, key) => ClassInfo.exposeToBlue(ctor).GetAllObjectMembers(mask).find(row => row.key === key);

function withRemovalObservation(body)
{
  assert.equal(blue.desMan, manager);
  assert.equal(manager._pending.length, 0);
  const descriptor = Object.getOwnPropertyDescriptor(manager, "DestructChild"), original = manager.DestructChild;
  const calls = [];
  manager.DestructChild = function (options)
  {
    calls.push({ ...options });
    return original.call(this, options);
  };
  try
  {
    return body(calls);
  }
  finally
  {
    if (descriptor) Object.defineProperty(manager, "DestructChild", descriptor);
    else delete manager.DestructChild;
    manager.ProcessAllPendingDeletes();
  }
}

function checkRemoval(calls, parent, child)
{
  assert.equal(calls.length, 1, "SetValues must route removal through the composed manager");
  assert.equal(calls[0].parent, parent);
  assert.equal(calls[0].member, "child");
  assert.equal(calls[0].child, child);
  assert.equal(calls[0].skipNotify, true);
}

for (const target of ["values", "json"])
{
  const options = { target };

  test(`${target}: pointer null clears and queues the old owned target`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA();
    const input = { child: null };
    assert.equal(owner.SetValues(input, options), true);
    assert.equal(owner.child, null);
    assert.deepEqual(input, { child: null });
    assert.equal(old.IsPendingDestruct(), true);
    assert.equal(old.IsDestructed(), false);
    assert.equal(manager._pending.length, 1);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: pointer boundary clears before immediate ending`, () => withRemovalObservation(calls =>
  {
    const owner = new BoundaryOwner(), old = owner.child = new ChildA(), events = [];
    old.OnDestruct = () =>
    {
      events.push(owner.child);
      return true;
    };
    owner.SetValues({ child: null }, options);
    assert.equal(owner.child, null);
    assert.deepEqual(events, [null]);
    assert.equal(old.IsDestructed(), true);
    assert.equal(manager._pending.length, 0);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: accepted replacement clears old through setter before storing the new target`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [];
    let stored = old;
    Object.defineProperty(owner, "child", {
      get: () => stored,
      set: value =>
      {
        writes.push([value, old.IsPendingDestruct()]);
        stored = value;
      }
    });
    const input = { child: { _type: "PointerReleaseB", value: 7 } }, snapshot = structuredClone(input);
    owner.SetValues(input, options);
    assert.ok(owner.child instanceof ChildB);
    assert.equal(owner.child.value, 7);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(writes, [[null, false], [owner.child, true]]);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: same child identity updates in place without retirement`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA();
    const input = { child: { _type: "PointerReleaseA", _guid: old.GetGuid(), value: 8 } }, snapshot = structuredClone(input);
    assert.equal(owner.SetValues(input, options), true);
    assert.equal(owner.child, old);
    assert.equal(old.value, 8);
    assert.equal(old.IsPendingDestruct(), false);
    assert.equal(old.IsDestructed(), false);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: equal pointer values and null-to-null remain no-ops`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), child = owner.child = new ChildA();
    assert.equal(owner.SetValues({ child: { _type: "PointerReleaseA", value: 0 } }, options), false);
    assert.equal(owner.child, child);
    assert.deepEqual(owner.notices, []);
    assert.equal(child.IsPendingDestruct(), false);
    const empty = new Owner();
    assert.equal(empty.SetValues({ child: null }, options), false);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: invalid replacement is rejected before touching the old slot`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [];
    Object.defineProperty(owner, "child", {
      get: () => old,
      set: value =>
      {
        writes.push(value);
      }
    });
    assert.throws(() => owner.SetValues({ child: { _type: "PointerReleaseWrong" } }, options), TypeError);
    assert.equal(owner.child, old);
    assert.deepEqual(writes, []);
    assert.equal(old.IsPendingDestruct(), false);
    assert.deepEqual(owner.notices, []);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: one final batch sees replacement and other writes despite caller skipNotify false`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), batches = [];
    owner.OnModified = keys =>
    {
      batches.push([keys, owner.child, owner.other]);
      return true;
    };
    owner.SetValues({ child: { _type: "PointerReleaseB", value: 3 }, other: 9 }, { target, skipNotify: false });
    assert.ok(owner.child instanceof ChildB);
    assert.deepEqual(batches, [[ ["child", "other"], owner.child, 9 ]]);
    checkRemoval(calls, owner, old);
    assert.equal(old.IsPendingDestruct(), true);
  }));

  for (const throws of [false, true])
  {
    test(`${target}: final batch ${throws ? "throw" : "refusal"} retains completed writes and release`, () => withRemovalObservation(calls =>
    {
      const owner = new Owner(), old = owner.child = new ChildA(), batches = [], failure = new Error("final batch failure");
      owner.OnModified = keys =>
      {
        batches.push([keys, owner.child, owner.other]);
        if (throws) throw failure;
        return false;
      };
      const change = () => owner.SetValues({ child: { _type: "PointerReleaseB", value: 5 }, other: 11 }, options);
      if (throws) assert.throws(change, error => error === failure);
      else assert.equal(change(), false);
      assert.ok(owner.child instanceof ChildB);
      assert.equal(owner.child.value, 5);
      assert.equal(owner.other, 11);
      assert.deepEqual(batches, [[ ["child", "other"], owner.child, 11 ]]);
      assert.equal(old.IsPendingDestruct(), true);
      checkRemoval(calls, owner, old);
    }));
  }

  test(`${target}: a newly created nested child hears its NOTIFY members`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner();
    owner.SetValues({ child: { _type: "PointerReleaseB", value: 12 } }, options);
    assert.ok(owner.child instanceof ChildB);
    assert.equal(owner.child.value, 12);
    // Rule 5: a new object without IInitialize hears its NOTIFY members (DictReader.cpp:157-168).
    assert.deepEqual(owner.child.notices, ["value"]);
    assert.deepEqual(owner.notices, [["child", owner.child, 0]]);
    assert.deepEqual(calls, []);
  }));

  for (const [label, OwnerType, ChildType] of [["weak", WeakOwner, ChildA], ["borrowed", BorrowedOwner, ChildA], ["resource", Owner, ResourceChild]])
  {
    test(`${target}: ${label} pointer removal never ends or queues its target`, () => withRemovalObservation(calls =>
    {
      const owner = new OwnerType(), old = owner.child = new ChildType();
      old.OnDestruct = () =>
      {
        throw new Error("excluded target must not end");
      };
      owner.SetValues({ child: null }, options);
      assert.equal(owner.child, null);
      assert.equal(old.IsPendingDestruct(), false);
      assert.equal(old.IsDestructed(), false);
      assert.equal(manager._pending.length, 0);
      checkRemoval(calls, owner, old);
    }));
  }

  test(`${target}: actual setter failure retains old target without release or notice`, () => withRemovalObservation(() =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [], failure = new Error("actual pointer setter");
    Object.defineProperty(owner, "child", {
      get: () => old,
      set: value =>
      {
        writes.push(value);
        throw failure;
      }
    });
    assert.throws(() => owner.SetValues({ child: null }, options), error => error === failure);
    assert.deepEqual(writes, [null]);
    assert.equal(owner.child, old);
    assert.equal(old.IsPendingDestruct(), false);
    assert.equal(manager._pending.length, 0);
    assert.deepEqual(owner.notices, []);
  }));

  test(`${target}: replacement setter failure leaves the cleared slot and released old target without rollback`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA(), writes = [], failure = new Error("new reference store failed");
    let stored = old;
    Object.defineProperty(owner, "child", {
      get: () => stored,
      set: value =>
      {
        writes.push({ null: value === null, pending: old.IsPendingDestruct() });
        if (value !== null) throw failure;
        stored = null;
      }
    });
    assert.throws(() => owner.SetValues({ child: { _type: "PointerReleaseB", value: 13 } }, options), error => error === failure);
    assert.deepEqual(owner.notices, []);
    assert.deepEqual(writes, [{ null: true, pending: false }, { null: false, pending: true }]);
    assert.equal(owner.child, null);
    assert.equal(old.IsPendingDestruct(), true);
    assert.equal(old.IsDestructed(), false);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: indexed pointer retains converter storage and delivers its actual owner and declared index`, () => withRemovalObservation(calls =>
  {
    const owner = new IndexedOwner(), old = owner.slots[0] = new ChildA(), storage = owner.slots;
    const row = rowFor(IndexedOwner, "slots"), method = target === "json" ? "ConvertFromJSON" : "ConvertFromValues";
    assert.equal(row.index, 0);
    const descriptor = Object.getOwnPropertyDescriptor(row.variable, method), original = row.variable[method], stores = [];
    row.variable[method] = function (entry, holder, slot, value, ...rest)
    {
      stores.push({ key: entry.key, index: entry.index, owner: holder === owner, storage: holder === owner.slots, slot });
      return original.call(this, entry, holder, slot, value, ...rest);
    };
    try
    {
      assert.equal(owner.SetValues({ slots: [null] }, options), true);
      assert.equal(owner.slots, storage);
      assert.deepEqual(owner.slots, [null]);
      assert.deepEqual(stores, [{ key: "slots", index: 0, owner: false, storage: true, slot: 0 }]);
      assert.equal(old.IsPendingDestruct(), true);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].parent, owner);
      assert.equal(calls[0].member, "slots");
      assert.equal(calls[0].child, old);
      assert.equal(calls[0].index, 0);
      assert.equal(calls[0].skipNotify, true);
    }
    finally
    {
      if (descriptor) Object.defineProperty(row.variable, method, descriptor);
      else delete row.variable[method];
    }
  }));
}

test("raw Carbon pointer conversion preserves its existing direct-store route", () => withRemovalObservation(calls =>
{
  const owner = new Owner(), old = owner.child = new ChildA(), next = new ChildB(), row = rowFor(Owner, "child");
  assert.equal(row.variable.ConvertFromCarbon(row, owner, "child", next), true);
  assert.equal(owner.child, next);
  assert.equal(old.IsPendingDestruct(), false);
  assert.equal(row.variable.ConvertFromCarbon(row, owner, "child", null), true);
  assert.equal(owner.child, null);
  assert.equal(next.IsPendingDestruct(), false);
  assert.deepEqual(owner.notices, []);
  assert.deepEqual(calls, []);
}));

test("native Copier retains old-pointer Unlock and does not use graph removal", () => withRemovalObservation(calls =>
{
  const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA(), releases = [];
  source.child = new ChildB();
  source.child.value = 23;
  old.Unlock = () =>
  {
    releases.push(destination.child);
  };
  assert.equal(new Copier().CopyTo(source, destination), destination);
  assert.ok(destination.child instanceof ChildB);
  assert.notEqual(destination.child, source.child);
  assert.equal(destination.child.value, 23);
  assert.deepEqual(releases, [destination.child]);
  assert.equal(old.IsPendingDestruct(), false);
  assert.deepEqual(calls, []);
}));

test("public graph Copy preserves its existing separate creation and store route", () => withRemovalObservation(calls =>
{
  const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA();
  source.child = new ChildB();
  source.child.value = 24;
  assert.equal(destination.Copy(source), destination);
  assert.ok(destination.child instanceof ChildB);
  assert.notEqual(destination.child, source.child);
  assert.equal(destination.child.value, 24);
  assert.equal(old.IsPendingDestruct(), false);
  assert.deepEqual(calls, []);
}));

class CreationOwner extends Owner
{
  child = new ChildA();
  initialChild = this.child;
}
be.define({ name: "PointerReleaseCreationOwner", inherit: [Owner], chainTo: Owner })(CreationOwner);

for (const target of ["values", "json"])
{
  test(`${target}: raw Update requires a manager before removing an old pointer, ignoring caller option injection`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA();
    assert.throws(() => new GraphUpdater().Update(owner, { child: null }, { target, desMan: manager }), TypeError);
    assert.equal(owner.child, old);
    assert.equal(old.IsPendingDestruct(), false);
    assert.deepEqual(owner.notices, []);
    assert.deepEqual(calls, []);
  }));

  test(`${target}: raw Update receives the actual manager separately from options`, () => withRemovalObservation(calls =>
  {
    const owner = new Owner(), old = owner.child = new ChildA();
    assert.equal(new GraphUpdater().Update(owner, { child: null }, { target }, manager), true);
    assert.equal(owner.child, null);
    assert.equal(old.IsPendingDestruct(), true);
    checkRemoval(calls, owner, old);
  }));

  test(`${target}: absent manager does not block a no-op or initialization of a null pointer`, () => withRemovalObservation(calls =>
  {
    const updater = new GraphUpdater(), owner = new Owner();
    assert.equal(updater.Update(owner, { child: null }, { target }), false);
    assert.equal(updater.Update(owner, { child: { _type: "PointerReleaseB", value: 31 } }, { target }), true);
    assert.equal(owner.child.value, 31);
    assert.equal(updater.Update(owner, { child: { _type: "PointerReleaseB", value: 31 } }, { target }), false);
    assert.deepEqual(calls, []);
  }));

  for (const throws of [false, true])
  {
    test(`${target}: ${throws ? "throwing" : "successful"} Update does not leak retirement into later FromValues or Copy`, () => withRemovalObservation(calls =>
    {
      const updater = new GraphUpdater(), owner = new Owner(), failure = new Error("reuse update failure");
      if (throws)
      {
        owner.OnModified = () =>
        {
          throw failure;
        };
      }
      const update = () => updater.Update(owner, { other: 17 }, { target }, manager);
      if (throws) assert.throws(update, error => error === failure);
      else assert.equal(update(), true);
      assert.equal(owner.other, 17);
      assert.deepEqual(calls, []);
      const created = updater.FromValues({ _type: "PointerReleaseCreationOwner", child: { _type: "PointerReleaseB", value: 32 } }, { target });
      assert.ok(created.child instanceof ChildB);
      assert.notEqual(created.child, created.initialChild);
      assert.equal(created.initialChild.IsPendingDestruct(), false);
      // Rule 5: the new owner, which has no IInitialize, hears its changed NOTIFY member.
      assert.deepEqual(created.notices, [["child", created.child, 0]]);
      assert.deepEqual(created.child.notices, ["value"]);
      const source = new Owner(), destination = new Owner(), old = destination.child = new ChildA();
      source.child = new ChildB();
      source.child.value = 33;
      assert.equal(updater.CopyTo(source, destination), destination);
      assert.ok(destination.child instanceof ChildB);
      assert.equal(destination.child.value, 33);
      assert.notEqual(destination.child, source.child);
      assert.equal(old.IsPendingDestruct(), false);
      assert.deepEqual(calls, []);
    }));
  }
}


class IndexedPairOwner extends INotify
{
  slots = [null, null];
  notices = [];
  _OnNotifyMember(key)
  {
    this.notices.push([key, this.slots[0], this.slots[1]]);
    return true;
  }
}
meta.decorateField(IndexedPairOwner, "slots", type.object.ref.array("PointerReleaseBase", 2));
be.define({ name: "PointerReleaseIndexedPair", inherit: [INotify], interfaces: [INotify], chainTo: INotify,
  members: [[be.ATTR_INDEX, "first", be.PERSIST | be.NOTIFY, 0, "slots"],
    [be.ATTR_INDEX, "second", be.PERSIST | be.NOTIFY, 1, "slots"]] })(IndexedPairOwner);

for (const target of ["values", "json"])
{
  test(`${target}: second declared pointer element releases through its actual index and sends one final batch`, () => withRemovalObservation(calls =>
  {
    const owner = new IndexedPairOwner(), first = owner.slots[0] = new ChildA(), old = new ChildA(), storage = owner.slots;
    let stored = old;
    const writes = [];
    Object.defineProperty(storage, "1", {
      configurable: true,
      get: () => stored,
      set: value =>
      {
        writes.push([value, old.IsPendingDestruct()]);
        stored = value;
      }
    });
    const input = { slots: [{ _type: "PointerReleaseA", value: 0 }, { _type: "PointerReleaseB", value: 44 }] };
    const unchanged = structuredClone(input);
    assert.equal(owner.SetValues(input, { target, skipNotify: false }), true);
    assert.deepEqual(input, unchanged);
    assert.equal(owner.slots, storage);
    assert.equal(storage.length, 2);
    assert.equal(storage[0], first);
    assert.equal(first.IsPendingDestruct(), false);
    assert.ok(storage[1] instanceof ChildB);
    assert.equal(storage[1].value, 44);
    assert.deepEqual(writes, [[null, false], [storage[1], true]]);
    assert.equal(old.IsPendingDestruct(), true);
    assert.deepEqual(owner.notices, [["slots", first, storage[1]]]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].parent, owner);
    assert.equal(calls[0].member, "slots");
    assert.equal(calls[0].index, 1);
    assert.equal(calls[0].child, old);
    assert.equal(calls[0].skipNotify, true);
  }));

  test(`${target}: an undeclared pointer index refuses retirement without clearing its storage`, () => withRemovalObservation(calls =>
  {
    const owner = new IndexedOwner(), old = owner.slots[1] = new ChildA(), storage = owner.slots;
    assert.throws(() => owner.SetValues({ slots: [null, null] }, { target }), TypeError);
    assert.equal(owner.slots, storage);
    assert.equal(storage.length, 2);
    assert.equal(storage[1], old);
    assert.equal(old.IsPendingDestruct(), false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].parent, owner);
    assert.equal(calls[0].member, "slots");
    assert.equal(calls[0].index, 1);
    assert.equal(calls[0].child, old);
    assert.equal(calls[0].skipNotify, true);
  }));
}

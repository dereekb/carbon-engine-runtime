import assert from 'node:assert/strict';
import test from 'node:test';
import { BlueScriptCallback } from '../../npm/dist/blue/exposure/BlueScriptCallback.js';
import { CjsBlueDesMan } from '../../npm/dist/blue/exposure/CjsBlueDesMan.js';
import { TriEventKey } from '../../npm/dist/trinity/curves/key/TriEventKey.js';
test('standalone callback ending releases only its own callable once', () =>
{
  let calls = 0,
    destroys = 0;
  const source = new BlueScriptCallback(() => calls++),
    copy = new BlueScriptCallback(source);
  const destroy = copy.Destroy;
  copy.Destroy = function ()
  {
    destroys++;
    return destroy.call(this);
  };
  const manager = new CjsBlueDesMan();
  manager.FinalDelete(copy);
  manager.FinalDelete(copy);
  assert.equal(copy.IsValid(), false);
  assert.equal(destroys, 1);
  assert.equal(source.IsValid(), true);
  assert.equal(calls, 0);
});
test('event key declares its no-op native destructor without changing GC-owned values', () =>
{
  assert.equal(Object.hasOwn(TriEventKey.prototype, '_Destructor'), true);
  const key = new TriEventKey(),
    fn = () =>
    {},
    args = [1];
  key.callable = fn;
  key.callableArgs = args;
  const manager = new CjsBlueDesMan();
  manager.FinalDelete(key);
  manager.FinalDelete(key);
  assert.equal(key.IsDestructed(), true);
  assert.equal(key.callable, fn);
  assert.equal(key.callableArgs, args);
});

import assert from "node:assert/strict";
import test from "node:test";
import { Tr2StaticResourceBindings } from "../../npm/dist/trinity/shader/index.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { ALResult, Tr2RenderContextALStub, Tr2SamplerDescription, Tr2SamplerStateAL } from "../../npm/dist/trinityal/index.js";
import { ShaderType, Tr2ColorSpace } from "../../npm/dist/global/consts/renderContext/index.js";

function recorder(fail = null)
{
  const calls = [];
  const context = {};
  for (const name of [ "SetSampler", "SetSrvHeapView", "SetUavHeapView", "SetSamplerHeapView" ])
  {
    context[name] = (...args) => { calls.push([ name, ...args ]); return name === fail ? ALResult.E_INVALIDCALL : ALResult.S_OK; };
  }
  return { calls, context };
}

test("static bindings ignore bindless sampler handles and still apply later heap bindings", () =>
{
  const bindings = new Tr2StaticResourceBindings();
  const sampler = new Tr2SamplerStateAL();
  assert.equal(bindings.IsEmpty(), true);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, 100, sampler), false);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, 31, sampler), true);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, 32, sampler), false);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, -1, sampler), false);
  assert.equal(bindings.SetSampler(ShaderType.SHADER_TYPE_COUNT, 1, sampler), false);
  assert.equal(bindings.SetSrvHeapView(ShaderType.PIXEL_SHADER, 4), true);
  const { calls, context } = recorder();
  assert.equal(bindings.Apply(context), ALResult.S_OK);
  assert.deepEqual(calls.map(call => call.slice(0, 3)), [
    [ "SetSampler", ShaderType.PIXEL_SHADER, 31 ],
    [ "SetSrvHeapView", ShaderType.PIXEL_SHADER, 4 ]
  ]);
});

test("samplers and sampler heaps share registers while resource kinds and stages stay distinct", () =>
{
  const bindings = new Tr2StaticResourceBindings();
  const sampler = new Tr2SamplerStateAL();
  bindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler), false);
  bindings.SetSrvHeapView(ShaderType.PIXEL_SHADER, 2);
  bindings.SetUavHeapView(ShaderType.PIXEL_SHADER, 2);
  bindings.SetSampler(ShaderType.VERTEX_SHADER, 2, sampler);
  assert.equal(bindings.SetSamplerHeapView(ShaderType.PIXEL_SHADER, 2), true);
  assert.equal(bindings.SetSamplerHeapView(ShaderType.PIXEL_SHADER, 2), false);
  const { calls, context } = recorder();
  bindings.Apply(context);
  assert.deepEqual(calls.map(call => call.slice(0, 3)), [
    [ "SetSamplerHeapView", ShaderType.PIXEL_SHADER, 2 ],
    [ "SetSrvHeapView", ShaderType.PIXEL_SHADER, 2 ],
    [ "SetUavHeapView", ShaderType.PIXEL_SHADER, 2 ],
    [ "SetSampler", ShaderType.VERTEX_SHADER, 2 ]
  ]);
  assert.equal(bindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler), true);
});

test("static binding application stops at the first actual backend failure", () =>
{
  const bindings = new Tr2StaticResourceBindings();
  bindings.SetSampler(ShaderType.PIXEL_SHADER, 0, new Tr2SamplerStateAL());
  bindings.SetSrvHeapView(ShaderType.PIXEL_SHADER, 1);
  bindings.SetUavHeapView(ShaderType.PIXEL_SHADER, 2);
  const { calls, context } = recorder("SetSrvHeapView");
  assert.equal(bindings.Apply(context), ALResult.E_INVALIDCALL);
  assert.equal(calls.length, 2);
});

test("static bindings retain sampler values across caller reset and copy independently", t =>
{
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  t.after(() => al.Destroy());
  const sampler = al.CreateSamplerState(new Tr2SamplerDescription());
  assert.ok(sampler);
  const implementation = sampler.TrinityALImpl_GetObject();
  const bindings = new Tr2StaticResourceBindings();
  bindings.SetSampler(ShaderType.PIXEL_SHADER, 3, sampler);
  const copy = Tr2StaticResourceBindings.create__Copy(bindings);
  assert.equal(copy.Equals(bindings), true);
  sampler.Destroy();
  const { calls, context } = recorder();
  bindings.Apply(context);
  assert.equal(calls[0][3].TrinityALImpl_GetObject(), implementation);
  bindings.SetSamplerHeapView(ShaderType.PIXEL_SHADER, 3);
  copy.Apply(context);
  assert.equal(calls[1][0], "SetSampler");
  assert.equal(calls[1][3].TrinityALImpl_GetObject(), implementation);
  bindings.Clear();
  assert.equal(bindings.IsEmpty(), true);
  assert.equal(copy.IsEmpty(), false);
  assert.equal(copy.Equals(bindings), false);
  copy.Clear();
  assert.equal(copy.Equals(bindings), true);
});

test("static binding equality preserves insertion order", () =>
{
  const left = new Tr2StaticResourceBindings();
  const right = new Tr2StaticResourceBindings();
  left.SetSrvHeapView(0, 1);
  left.SetUavHeapView(0, 2);
  right.SetUavHeapView(0, 2);
  right.SetSrvHeapView(0, 1);
  assert.equal(left.Equals(right), false);
});

test("context direct bindings preserve explicit overloads, arguments, defaults and results", () =>
{
  const context = new Tr2RenderContext();
  const calls = [];
  const buffer = {};
  const texture = {};
  const sampler = {};
  const specs = [
    [ "SetSrv__BufferAL", [ 0, 4, buffer ], [ 0, 4, buffer ] ],
    [ "SetSrv__TextureAL", [ 1, 5, texture ], [ 1, 5, texture, Tr2ColorSpace.COLOR_SPACE_LINEAR ] ],
    [ "SetSrv__TextureAL", [ 1, 5, texture, Tr2ColorSpace.COLOR_SPACE_SRGB ], [ 1, 5, texture, Tr2ColorSpace.COLOR_SPACE_SRGB ] ],
    [ "SetUav__BufferAL", [ 5, 6, buffer ], [ 5, 6, buffer ] ],
    [ "SetUav__TextureAL", [ 5, 7, texture ], [ 5, 7, texture, 0 ] ],
    [ "SetUav__TextureAL", [ 5, 7, texture, 3 ], [ 5, 7, texture, 3 ] ],
    [ "SetSampler", [ 1, 2, sampler ], [ 1, 2, sampler ] ],
    [ "SetSrvHeapView", [ 1, 3 ], [ 1, 3 ] ],
    [ "SetUavHeapView", [ 5, 3 ], [ 5, 3 ] ],
    [ "SetSamplerHeapView", [ 1, 3 ], [ 1, 3 ] ],
    [ "ResetResourceBindings", [], [] ]
  ];
  context._al = {};
  for (const [ name ] of specs)
  {
    context._al[name] = (...args) => { calls.push([ name, args ]); return ALResult.E_INVALIDCALL; };
  }
  for (const [ name, args, expected ] of specs)
  {
    assert.equal(context[name](...args), ALResult.E_INVALIDCALL);
    assert.deepEqual(calls.at(-1), [ name, expected ]);
  }
  assert.equal(calls.length, specs.length);
});

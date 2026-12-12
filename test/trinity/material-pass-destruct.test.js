import assert from "node:assert/strict";
import test from "node:test";
import { Tr2EffectPassParameters } from "../../npm/dist/trinity/shader/material/Tr2EffectPassParameters.js";
import { Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/index.js";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { ShaderType } from "../../npm/dist/global/consts/renderContext/index.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { blue } from "../../npm/dist/blue/index.js";

test("pass teardown disconnects rerouted parameters and releases owned stage buffers and static bindings", t =>
{
  const context = new Tr2RenderContext();
  context.GetRenderContextAL().CreateDevice();
  const pass = new Tr2EffectPassParameters();
  const parameter = new Tr2Vector4Parameter(), peer = new Tr2Vector4Parameter();
  const destination = vec4.create(), peerDestination = vec4.create();
  parameter.SetValue([1, 2, 3, 4]);
  parameter.SetDestination(destination, 16);
  peer.SetDestination(peerDestination, 16);
  pass.AddReroutable(parameter);
  for (const input of pass.stageInput)
  {
    input.constantBuffer.Create__Size(16, context);
    assert.equal(input.constantBuffer.IsValid(), true);
  }
  const sampler = context.GetRenderContextAL().CreateSamplerState({ minFilter: 2, magFilter: 2, mipFilter: 2, addressU: 1, addressV: 1, addressW: 1 });
  assert.equal(pass.staticBindings.SetSampler(ShaderType.PIXEL_SHADER, 2, sampler), true);
  assert.equal(pass.staticBindings.IsEmpty(), false);
  const inputs = pass.stageInput, rerouted = pass.reroutedParameters, bindings = pass.staticBindings;
  const buffers = inputs.map(input => input.constantBuffer);
  const order = [];
  const setDestination = parameter.SetDestination;
  t.mock.method(parameter, "SetDestination", function(...args)
  {
    order.push("parameter");
    return setDestination.apply(this, args);
  });
  // Member release ends the value members, last declared first: each one's destructor is watched by what it does.
  const clear = bindings.Clear;
  t.mock.method(bindings, "Clear", function(...args)
  {
    order.push("static bindings");
    return clear.apply(this, args);
  });
  for (const [ index, buffer ] of buffers.entries())
  {
    const destroy = buffer.Destroy;
    t.mock.method(buffer, "Destroy", function(...args)
    {
      order.push(index);
      return destroy.apply(this, args);
    });
  }
  try
  {
    assert.equal(blue.desMan.FinalDelete(pass), true);
    assert.deepEqual(order, ["parameter", "static bindings", 5, 4, 3, 2, 1, 0]);
    assert.equal(blue.desMan.FinalDelete(pass), false, "an ended pass is not ended again");
    assert.equal(parameter.IsRerouted(), false);
    parameter.SetValue([5, 6, 7, 8]);
    assert.deepEqual(Array.from(destination), [1, 2, 3, 4]);
    assert.equal(peer.IsRerouted(), true);
    assert.equal(bindings.IsEmpty(), true);
    assert.equal(sampler.IsValid(), true, "the caller still owns its sampler");
    for (const buffer of buffers) assert.equal(buffer.IsValid(), false);
    assert.equal(pass.staticBindings, null, "member release clears the embedded member");
    assert.equal(pass.stageInput, inputs);
    assert.deepEqual(inputs, [], "member release empties the embedded array");
    assert.equal(pass.reroutedParameters, rerouted);
    assert.deepEqual(rerouted, [ parameter ], "borrowed: member release leaves the rerouted parameters alone");
    assert.equal(parameter.IsPendingDestruct(), false, "a borrowed parameter is not handed to the desMan");
  }
  finally
  {
    sampler.Destroy();
    context.GetRenderContextAL().Destroy();
    peer.SetDestination(null, 0);
  }
});

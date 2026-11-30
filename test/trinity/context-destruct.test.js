import assert from "node:assert/strict";
import test from "node:test";
import { Tr2RenderContext } from "../../npm/dist/trinity/core/index.js";
import { Tr2BufferAL, Tr2BufferDescriptionAL } from "../../npm/dist/trinityal/index.js";
import { Tr2GpuUsage, Tr2CpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";

// Carbon's order: ~Tr2RenderContext is implicit (trinity/trinity/Tr2RenderContext.h:84-109), then C++ destroys the
// bases in reverse, Tr2RenderContextAL (h:86) before Tr2RenderContextBase (h:85), whose implicit ~Tr2RenderContextBase
// ends m_perObjectConstantBuffers (h:60) and then m_esm (h:35). So the backend ends before the state manager.
test("context teardown ends the backend before the base's state, preserving a borrowed buffer", t =>
{
  const context = new Tr2RenderContext(), al = context.GetRenderContextAL();
  al.CreateDevice();
  const buffer = al.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 16, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE));
  const peer = new Tr2BufferAL({ copy: buffer });
  const states = context.GetEffectStateManager();
  states.BeginManagedRendering();
  states.ApplyStreamSource(0, buffer, 0, 4);
  buffer.Destroy();
  const destroy = al.Destroy;
  let backendCalls = 0;
  t.mock.method(al, "Destroy", function()
  {
    backendCalls++;
    assert.notEqual(states.GetCurrentValues().streams[0].vertexBuffer, null, "the state manager has not ended yet");
    return destroy.call(this);
  });
  context.Destruct();
  assert.equal(states.GetCurrentValues().streams[0].vertexBuffer, null, "the base's state manager ended after it");
  context.Destruct();
  assert.equal(backendCalls, 1, "Destruct runs once; the second call answers false");
  assert.equal(peer.IsValid(), true);
  peer.Destroy();
});

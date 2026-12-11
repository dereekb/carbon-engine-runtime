import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2LineGraph, TriRenderStep } from "../../npm/dist/trinity/index.js";

test("Tr2LineGraph name and colour accessors", () =>
{
  const graph = new Tr2LineGraph();
  graph.name = "fps";
  assert.equal(graph.GetName(), "fps");

  graph.SetColor([ 0.25, 0.5, 0.75, 1 ]);
  const out = new Float32Array(4);
  assert.equal(graph.GetColor(out), out);
  assert.deepEqual(Array.from(out), [ 0.25, 0.5, 0.75, 1 ]);
  out[0] = 9;
  assert.equal(graph.color[0], 0.25);

  assert.throws(() => graph.Render(1, null), /unported/);
  assert.throws(() => graph.ReleaseResources(0), /unported/);
});

test("TriRenderStep's timer accessors forward to its embedded Tr2ProfileTimer (TriRenderStep.cpp:60-98)", () =>
{
  const calls = [];
  const timer = {};
  for (const name of [ "GetCaptureGpuTime", "SetCaptureGpuTime", "GetCaptureCpuTime", "SetCaptureCpuTime", "GpuTime", "CpuTime", "GetStatName", "SetStatName" ])
  {
    timer[name] = (...args) => { calls.push([ name, ...args ]); return name; };
  }
  const step = { _timer: timer };
  for (const name of [ "GetCaptureGpuTime", "GetCaptureCpuTime", "GpuTime", "CpuTime", "GetStatName" ])
  {
    assert.equal(TriRenderStep.prototype[`_${name}`].call(step), name, name + " answers the timer's");
  }
  for (const name of [ "SetCaptureGpuTime", "SetCaptureCpuTime", "SetStatName" ]) TriRenderStep.prototype[`_${name}`].call(step, name === "SetStatName" ? "step" : true);
  assert.deepEqual(calls.slice(-3), [ [ "SetCaptureGpuTime", true ], [ "SetCaptureCpuTime", true ], [ "SetStatName", "step" ] ]);
});

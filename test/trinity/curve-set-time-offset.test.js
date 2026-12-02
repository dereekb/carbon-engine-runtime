// Ports Carbon's trinity/tests/Python/tests/test_curvesetbindings.py (trinity eb6f0f15): time offset bindings.
import assert from "node:assert/strict";
import test from "node:test";
import {
  Tr2CurveColor,
  Tr2CurveEulerRotation,
  Tr2CurveInterpolation,
  Tr2CurveQuaternion,
  Tr2CurveScalar,
  Tr2CurveVector3,
  Tr2FloatParameter,
  Tr2Vector3Parameter,
  Tr2Vector4Parameter,
  TriCurveSet,
  TriValueBinding
} from "../../npm/dist/trinity/index.js";

const LINEAR = Tr2CurveInterpolation.LINEAR;

// Python's assertAlmostEqual(places=n).
function assertAlmostEqual(actual, expected, places = 4)
{
  assert.ok(Math.round(Math.abs(actual - expected) * 10 ** places) === 0, `expected ${expected}, got ${actual}`);
}

// currentValue == time over [0, 10]
function linearCurve()
{
  const curve = new Tr2CurveScalar();
  curve.AddKey(0, 0, LINEAR);
  curve.AddKey(10, 10, LINEAR);
  return curve;
}

// currentValue == (t, 2t, 3t) over [0, 10]
function linearVectorCurve()
{
  const curve = new Tr2CurveVector3();
  curve.AddKey(0, [ 0, 0, 0 ], LINEAR);
  curve.AddKey(10, [ 10, 20, 30 ], LINEAR);
  return curve;
}

// currentValue == (t, 2t, 3t, 4t) / 10 over [0, 10]
function linearColorCurve()
{
  const curve = new Tr2CurveColor();
  curve.AddKey(0, [ 0, 0, 0, 0 ], LINEAR);
  curve.AddKey(10, [ 1, 2, 3, 4 ], LINEAR);
  return curve;
}

function bind(curveSet, source, sourceAttribute, timeOffset = 0, destination = new Tr2FloatParameter())
{
  const binding = new TriValueBinding();
  binding.sourceObject = source;
  binding.sourceAttribute = sourceAttribute;
  binding.destinationObject = destination;
  binding.destinationAttribute = "value";
  binding.timeOffset = timeOffset;
  // Python's assignment to these NOTIFY members calls OnModified; JavaScript assignment does not.
  binding.OnModified("timeOffset");
  curveSet.AddBinding(binding);
  return destination;
}

function applyAt(curveSet, time)
{
  curveSet.scaledTime = time;
  curveSet.Apply();
}

function setUp()
{
  const curve = linearCurve();
  const curveSet = new TriCurveSet();
  curveSet.AddCurve(curve);
  return { curve, curveSet };
}

test("zero offset copies the curve set's time", () =>
{
  const { curve, curveSet } = setUp();
  const destination = bind(curveSet, curve, "currentValue");
  applyAt(curveSet, 5);
  assertAlmostEqual(destination.value, 5);
});

test("an offset samples the curve at the shifted time", () =>
{
  const { curve, curveSet } = setUp();
  const lagging = bind(curveSet, curve, "currentValue", 2);
  const leading = bind(curveSet, curve, "currentValue", -1.5);
  applyAt(curveSet, 5);
  assertAlmostEqual(lagging.value, 3);
  assertAlmostEqual(leading.value, 6.5);
});

test("an offset binding leaves the shared curve alone", () =>
{
  const { curve, curveSet } = setUp();
  bind(curveSet, curve, "currentValue", 2);
  const plain = bind(curveSet, curve, "currentValue");
  applyAt(curveSet, 5);
  assertAlmostEqual(curve.currentValue, 5);
  assertAlmostEqual(plain.value, 5);
});

test("an offset binding leaves the curve of another curve set alone", () =>
{
  const { curveSet } = setUp();
  const owner = new TriCurveSet();
  const curve = linearCurve();
  owner.AddCurve(curve);
  applyAt(owner, 8);

  const destination = bind(curveSet, curve, "currentValue", 2);
  applyAt(curveSet, 5);

  assertAlmostEqual(destination.value, 3);
  assertAlmostEqual(curve.currentValue, 8);
});

test("an offset samples a vector curve", () =>
{
  const { curveSet } = setUp();
  const curve = linearVectorCurve();
  curveSet.AddCurve(curve);
  const destination = bind(curveSet, curve, "currentValue", 2, new Tr2Vector3Parameter());
  applyAt(curveSet, 5);
  [ 3, 6, 9 ].forEach((expected, i) => assertAlmostEqual(destination.value[i], expected));
});

test("an offset samples one component of a vector curve", () =>
{
  const { curveSet } = setUp();
  const curve = linearVectorCurve();
  curveSet.AddCurve(curve);
  const y = bind(curveSet, curve, "currentValue.y", 2);
  const z = bind(curveSet, curve, "currentValue.z", 2);
  applyAt(curveSet, 5);
  assertAlmostEqual(y.value, 6);
  assertAlmostEqual(z.value, 9);
});

test("an offset samples a color curve", () =>
{
  const { curveSet } = setUp();
  const curve = linearColorCurve();
  curveSet.AddCurve(curve);
  const destination = bind(curveSet, curve, "currentValue", -5, new Tr2Vector4Parameter());
  applyAt(curveSet, 2);
  [ 0.7, 1.4, 2.1, 2.8 ].forEach((expected, i) => assertAlmostEqual(destination.value[i], expected));
});

test("an offset samples a quaternion curve", () =>
{
  // 0 to 90 degrees about z over 10 seconds: halfway is 45 degrees, whether the curve slerps or normalises a lerp.
  const { curveSet } = setUp();
  const curve = new Tr2CurveQuaternion();
  curve.AddKey(0, [ 0, 0, 0, 1 ]);
  curve.AddKey(10, [ 0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4) ]);
  curveSet.AddCurve(curve);
  const destination = bind(curveSet, curve, "currentValue", 2, new Tr2Vector4Parameter());
  applyAt(curveSet, 7);
  [ 0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8) ].forEach((expected, i) => assertAlmostEqual(destination.value[i], expected));
});

test("an offset samples an Euler rotation curve", () =>
{
  const { curveSet } = setUp();
  const curve = new Tr2CurveEulerRotation();
  curve.AddKey(0, [ 0, 0, 0 ], LINEAR);
  curve.AddKey(10, [ 1, 0.5, 0.25 ], LINEAR);
  curveSet.AddCurve(curve);
  const destination = bind(curveSet, curve, "currentValue", 2, new Tr2Vector4Parameter());
  applyAt(curveSet, 7);
  const sampled = Array.from(destination.value);
  // The curve's own value two seconds earlier
  applyAt(curveSet, 5);
  sampled.forEach((actual, i) => assertAlmostEqual(actual, curve.currentValue[i]));
});

test("an offset on a long vector curve finds each channel's key segment", () =>
{
  const curve = new Tr2CurveVector3();
  for (let key = 0; key < 64; key++)
  {
    curve.AddKey(key, [ key, key * 2, key * 3 ], LINEAR);
  }
  const curveSet = new TriCurveSet();
  curveSet.AddCurve(curve);
  const now = bind(curveSet, curve, "currentValue", 0, new Tr2Vector3Parameter());
  const earlier = bind(curveSet, curve, "currentValue", 20, new Tr2Vector3Parameter());
  for (let step = 0; step < 400; step++)
  {
    const time = 20 + step * 0.1;
    applyAt(curveSet, time);
    [ 1, 2, 3 ].forEach((scale, i) => assertAlmostEqual(now.value[i], time * scale, 3));
    [ 1, 2, 3 ].forEach((scale, i) => assertAlmostEqual(earlier.value[i], (time - 20) * scale, 3));
  }
});

test("an offset on a long curve finds the right key segment", () =>
{
  // Sampling one curve at two times far apart keeps missing its cached key segment, so this goes through the
  // curve's key search each time.
  const curve = new Tr2CurveScalar();
  for (let key = 0; key < 64; key++)
  {
    curve.AddKey(key, key * 2, LINEAR);
  }
  const curveSet = new TriCurveSet();
  curveSet.AddCurve(curve);
  const now = bind(curveSet, curve, "currentValue");
  const earlier = bind(curveSet, curve, "currentValue", 20);
  for (let step = 0; step < 400; step++)
  {
    const time = 20 + step * 0.1;
    applyAt(curveSet, time);
    assertAlmostEqual(now.value, time * 2, 3);
    assertAlmostEqual(earlier.value, (time - 20) * 2, 3);
  }
});

test("an offset wraps into the looped time range", () =>
{
  const { curve, curveSet } = setUp();
  const destination = bind(curveSet, curve, "currentValue", 2);
  curveSet.SetTimeRange(0, 4, true);
  applyAt(curveSet, 1);
  // 1 - 2 = -1 wraps to 3 inside [0, 4)
  assertAlmostEqual(destination.value, 3);
});

for (const sameSet of [ false, true ])
{
  test(`a binding callback applying ${sameSet ? "the same" : "another"} curve set preserves the outer binding time and range`, () =>
  {
    const { curve, curveSet } = setUp();
    const nested = sameSet ? curveSet : new TriCurveSet();
    const callback = new TriValueBinding();
    callback.sourceObject = curve;
    callback.destinationObject = new Tr2FloatParameter();
    let entered = false;
    callback.copyValueCallable = () =>
    {
      if (!entered)
      {
        entered = true;
        nested.SetTimeRange(6, 10, true);
        nested.ApplyTime(9);
      }
    };
    callback.Initialize();
    curveSet.AddBinding(callback);
    const destination = bind(curveSet, curve, "currentValue", 2);

    curveSet.SetTimeRange(0, 4, true);
    curveSet.ApplyTime(1);

    assert.equal(entered, true);
    assertAlmostEqual(destination.value, 3); // The outer (1 - 2) wraps into [0, 4), not the nested [6, 10).
  });
}

test("an offset without a range is not wrapped", () =>
{
  const { curve, curveSet } = setUp();
  const destination = bind(curveSet, curve, "currentValue", 2);
  applyAt(curveSet, 7);
  assertAlmostEqual(destination.value, 5);
});

test("an offset on a source that is not a curve copies the value as it stands", () =>
{
  const { curveSet } = setUp();
  const source = new Tr2FloatParameter();
  source.value = 42;
  const destination = bind(curveSet, source, "value", 2);
  applyAt(curveSet, 5);
  assertAlmostEqual(destination.value, 42);
});

test("an offset on a curve attribute other than currentValue is ignored", () =>
{
  const { curve, curveSet } = setUp();
  curve.timeOffset = 0.25;
  const destination = bind(curveSet, curve, "timeOffset", 2);
  applyAt(curveSet, 5);
  assertAlmostEqual(destination.value, 0.25);
});

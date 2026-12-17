import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VARTYPE } from "../../npm/dist/blue/exposure/consts/index.js";
import { EveChildUpdateParams } from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";
import { DroneAgent } from "../../npm/dist/trinity/eve/child/behaviors/DroneAgent.js";
import { FollowASpline } from "../../npm/dist/trinity/eve/child/behaviors/FollowASpline.js";
import { EveSOFDNA } from "../../npm/dist/sof/EveSOFDNA.js";
import { EveUpdateContext } from "../../npm/dist/trinity/eve/EveUpdateContext.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

test("child bone palettes are numeric storage, while direct child-param copy retains the borrowed palette", () =>
{
  const info = ClassInfo.exposeToBlue(EveChildUpdateParams);
  const row = info.storageMembers.find(row => row.key === "bones");
  assert.equal(row.type, VARTYPE.FLOATARRAY);
  assert.equal(info.GetAllObjectMembers(ALL).some(row => row.key === "bones"), false);
  const source = new EveChildUpdateParams(), target = new EveChildUpdateParams();
  assert.equal(source.bones, null);
  source.bones = new Float32Array(24);
  source.boneCount = 2;
  target.Copy(source);
  assert.equal(target.bones, source.bones);
  assert.equal(target.boneCount, 2);
});

for (const [Class, key, array] of [[DroneAgent, "closestAgentInGroup", false], [FollowASpline, "privateTunnels", true]])
{
  test(`${key} keeps a borrowed ref row for its class-backed record`, () =>
  {
    const info = ClassInfo.exposeToBlue(Class);
    const rows = info.GetAllObjectMembers(ALL).filter(row => row.key === key);
    assert.ok(rows.length > 0);
    for (const row of [...rows, ...info.storageMembers.filter(row => row.key === key)])
    {
      assert.equal(row.notOwned, true);
      assert.equal(row.edgeKind, "ref");
      assert.equal(row.type, array ? VARTYPE.STD_VECTOR : VARTYPE.IROOTPTR);
      if (array) assert.equal(row.item.type, VARTYPE.IROOTPTR);
    }
    assert.equal(info.memberTable.some(row => row.key === key), false, "unexposed storage stays unexposed");
  });
}

for (const key of ["hullDatas", "factionData", "raceData", "genericData", "patternData", "layoutData"])
{
  test(`SOF ${key} remains a plain live projection without weak-object metadata`, () =>
  {
    const info = ClassInfo.exposeToBlue(EveSOFDNA), dna = new EveSOFDNA();
    assert.equal(info.storageMembers.some(row => row.key === key), false);
    assert.equal(info.GetEntries(ClassInfo.allEditFlags, ALL).some(row => row.key === key), false);
    const array = key === "hullDatas" || key === "layoutData";
    assert.deepEqual(dna[key], array ? [] : null);
    const record = { name: "selected" }, value = array ? [record] : record;
    dna[key] = value;
    assert.equal(dna[key], value);
  });
}

test("taskGroup remains an untyped borrowed scheduler through its existing setter/getter", () =>
{
  const info = ClassInfo.exposeToBlue(EveUpdateContext), context = new EveUpdateContext();
  assert.equal(info.storageMembers.some(row => row.key === "taskGroup"), false);
  assert.equal(info.GetEntries(ClassInfo.allEditFlags, ALL).some(row => row.key === "taskGroup"), false);
  assert.equal(context.GetTaskGroup(), null);
  const group = { run() {}, wait() {} };
  context.SetTaskGroup(group);
  assert.equal(context.GetTaskGroup(), group);
  context.SetTaskGroup(null);
  assert.equal(context.GetTaskGroup(), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { Tr2Mesh, Tr2MeshArea } from "../../npm/dist/trinity/index.js";


// Carbon Tr2MeshBase::UseWithScreenSize (cpp:578-600) resolves the LOD for the
// reported size and hands that LOD's uv densities to every area material, which
// is what lets the texture streamer pick a mip level.
test("Tr2Mesh.UseWithScreenSize reports the resolved LOD's uv densities to every area material", () =>
{
  const reports = [];
  const requestedSizes = [];
  const MakeArea = name =>
  {
    const area = new Tr2MeshArea();
    area.effect = {
      UsedWithScreenSize: (screenSize, worldRadius, uvDensities) =>
        reports.push({ name, screenSize, worldRadius, uvDensities })
    };
    return area;
  };

  const mesh = new Tr2Mesh();
  mesh.meshIndex = 3;
  mesh.distortionAreas.push(MakeArea("distortion"));
  mesh.decalAreas.push(MakeArea("decal"));
  mesh.opaqueAreas.push(MakeArea("opaque"), MakeArea("opaque 2"));
  mesh.geometry = { IsPrepared: () => false, IsGood: () => true, GetMeshLod__LodIndex: () => null,
    GetMeshLod__ScreenSize(meshIndex, screenSize)
    {
      requestedSizes.push({ meshIndex, screenSize });
      return { uvDensities: [2, 4] };
    }
  };

  mesh.UseWithScreenSize(120, 7);
  assert.deepEqual(requestedSizes, [{ meshIndex: 3, screenSize: 120 }], "the LOD is resolved for the reported size");
  assert.deepEqual(reports.map(entry => entry.name), ["opaque", "opaque 2", "decal", "distortion"], "every area material is told, in batch-type order");
  assert.deepEqual(reports[0], { name: "opaque", screenSize: 120, worldRadius: 7, uvDensities: [2, 4] });
});

test("Tr2Mesh.UseWithScreenSize is inert without a geometry resource or a resolved LOD", () =>
{
  const mesh = new Tr2Mesh();
  const area = new Tr2MeshArea();
  area.effect = { UsedWithScreenSize: () => assert.fail("no material is told") };
  mesh.opaqueAreas.push(area);
  mesh.UseWithScreenSize(120, 7);

  mesh.geometry = { IsPrepared: () => false, IsGood: () => true, GetMeshLod__LodIndex: () => null, GetMeshLod__ScreenSize: () => null };
  mesh.UseWithScreenSize(120, 7);
});

test("Tr2Mesh.UseWithScreenSize survives areas with no material and reports an empty density list", () =>
{
  const seen = [];
  const mesh = new Tr2Mesh();
  const bare = new Tr2MeshArea();
  const live = new Tr2MeshArea();
  live.effect = { UsedWithScreenSize: (...args) => seen.push(args) };

  mesh.opaqueAreas.push(bare, live);
  // An LOD without densities holds an empty list (TriGeometryResLodData); the material then requests the full resolution.
  mesh.geometry = { IsPrepared: () => false, IsGood: () => true, GetMeshLod__LodIndex: () => null, GetMeshLod__ScreenSize: () => ({ uvDensities: [] }) };

  mesh.UseWithScreenSize(50, 2);
  assert.deepEqual(seen, [[50, 2, []]], "only the area carrying a material is told");
});

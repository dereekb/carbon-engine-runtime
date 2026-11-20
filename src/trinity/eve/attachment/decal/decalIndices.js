// Which of a hull's triangles a decal covers.
//
// Carbon does NOT clip geometry to build a decal. It SELECTS whole triangles -
// a broad-phase slab test against the decal's world box, then a
// separating-axis test in the decal's own space - and keeps their original
// indices (`EveSpaceObjectDecal.cpp:592-809`). The decal therefore shares the
// hull's vertex buffer and owns nothing but a filtered index buffer, and no
// vertex is ever created. Anything written elsewhere about clipping is wrong.
//
// TWO DELIBERATE DIFFERENCES FROM CARBON, both representational:
//
//   1. Carbon walks its GPU vertex buffer at `index * bytesPerVertex`, because
//      that is the only form it has. A decoded CMF payload holds separate
//      channels, so positions are read from the position channel directly.
//      Same triangles either way; this simply skips an interleave.
//
//   2. Carbon allocates the result into a shared GPU index buffer as its last
//      step. That is the engine's job here, so this returns CPU indices and
//      leaves the buffer to whoever owns the device.
//
// One Carbon behaviour that is NOT a difference and must be kept: the output is
// always 32-bit. Carbon collects into a `vector<uint32_t>` and allocates stride
// 4 even when the source mesh indexes at 16 bits, so a decal on a small mesh
// still produces a wide buffer.
import { mat4, tri3, vec3 } from "#math";
import { MeshDecalLodData } from "../../../resources/geometry/MeshDecalLodData.js";


/** Carbon's unit decal volume, before the decal matrix places it. */
const UNIT_MIN = Object.freeze([ -1, -1, -1 ]);

/** @see UNIT_MIN */
const UNIT_MAX = Object.freeze([ 1, 1, 1 ]);


/**
 * The world-space bounds of a decal's unit volume.
 *
 * Carbon calls `BoundingBoxTransform` on the unit box, which transforms the
 * eight corners and takes their extent - not the box's own min and max through
 * the matrix, which would be wrong under rotation.
 *
 * The corner transform goes through `vec3.transformMat4`, which IS Carbon's
 * `TransformCoord` on the shared byte layout. Row-vector Carbon and
 * column-vector gl-matrix agree for a single matrix and disagree for every
 * composition, so the one place worth being explicit is which of the two this
 * is. See the carbon-math-conventions skill.
 *
 * The `[-1, 1]` box is not arbitrary: it is the same box the decal's own
 * projection uses, dotting the position with rows 1 and 2 of the inverse decal
 * matrix (measured).
 *
 * @param {mat4} decalMatrix Places the unit volume in the hull's space.
 * @returns {{min: number[], max: number[]}} Axis-aligned world bounds.
 */
export function DecalWorldBounds(decalMatrix)
{
    const min = [ Infinity, Infinity, Infinity ];
    const max = [ -Infinity, -Infinity, -Infinity ];
    const corner = vec3.create();

    for (let index = 0; index < 8; index++)
    {
        vec3.set(
            corner,
            (index & 1) ? UNIT_MAX[0] : UNIT_MIN[0],
            (index & 2) ? UNIT_MAX[1] : UNIT_MIN[1],
            (index & 4) ? UNIT_MAX[2] : UNIT_MIN[2]
        );
        vec3.transformMat4(corner, corner, decalMatrix);

        for (let axis = 0; axis < 3; axis++)
        {
            if (corner[axis] < min[axis]) min[axis] = corner[axis];
            if (corner[axis] > max[axis]) max[axis] = corner[axis];
        }
    }

    return { min, max };
}

/**
 * How many components the position channel carries per vertex.
 *
 * Asked of the declaration rather than inferred from the channel length: a
 * mesh whose trailing vertices are unindexed would infer the wrong stride, and
 * a wrong stride reads a decal's triangles from the wrong vertices entirely.
 *
 * @param {Array<object>} decl Vertex declaration.
 * @returns {number|null} Component count, or null when the declaration has no position.
 */
function PositionComponents(decl)
{
    if (decl === null) return null;
    for (let i = 0; i < decl.length; i++)
    {
        const element = decl[i];
        if (element.usage === "Position" && (element.usageIndex ?? 0) === 0)
        {
            return element.elementCount ?? null;
        }
    }

    return null;
}

/**
 * The complete authored index stream when retained, otherwise concatenated
 * groups, matching the buffer submitted by packIndexBuffer.
 *
 * @param {object} lod Decoded LOD.
 * @returns {ArrayLike<number>} Flat index list.
 */
function lodIndices(lod)
{
    if (lod.indexBuffer) return lod.indexBuffer;
    const flat = [];

    const groups = lod.indices ?? [];
    for (let i = 0; i < groups.length; i++)
    {
        const faces = groups[i].faces ?? [];
        for (let j = 0; j < faces.length; j++) flat.push(faces[j]);
    }

    return flat;
}

/**
 * Selects the triangles of one LOD that a decal covers.
 *
 * @param {object} lod Decoded LOD carrying `indices` and `vertex`.
 * @param {mat4} decalMatrix Places the unit decal volume.
 * @param {mat4} inverseDecalMatrix Its inverse, for the oriented test.
 * @param {object} [bounds] Precomputed world bounds, to avoid redoing them per LOD.
 * @param {Array<object>} [decl] Vertex declaration, which states the position
 *   component count. Three is assumed only when no declaration is given.
 * @returns {number[]} Selected indices, three per covered triangle.
 */
export function SelectDecalTriangles(lod, decalMatrix, inverseDecalMatrix, bounds = null, decl = null)
{
    const positions = lod.vertex ? lod.vertex.position : null;

    // No positions is not a failure. Carbon returns from a dozen conditions in
    // this function and commits no batch, and a decal on geometry that has not
    // arrived is the ordinary first-frame case rather than a broken asset.
    if (positions === null || positions.length === 0) return [];

    const indices = lodIndices(lod);

    if (indices.length < 3) return [];

    const { min, max } = bounds ?? DecalWorldBounds(decalMatrix);
    const triangle = tri3.create();
    const selected = [];

    const stride = PositionComponents(decl) ?? 3;

    for (let at = 0; at + 2 < indices.length; at += 3)
    {
        const a = indices[at] * stride;
        const b = indices[at + 1] * stride;
        const c = indices[at + 2] * stride;

        tri3.fromVertices(
            triangle,
            [ positions[a], positions[a + 1], positions[a + 2] ],
            [ positions[b], positions[b + 1], positions[b + 2] ],
            [ positions[c], positions[c + 1], positions[c + 2] ]
        );

        if (!tri3.intersectsBoundsCarbon(triangle, min, max)) continue;
        if (!tri3.intersectsOrientedBoxCarbon(triangle, inverseDecalMatrix)) continue;

        selected.push(indices[at], indices[at + 1], indices[at + 2]);
    }

    return selected;
}

/**
 * Builds the decal geometry for every LOD of a mesh.
 *
 * The shape mirrors Carbon's `MeshDecalData`: one `{startIndex,
 * primitiveCount}` per LOD addressing a single concatenated index buffer, so a
 * draw picks its LOD by offset rather than by owning a buffer each.
 *
 * @param {object} mesh Decoded mesh carrying `lods`.
 * @param {mat4} decalMatrix Places the unit decal volume.
 * @param {mat4} inverseDecalMatrix Its inverse.
 * @returns {{lods: Array<{startIndex: number, primitiveCount: number}>, indices: Uint32Array}}
 */
export function BuildDecalGeometry(mesh, decalMatrix, inverseDecalMatrix)
{
    const bounds = DecalWorldBounds(decalMatrix);

    // The declaration belongs to the MESH, not a LOD: a LOD varies which
    // triangles it draws, not what a vertex is.
    const decl = mesh.decl ?? mesh.vertexElements ?? null;
    const lods = [];
    const all = [];

    for (let i = 0; i < mesh.lods.length; i++)
    {
        const lod = mesh.lods[i];
        const selected = SelectDecalTriangles(lod, decalMatrix, inverseDecalMatrix, bounds, decl);

        // The start index is recorded even for a LOD that selected nothing, so
        // a zero primitive count is what says "this LOD is not covered" -
        // exactly as Carbon records it, and the reason GetBatches tests the
        // count rather than the buffer.
        // Carbon: MeshDecalLodData buffer, its m_startIndex and m_primitiveCount set (EveSpaceObjectDecal.cpp:782-786).
        const lodData = new MeshDecalLodData();
        lodData.startIndex = all.length;
        lodData.primitiveCount = selected.length / 3;
        lods.push(lodData);

        for (let j = 0; j < selected.length; j++)
        {
            const index = selected[j];
            all.push(index);
        }
    }

    return { lods, indices: new Uint32Array(all) };
}

/**
 * The static index lists each cached geometry was built from, copied per LOD. An entry built by triangle selection has
 * none recorded.
 *
 * Ours: Carbon keys its cache on the volume alone, see FindCachedDecalGeometry.
 */
const decalGeometryLists = new WeakMap();

/**
 * Whether recorded lists equal a decal's: both none, or the same LOD count, lengths and values.
 *
 * @param {Array<Array<number>>|null|undefined} recorded The entry's lists.
 * @param {Array<Array<number>>|null} staticIndexBuffers The decal's per-LOD lists, or null for none.
 * @returns {boolean} Whether they match.
 */
function DecalListsEqual(recorded, staticIndexBuffers)
{
    if (!recorded || !staticIndexBuffers) return !recorded && !staticIndexBuffers;
    if (recorded.length !== staticIndexBuffers.length) return false;

    for (let lod = 0; lod < recorded.length; lod++)
    {
        const kept = recorded[lod];
        const list = staticIndexBuffers[lod] ?? [];

        if (kept.length !== list.length) return false;

        for (let at = 0; at < list.length; at++)
        {
            if (kept[at] !== (list[at] >>> 0)) return false;
        }
    }

    return true;
}

/**
 * Records the static index lists a cached geometry was built from, so FindCachedDecalGeometry matches it only for a
 * decal carrying the same lists.
 *
 * Ours: see FindCachedDecalGeometry.
 * @param {object} entry The cached geometry.
 * @param {Array<Array<number>>|null} staticIndexBuffers The per-LOD lists it was built from, or null for a selection.
 * @returns {object} The same entry.
 */
export function RecordCachedDecalLists(entry, staticIndexBuffers)
{
    if (staticIndexBuffers) decalGeometryLists.set(entry, staticIndexBuffers.map(lod => Array.from(lod ?? [], value => value >>> 0)));
    else decalGeometryLists.delete(entry);

    return entry;
}

/**
 * Finds an already-built decal geometry for the same volume and the same static lists.
 *
 * Carbon caches these on the MESH, keyed by the inverse decal matrix
 * (`EveSpaceObjectDecal.cpp:620-631`), so two decals occupying the same volume
 * select the same triangles once. A hull carrying eleven decals is the ordinary
 * case, and the selection walks every triangle of every LOD.
 *
 * Ours: an entry also matches only when its recorded static lists equal the decal's (both none, or the same
 * lengths and values). Carbon's static lists come from the SOF and are a function of the volume, so the matrix alone
 * is a full key there; a decal placed at runtime chooses its own lists (scene-director's face picking), so one volume
 * can carry different lists, and keying on the matrix alone would hand the second decal the first one's triangles.
 * Decals sharing a volume and the same lists (ships of one hull) still share one allocation.
 * @param {Array<object>} cached Existing entries.
 * @param {mat4} inverseDecalMatrix Volume to match.
 * @param {Array<Array<number>>|null} [staticIndexBuffers=null] The decal's per-LOD lists, or null for a selection.
 * @returns {object|null} The matching entry, or null.
 */
export function FindCachedDecalGeometry(cached, inverseDecalMatrix, staticIndexBuffers = null)
{
    for (let i = 0; i < cached.length; i++)
    {
        const entry = cached[i];
        if (mat4.exactEquals(entry.inverseDecalMatrix, inverseDecalMatrix) && DecalListsEqual(decalGeometryLists.get(entry), staticIndexBuffers))
        {
            return entry;
        }
    }

    return null;
}

/**
 * How many decals hold each cached geometry. Ours: Carbon's decal holds its geometry through a shared_ptr
 * (m_decalGeometry); JavaScript has no destructor, so this count stands in for the shared_ptr's own.
 */
const decalGeometryUsers = new WeakMap();

/**
 * Counts one more decal holding a cached geometry.
 *
 * Ours: the shared_ptr copy Carbon makes when a decal takes the mesh's geometry.
 * @param {object} entry The cached geometry.
 * @returns {object} The same entry.
 */
export function AcquireCachedDecalGeometry(entry)
{
    decalGeometryUsers.set(entry, (decalGeometryUsers.get(entry) ?? 0) + 1);
    return entry;
}

/**
 * Lets go of one decal's hold on a cached geometry; with the last hold gone, removes the entry from the mesh's cache
 * and frees its index allocation.
 *
 * Ours: Carbon places hull decals once, from authored data, so its mesh cache stays as large as the hull's decal set.
 * A decal placed, moved or removed at runtime builds a new volume every time, and without this each one would leave an
 * allocation behind on the shared mesh. An entry no longer in the cache (a caller emptied it and freed the
 * allocations itself) is left alone, so the allocation is never freed twice.
 *
 * Ours: frees what Carbon's shared_ptr frees with its last copy.
 * @param {Array<object>|null} cached The mesh's cache the entry was taken from.
 * @param {object} entry The cached geometry.
 * @returns {boolean} Whether the entry was removed and its allocation freed.
 */
export function ReleaseCachedDecalGeometry(cached, entry)
{
    const users = (decalGeometryUsers.get(entry) ?? 1) - 1;

    if (users > 0)
    {
        decalGeometryUsers.set(entry, users);
        return false;
    }

    decalGeometryUsers.delete(entry);

    const index = cached ? cached.indexOf(entry) : -1;

    if (index === -1) return false;

    cached.splice(index, 1);

    const allocation = entry.indexBuffer;

    if (allocation._parent !== null) allocation._parent.Free(allocation);

    const reversed = entry.reversedIndexBuffer;

    if (reversed && reversed._parent !== null) reversed._parent.Free(reversed);

    return true;
}

/**
 * Builds decal geometry from index lists the SOF already computed.
 *
 * THIS IS THE PATH A SHIP TAKES. Every decal on a shipped hull arrives with
 * `staticIndexBuffers` populated - all eleven of af1_t1's do, five to seven
 * groups each - and Carbon checks for them FIRST, falling back to triangle
 * selection only behind the `g_buildDecalBuffers` global
 * (`EveSpaceObjectDecal.cpp:196-207`). Selection is for a decal placed at
 * runtime; this is for one that shipped.
 *
 * Two details are Carbon's and are easy to get wrong:
 *
 *   - The lists are indexed by the LOD's ORIGINAL index, not by its position in
 *     the mesh's LOD list. LOD generation can drop parts of a model, so the two
 *     diverge.
 *   - An out-of-range original index STOPS the loop rather than skipping that
 *     LOD. Carbon's own comment explains why: precomputed decal LODs omit any
 *     LOD whose index buffer came out empty, so the absence marks the end of
 *     the precomputed set rather than a hole in it.
 *
 * @param {object} mesh Decoded mesh carrying `lods`.
 * @param {Array<Array<number>>} staticIndexBuffers Per-LOD index lists.
 * @returns {{lods: Array<{startIndex: number, primitiveCount: number}>, indices: Uint32Array}}
 */
export function BuildStaticDecalGeometry(mesh, staticIndexBuffers)
{
    const buffers = staticIndexBuffers ?? [];
    const lods = [];
    const all = [];

    let position = 0;

    for (let i = 0; i < mesh.lods.length; i++)
    {
        const lod = mesh.lods[i];
        // A decoded CMF payload carries its LODs as authored, so the position
        // IS the original index unless something upstream says otherwise.
        const originalIndex = lod.originalLodIndex ?? position;

        if (originalIndex >= buffers.length) break;

        const buffer = buffers[originalIndex] ?? [];

        // Carbon: MeshDecalLodData decalLod (EveSpaceObjectDecal.cpp:876-880).
        const lodData = new MeshDecalLodData();
        lodData.startIndex = all.length;
        lodData.primitiveCount = Math.trunc(buffer.length / 3);
        lods.push(lodData);

        for (let j = 0; j < buffer.length; j++)
        {
            const index = buffer[j];
            all.push(index);
        }

        position += 1;
    }

    return { lods, indices: new Uint32Array(all) };
}

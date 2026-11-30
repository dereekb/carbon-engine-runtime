// Source: trinity/trinity/Resources/TriGeometryRes.h:146-159
// Source: trinity/trinity/Resources/TriGeometryRes.cpp:22 (s_nextId)
import { type, meta } from "#schema";

// Carbon's `static std::atomic<uint64_t> s_nextId` (h:158), defined as 1 (cpp:22).
let s_nextId = 1;

/**
 * Carbon AudioGeometryResData (TriGeometryRes.h:146-159): a
 * mesh sent to carbon-audio as Wwise geometry. Each load gets a new ID, so a
 * reload registers again.
 *
 * Nothing fills one yet: Carbon's ExtractAudioGeometry (TriGeometryRes.cpp:2314-2373, TriGeometryRes.extractAudioGeometry),
 * which builds it while CreateMeshesFromCMFFile runs, is not ported.
 *
 * @carbon
 */
export class AudioGeometryResData
{

  /**
   * m_id (uint64_t, h:149): taken from s_nextId in the constructor (h:152-155).
   *
   * @carbon
   */
  id = s_nextId++;

  /**
   * m_data (Tr2AudGeometryData, h:150): the vertices, indices and bounds sent
   * to carbon-audio. Carbon holds it by value; it is null here until a loader
   * fills it, because Tr2AudGeometryData is the audio layer's and trinity may
   * not import it (layers.json).
   *
   * @carbon
   */
  data = null;

}

meta.decorateField(AudioGeometryResData, "id", type.uint64);
meta.decorateField(AudioGeometryResData, "data", type.object.embed("Tr2AudGeometryData"));
meta.define("AudioGeometryResData")(AudioGeometryResData);

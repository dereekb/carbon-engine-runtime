// Source: trinity/trinity/Resources/TriGrannyRes.h
// Dropped reference shape. JavaScript CMF channel decoding replaces this helper.
// Verify fields against format-carbon resources/CmfVertexReader.json.

/**
 * Retained-only reference shape mirroring Carbon's CMF vertex-element pointer-lookup helper, superseded by the JavaScript CMF format's channel decoding.
 *
 * Carbon: CmfVertexReader (trinity/trinity/Resources/TriGrannyRes.h:10)
 */
export class CmfVertexReader
{

  /** posElem (cmf::VertexElement*) */
  posElem = null;

  /** normElem (cmf::VertexElement*) */
  normElem = null;

  /** tanElem (cmf::VertexElement*) */
  tanElem = null;

  /** binormElem (cmf::VertexElement*) */
  binormElem = null;

  /** pkdTanElem (cmf::VertexElement*) */
  pkdTanElem = null;

  /** pkdLegElem (cmf::VertexElement*) */
  pkdLegElem = null;

}

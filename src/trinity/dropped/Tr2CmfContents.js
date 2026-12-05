// Source: trinity/trinity/Resources/Tr2CmfContent.h
// Dropped reference shape. CjsCmfFormat replaces this native section-lifetime helper.
// Verify fields against format-carbon resources/Tr2CmfContents.json.

/**
 * Retained-only reference shape mirroring Carbon's native CMF section lifetime and decompression holder, superseded by `CjsCmfFormat`'s bounded section access and typed-array data.
 *
 * Carbon: Tr2CmfContents (trinity/trinity/Resources/Tr2CmfContent.h:7)
 */
export class Tr2CmfContents
{

  /** section (cmf::Section) */
  section = null;

  /** data (std::unique_ptr<uint8_t[]>) */
  data = null;

  /** m_sections (std::vector<Section>) */
  sections = [];

}

// Source: imageio/include/Tr2ImageHandler.h (Metadata, MetadataStrings)
import { Cutout } from "./Cutout.js";

/**
 * `ImageIO::Metadata` - what an image file carries besides its pixels.
 *
 * Carbon: ImageIO::Metadata (imageio/include/Tr2ImageHandler.h:40-44)
 *
 * @carbon
 */
export class Metadata
{
  /**
   * cutout - the PNG cutout rectangle; the whole image by default.
   *
   * @carbon
   */
  cutout = new Cutout();

  /**
   * metadata - `MetadataStrings`: key/value pairs from the CCP-META trailer.
   *
   * @carbon
   */
  metadata = [];
}

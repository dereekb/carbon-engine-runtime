// Source: imageio/include/Tr2ImageHandler.h (Cutout)


/**
 * `ImageIO::Cutout` - the normalized sub-rectangle a PNG can declare.
 *
 * Carbon: ImageIO::Cutout (imageio/include/Tr2ImageHandler.h:18-34)
 *
 * @carbon
 */
export class Cutout
{
  /**
   * x - left edge, 0..1.
   *
   * @carbon
   */
  x = 0;

  /**
   * y - top edge, 0..1.
   *
   * @carbon
   */
  y = 0;

  /**
   * width - 0..1.
   *
   * @carbon
   */
  width = 1;

  /**
   * height - 0..1.
   *
   * @carbon
   */
  height = 1;
}

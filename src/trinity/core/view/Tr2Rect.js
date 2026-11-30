// Source: trinity/trinity/include/Rect.h
import { meta } from "#schema";

/**
 * Carbon's plain integer rectangle: its left, top, right and bottom edges. Carbon declares no initializers
 * (`Rect.h:7-13`), so each edge takes its type's neutral value. The struct has no Blue exposure; TriRect, which takes
 * it as a second base, maps the edges.
 *
 * Carbon: Tr2Rect (trinity/trinity/include/Rect.h:7)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2Rect"
})
export class Tr2Rect
{
  /**
   * Left edge (native int32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  left = 0;

  /**
   * Top edge (native int32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  top = 0;

  /**
   * Right edge (native int32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  right = 0;

  /**
   * Bottom edge (native int32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  bottom = 0;
}

// Source: trinity/trinity/include/Tr2Curve.h
import { meta } from "#schema";

/**
 * Carbon's curve key template `Tr2Key<T>`: a key's time, its value of type T and its interpolation. It has no base, no
 * constructor and no Blue exposure; the keys that take it as a second base (Tr2MatrixKey, Tr2ScalarExprKey) declare
 * its members themselves, with T's type, and map them in their own exposure.
 *
 * Carbon: Tr2Key (trinity/trinity/include/Tr2Curve.h:25-32)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2Key"
})
export class Tr2Key
{
  /**
   * m_time (float). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  time = 0;

  /**
   * m_value (T). T is the template parameter; each key declares its own copy with T's type and default.
   * @type {*}
   * @carbon
   */
  value = null;

  /**
   * m_interpolation (Interpolation, Tr2Curve.h:15-23). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  interpolation = 0;
}

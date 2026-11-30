import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve.h
// Source: trinity/trinity/Curves/Tr2BoneMatrixCurve_Blue.cpp
// Source: trinity/trinity/include/Tr2Curve.h
import { mat4 } from "#math/mat4";
import { type } from "#schema";
import { Tr2Key } from "./Tr2Key.js";


/**
 * One key of a matrix curve: a time in seconds and the 4x4 matrix value at that time. Its members come from its second
 * base, Tr2Key<Matrix>; its constructor is empty (Tr2BoneMatrixCurve.h:23-25).
 */
@be.define({
  name: "Tr2MatrixKey",
  // Tr2BoneMatrixCurve.h:17-19: the C++ base list, in Carbon's order.
  inherit: [ IRoot, Tr2Key ],
  // Tr2BoneMatrixCurve_Blue.cpp:11-16, in Carbon's order.
  members: [
    [ be.ATTR, "time", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2MatrixKey extends IRoot
{
  // Inherited from Tr2Key (Tr2Curve.h:29-31), T = Matrix; Tr2BoneMatrixCurve_Blue.cpp:14-16 maps time and value, so
  // the types are on these copies.

  /** Key time in seconds. */
  @type.float32
  time = 0;

  /** Owned matrix storage; each key has a distinct buffer. Matrix's default constructor is identity. */
  @type.mat4
  value = mat4.create();

  /** Key interpolation; not mapped (Tr2BoneMatrixCurve_Blue.cpp:15 is commented out). */
  interpolation = 0;
}

// Native own query table; no inherited exposure chain.

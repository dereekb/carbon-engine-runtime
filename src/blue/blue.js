// Source: blue/include/IBlueResMan.h:135, blue/include/IBluePaths.h:49,
//   blue/include/IBlueOS.h:226, blue/src/BlueResMan.cpp:99-124.
// The holder starts no service on import.

import { CjsBlue } from "./services/CjsBlue.js";

/** Shared service references; the public Blue entry composes its resource manager. */
export const blue = new CjsBlue();

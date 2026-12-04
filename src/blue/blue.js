// Source: blue/include/IBlueResMan.h:135, blue/include/IBluePaths.h:49,
//   blue/include/IBlueOS.h:226, blue/src/BlueResMan.cpp:99-124.
// Shared definitions are available before application startup. Each enum
// registers at its defining module; the holder starts no service on import.
import "../global/consts/graphics/trinityEnums.js";
import "../global/consts/trinity.js";
import "../global/consts/renderContext/presentation.js";
import "../global/consts/renderContext/window.js";
import "../global/consts/renderContext/formats.js";
import "../global/consts/renderContext/upscaling.js";
import "../global/consts/renderContext/resources.js";

import { CjsBlue } from "./services/CjsBlue.js";

/** Shared service references; the public Blue entry composes its resource manager. */
export const blue = new CjsBlue();

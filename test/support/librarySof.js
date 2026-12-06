// TEST HELPER, not a runtime API.
//
// The library always starts its SOF door (cjs.sof), whose start reads generic.black through resMan. A test that
// starts the library without SOF content imports this to leave the door unstarted for its process, as the retired
// `sof: null` start option did. Tests of the door's own start do not import it.
import { cjs } from "../../npm/dist/core/index.js";

cjs.sof.Initialize = async () => cjs.sof;

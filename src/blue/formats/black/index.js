// Black objects load through resMan: LoadObject builds each object from the BlackReader its GetReaderForStream makes
// for the file, and BlackReader asks only Blue's class registry (blue.classes) for each class, so a class Blue lacks
// fails the read. CjsBlackFormat's payload and json outputs read a file's authored records as plain data, for
// Graphene's SOF draft store until it moves to cjs.sof.
export { CjsBlackFormat } from "./CjsBlackFormat.js";

export { BlackWriter } from "./BlackWriter.js";

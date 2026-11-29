// Ours: registers the fresh classes in place of the library's classes of the same names, through Blue's class
// registry, so everything Blue creates or casts by those names is the fresh class. It does not reach what is made
// without the registry: the library's owners construct their structure lists directly (`new BlueStructureList(Item)`),
// so those stay the library's. Classes whose names the library does not use register when their modules load; these
// skip registration (`skipRegistration`) until this runs.
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import "../../npm/dist/blue/exposure/BlueClasses.js";
import { IRootWriter } from "./IRootWriter.js";
import { BlueStructureList } from "./BlueStructureList.js";
import { BlackWriter } from "./BlackWriter.js";
import { BlackReader } from "./BlackReader.js";
import { YamlWriter } from "./YamlWriter.js";
import { YamlReader } from "./YamlReader.js";
import { GraphWriter } from "./GraphWriter.js";
import { GraphReader } from "./GraphReader.js";

/**
 * The fresh classes that replace a library class of the same name.
 *
 * @type {Array<{name: string, type: Function}>}
 */
const replacements = [
  { name: "IRootWriter", type: IRootWriter },
  { name: "BlueStructureList", type: BlueStructureList },
  { name: "BlackWriter", type: BlackWriter },
  { name: "BlackReader", type: BlackReader },
  { name: "YamlWriter", type: YamlWriter },
  { name: "YamlReader", type: YamlReader },
  { name: "GraphWriter", type: GraphWriter },
  { name: "GraphReader", type: GraphReader }
];

/**
 * Registers every replacement in place of the library's class of its name, all at once.
 *
 * @returns {function(): void} Puts the library's classes back.
 */
export function install()
{
  // A library class not yet loaded has no registration to put back.
  const previous = replacements.map(({ name }) => BeClasses.GetClassRegistration(name)).filter(registration => registration !== null);
  BeClasses.UnregisterClasses(replacements);
  BeClasses.RegisterClasses(replacements);

  return function restore()
  {
    BeClasses.UnregisterClasses(replacements);
    BeClasses.RegisterClasses(previous);
  };
}

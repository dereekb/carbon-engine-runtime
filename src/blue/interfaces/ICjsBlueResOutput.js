// Ours: one place written files can go - the output side of the res file
// systems (IBlueResFileSystem.js).
//
// Carbon writes a file through `ResFile::CreateW`, which asks the paths
// service for a disk path (`BluePaths::ResolvePathForWritingW`, the local file
// system's, BluePaths.cpp:96-99; BlueResFile2.cpp:62-85). A browser has no
// disk, so a writer hands the bytes to `CjsBlueResOutputs` and an output
// decides where they go: memory, a Node host's disk, a download.
//
// Each output class DECLARES, as a static, the protocols it takes
// (`protocols`), as each file system class declares the ones it serves.
import { meta } from "#schema";

/**
 * `ICjsBlueResOutput` - one place written files go.
 *
 * Modelled on: IBlueResFileSystem (blue/include/IBlueResFileSystem.h:9)
 */
export class ICjsBlueResOutput
{
  /**
   * The protocols this output takes (`res`...), compared with
   * `BlueFileUtil.getResProtocol` of a path, as `IBlueResFileSystem.protocols`.
   *
   * @type {string[]|null}
   */
  static protocols = null;

  /**
   * `Write` - stores the file's bytes at the path.
   *
   * @abstract
   * @param {string} _path Res path.
   * @param {Uint8Array} _bytes The file.
   * @returns {Promise<void>} Settles when the bytes are stored.
   */
  Write(_path, _bytes) {}
}

meta.decorateMethod(ICjsBlueResOutput, "Write", meta.abstract);

meta.interface("ICjsBlueResOutput")(ICjsBlueResOutput);

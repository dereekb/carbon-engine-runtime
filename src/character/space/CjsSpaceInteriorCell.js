import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * A cell of `CjsSpaceInterior`: a placeholder until our own interior cell class exists. It holds nothing and is not
 * built; the Incarna `Tr2InteriorCell` it stands in for is kept locally, untracked.
 *
 * Ours: current Carbon has no interior cell (removed with `Tr2InteriorCell` in trinity 24d033fa).
 */
@meta.define({
  name: "CjsSpaceInteriorCell",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsSpaceInteriorCell extends IRoot
{

  /** The cell's name. */
  @type.string
  name = "disabled";
}

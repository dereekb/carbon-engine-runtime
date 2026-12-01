import { blue } from "#blue";
import { TriD3DRenderState } from "#consts/graphics";
import { mat4 } from "#math/mat4";
import { TriVariableContentType } from "../../../trinity/generated/trinityCore/enums.js";
import { Tr2InteriorCell } from "../interior/Tr2InteriorCell.js";
import { Tr2ShaderMaterial } from "../shader/Tr2ShaderMaterial.js";

/**
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */

/**
 * The Caldari captain's quarters balcony from Incarna content: the eight
 * walkway pieces of its kit, placed as one assembly in one Tr2InteriorCell.
 *
 * Each piece is a `Tr2InteriorStatic` from build 1142708's content, which
 * tools-core's Incarna overlay serves under the current build. Loading it puts
 * in each area the Tr2Effect its Incarna material becomes, drawing the shipped
 * Incarna shader (`graphics/shaders/compiled/dx11/*.fxt`, translated in
 * memory). The kits' floor plates are glass (`Base_Glassl_01_Walkway_01_Cal`,
 * `…_Walkway_03_Cal` and walkway_04's `Base_Glass_01_Walkway_03_Cal` are the
 * walking surfaces), drawn with the transparent Incarna shaders.
 *
 * The pieces are the statics of one Tr2InteriorCell (`build`). The lighting is
 * left out through the cell's own store (`irradiance`, `lightAccumulation`),
 * and the solid areas write depth (`writeDepth`).
 *
 * Ours: Carbon has no Incarna balcony builder (searched `balcony` and
 * `modular_walkway` over Carbon's source: only resource-index test data names
 * them). Moved from Graphene's character preview, behaviour unchanged, so the
 * interior stage and the space interior build it through one door.
 */
export class CjsIncarnaBalcony
{

  /**
   * Makes a solid area's Incarna shader write depth.
   *
   * Its passes author `ZWRITEENABLE` 0: Incarna drew a `_NormalDepth` pre-pass
   * first, which laid the depth down, and the preview draws no such pass, so
   * nothing occluded anything. Without that one authored state each pass draws
   * on the standard opaque states underneath it, which write depth; the glass
   * keeps its authored states and tests against that depth. The passes belong to
   * the effect's shared resource, so every area drawing that shader changes; the
   * rebuild re-registers their render states from the authored ones.
   *
   * @param {Tr2Effect} effect A solid area's `Tr2Effect`, its resource loaded.
   * @returns {void}
   */
  static writeDepth(effect)
  {
    const zWrite = TriD3DRenderState.D3DRS_ZWRITEENABLE;
    const shader = effect.effectResource.GetShader(effect.options);
    for (const technique of shader.GetEffect().techniques)
    {
      for (const pass of technique.passes)
      {
        pass.renderStateValues = pass.renderStateValues.filter(entry => entry.state !== zWrite);
      }
    }
    effect.RebuildCachedData();
  }

  /**
   * Loads the balcony's pieces and gathers them into one Tr2InteriorCell, the
   * object a Tr2InteriorScene draws statics through (its `cells`).
   *
   * `root` places the whole assembly; each piece sits at `root` applied after
   * its own offset along x, written as the piece's `rotation` and
   * `worldPosition` in the cell's space, as Carbon's statics are placed. The
   * pieces load one after another, and the two walkway_02 copies must come back
   * as separate objects.
   *
   * The cell's store is complete before the first piece joins, since a piece
   * binds its effects under that store as it joins.
   *
   * @param {mat4} root Where the assembly sits; rotation and translation only.
   * @returns {Promise<Tr2InteriorCell>} The cell holding the placed pieces, geometry loaded.
   * @throws {Error} When a piece cannot be loaded, or loads as an object already placed.
   */
  static async build(root)
  {
    const resMan = blue.resMan;
    // Loaded first, so each piece comes back with its areas' effect paths set.
    await Tr2ShaderMaterial.loadShaderLibrary(resMan);

    const cell = new Tr2InteriorCell();
    cell.name = "Balcony_Cal";
    cell.irradianceTexturePath = CjsIncarnaBalcony.irradiance;
    cell.Initialize();
    await resMan.Ready(cell.irradianceTexture);
    cell.Update(0);
    const accumulation = resMan.GetResource(CjsIncarnaBalcony.lightAccumulation);
    await resMan.Ready(accumulation);
    cell.GetVariableStore().RegisterVariableInternal("LightAccumulationMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, accumulation);

    const placed = [];
    for (const [ name, x ] of CjsIncarnaBalcony.pieces)
    {
      const path = CjsIncarnaBalcony.kit + name + ".black";
      const piece = await resMan.LoadObject(path);
      // LoadObject answers null for a failed read, having logged why (as Carbon's does).
      if (!piece) throw new Error(`Cannot load balcony piece ${path}`);
      if (placed.includes(piece)) throw new Error(`Balcony piece ${name} loaded as an object already placed`);
      await Promise.all([ piece.GetGeometryResource(), ...piece.detailMeshes.map(mesh => mesh.GetGeometryResource()) ]
        .map(geometry => resMan.Ready(geometry)));

      // Placed once its geometry is in, so the move rebuilds the piece's world box from it.
      // Carbon order (row-vector): offset * root, the offset first.
      const scratch = CjsIncarnaBalcony.scratch, mat4_0 = scratch.mat4_0, mat4_1 = scratch.mat4_1;
      mat4.multiply(mat4_1, root, mat4.fromTranslation(mat4_0, [ x, 0, 0 ]));
      mat4.getRotation(piece.rotation, mat4_1);
      mat4.getTranslation(piece.worldPosition, mat4_1);
      piece.OnModified("worldPosition");

      for (const mesh of piece.detailMeshes)
      {
        for (const area of mesh.opaquePrepassAreas)
        {
          const effect = area.GetMaterialInterface();
          await resMan.Ready(effect.effectResource);
          CjsIncarnaBalcony.writeDepth(effect);
        }
      }
      cell.AddStatic(piece);
      placed.push(piece);
    }
    return cell;
  }

  /**
   * Where the assembly sits relative to the character: walkway_04's octagonal
   * deck (its centre about 14.5 m along the assembly, its floor 0.7 m up) under
   * the character's feet, and the assembly's +x, towards the faceplate
   * walkway_07, turned to +z, the way the balcony camera looks. Both values are
   * estimates to be tuned by eye.
   *
   * @returns {mat4} The root transform for `build`.
   */
  static root()
  {
    // Carbon order (row-vector): translation * rotationY, the translation first.
    const root = mat4.create(); // alloc: returned to the caller
    mat4.rotateY(root, root, -Math.PI / 2);
    mat4.translate(root, root, [ -14.5, -0.7, 0 ]);
    return root;
  }

  /** The class's registered name; never `Function.name`. Not on the graph. */
  static className = "CjsIncarnaBalcony";

  /** Scratch for placing a piece in `build`, between its awaits. */
  static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create() };

  /** The Caldari walkway kit's folder. */
  static kit = "res:/graphics/interior/caldari/modular_walkway/";

  /**
   * Each piece's name in the kit and its position along +x, in metres, in the
   * assembly, in the order they load and join the cell.
   *
   * Most sit at their gr2 connector: the negated x of the `Target_` model's
   * initial placement. The connector's y is not used; the decks of 03 and 04
   * only line up without it. The second walkway_02 fills the gap before
   * walkway_05, exactly one piece long. The stair, walkway_06, sits beside
   * walkway_04's bridge, the one stretch free of pipes.
   *
   * @type {Array<[ string, number ]>}
   */
  static pieces = [
    [ "walkway_01_cal", 0 ],
    [ "walkway_02_cal", 0 ],
    [ "walkway_02_cal", 5.25 ],
    [ "walkway_03_cal", 3.5 ],
    [ "walkway_04_cal", 8.75 ],
    [ "walkway_05_cal", 10.5 ],
    [ "walkway_06_cal", 10.25 ],
    [ "walkway_07_cal", 17.5 ]
  ];

  /**
   * The inputs the Incarna shaders light with, set so that they add no light.
   * Their pixel stage multiplies the surface by the light pre-pass's
   * accumulation (`LightAccumulationMap`) plus the irradiance (`IrradianceMap`),
   * and adds its glow. With the first black and the second white it draws the
   * surface's own colour and glow. A Tr2Effect reads both from its variable
   * store, because the materials set neither.
   *
   * Both live in the balcony's cell, never in the global store: the cell's
   * store is where Carbon's statics found their irradiance (Tr2InteriorCell),
   * and a variable there reaches only the cell's statics, so the balcony leaves
   * the scene's and the space scene's globals as they are. `IrradianceMap` is
   * the cell's own light map, set through `irradianceTexturePath`;
   * `LightAccumulationMap` is a scene variable in Carbon, and the cell's store
   * shadows it for the balcony alone.
   */
  static irradiance = "dynamic:/color/1,1,1,1";

  /** The cell's `LightAccumulationMap`: black, so the light pre-pass adds nothing (`irradiance`). */
  static lightAccumulation = "dynamic:/color/0,0,0,1";

}

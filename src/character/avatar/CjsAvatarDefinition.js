import "../model/source/CjsCharacterRecipeModifier.js";

/**
 * @typedef {import("./CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 * @typedef {import("../model/source/CjsCharacterRecipeModifier.js").CjsCharacterRecipeModifier} CjsCharacterRecipeModifier
 */

/**
 * A definition's values as plain data (`CjsAvatarDefinition.GetValues`).
 * @typedef {Object} CjsAvatarDefinitionValues
 * @property {string} sex The sex.
 * @property {number} scale The character's uniform scale (`CjsAvatarDefinition.scale`).
 * @property {Object<string, *>[]} modifiers Each recipe modifier no part applies, its members.
 * @property {Object<string, Object<string, *>>} parts Each part's members, by part type name.
 */


/**
 * One character's recipe as objects: its sex, which picks the rule set and is fixed when the character is made, and
 * one part per part type. A controller owns it; the avatar never reads it.
 *
 * Its parts tell it of a change through their back-reference, which sets its bit and nothing more, as a sprite tells
 * its container (`Tr2Sprite2dContainerBase::SetChildDirty`, `Tr2Sprite2dContainer.cpp:35-42`). The controller reads
 * the bit and each part's own flag. Ours.
 */
export class CjsAvatarDefinition
{

    /** The class's registered name; never `Function.name`. A controller's recipe, not on the graph. */
    static className = "CjsAvatarDefinition";

    /** @type {string} The sex the character was made with; it picks the rule set and its default DNA. */
    sex = "";

    /**
     * The character's uniform scale, which makes it taller or shorter: a plain value, which the controller writes into
     * the avatar's transform (`CjsAvatarController.SetScale`, through Carbon's `Tr2IntSkinnedObject::SetScaling`) and
     * which builds nothing. A definition the avatar factory makes takes the catalogue's `defaultScale`; the range a
     * panel offers is the generic's `scale` value range (`CjsAvatarController.GetValueRangeData`).
     * @type {number}
     */
    scale = 1;

    /**
     * The recipe's entries that no part applies, as read: an entry whose path is in no part type's category, one no
     * option of its part type presets, one a later entry for the same part type replaces, one over a part that is
     * not overridable, and a face shape its utility shapes weight too. The other face and body shapes are the archetype
     * part's sculpt (`CjsAvatarPart.sculpt`), not kept here. Each is logged when read; none is dropped when read. The fitting applies the entries below the
     * utility-shape folder as requests (`CjsAvatarRules.fitting`): they describe the outfit as read, so the controller
     * drops them once an edit changes a worn part (`CjsAvatarController._DropRecipeShapes`), and keeps the rest.
     * @type {CjsCharacterRecipeModifier[]}
     */
    modifiers = [];

    /** @type {Map<string, CjsAvatarPart>} The parts, by part type name. */
    _parts = new Map();

    /** @type {boolean} Set when any part changes; cleared by the controller once read. */
    _dirty = false;

    /**
     * The part for one part type, or null when it has none.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarPart|null}
     */
    GetPart(partType)
    {
        return this._parts.get(partType) ?? null;
    }

    /**
     * Sets the part for one part type and gives it its back-reference.
     * @param {string} partType The part type's name.
     * @param {CjsAvatarPart} part The part.
     * @returns {void}
     */
    SetPart(partType, part)
    {
        part._definition = this;
        this._parts.set(partType, part);
    }

    /**
     * The part types that have a part, in the order they were set.
     * @returns {string[]}
     */
    GetPartTypeNames()
    {
        return Array.from(this._parts.keys());
    }

    /**
     * Called by a part when one of its `NOTIFY` members changes: sets this definition's bit, as a container marks
     * itself (`Tr2Sprite2dContainerBase::SetChildDirty`, `Tr2Sprite2dContainer.cpp:35-42`). A definition has no parent
     * to tell.
     * @param {CjsAvatarPart} part The part that changed.
     * @returns {void}
     */
    SetChildDirty(part)
    {
        this._dirty = true;
    }

    /**
     * Whether any part changed since the controller last read the bit.
     * @returns {boolean}
     */
    IsDirty()
    {
        return this._dirty;
    }

    /**
     * The definition's values as plain data, which the caller owns: its sex, its scale, each modifier's values
     * (`GetValues`, every persisted member, defaults included) and each part's values (`CjsAvatarPart.GetValues`, every
     * persisted member, defaults included, so not the editor state `customColorsKept`), by part type name, in the order
     * they were set. A controller loads them back (`CjsAvatarController.LoadValues`).
     *
     * Ours: the Blue wrappers' `GetValues` (every member; runtime `src/wrap/README.md`), for a definition, which is not on
     * the graph.
     * @param {object} [options] Handed to each part's and modifier's `GetValues` (`skipGUIDs`).
     * @returns {CjsAvatarDefinitionValues} A new object.
     */
    GetValues(options)
    {
        const parts = {};
        for (const [ name, part ] of this._parts) parts[name] = part.GetValues(options);
        return { sex: this.sex, scale: this.scale, modifiers: this.modifiers.map(modifier => modifier.GetValues(options)), parts };
    }

    /**
     * Clears the bit once the controller has read the parts' flags, as a container clears its own after it rebuilds
     * (`Tr2Sprite2dContainer.cpp:202`). The parts' flags are each part's own.
     * @returns {void}
     */
    ClearDirty()
    {
        this._dirty = false;
    }

}

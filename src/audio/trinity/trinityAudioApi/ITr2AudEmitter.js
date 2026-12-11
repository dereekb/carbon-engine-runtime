import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinityaudioapi/include/ITr2AudEmitter.h
//
// The contract audio2 exposes for an audio emitter. Carbon makes all fourteen
// methods PURE VIRTUAL; AudEmitter (via AudGameObjResource) implements every
// one, yet until this file existed the interface was only a name in five
// schema fields, so callers hedged the surface one method at a time.
//
// Signature notes against the header:
// - Carbon splits std::string (name) from std::wstring (prefix, event, RTPC
//   and switch names); JavaScript has one string type.
// - Carbon's `Initialize(name, prefix, position)` is Initialize__WithParameters
//   here: JavaScript has no overloads, and the no-argument `Initialize` is
//   IInitialize's, which readers call. It returns nothing, as in Carbon.
// - `SendEvent` returns the playing id (Carbon's unsigned int), 0 when
//   invalid.

import { meta } from "#schema";

/** Contract for an audio emitter the runtime can position, name and drive. */
@be.interface({
  name: "ITr2AudEmitter",
  inherit: [ IRoot ]
})
export class ITr2AudEmitter extends IRoot
{

  /**
   * Carbon's `Initialize(name, prefix, position)` (ITr2AudEmitter.h:14):
   * prepares the emitter with its name, event prefix and initial position.
   *
   * @abstract
   * @param {string} _name The emitter's name.
   * @param {string} _prefix The event-name prefix.
   * @param {Float32Array} _position Initial world position.
   * @carbon
   */
  @meta.abstract
  Initialize__WithParameters(_name, _prefix, _position) {}

  /**
   * Sets the emitter's orientation and position.
   *
   * @abstract
   * @param {Float32Array} _front Forward vector.
   * @param {Float32Array} _top Up vector.
   * @param {Float32Array} _position World position.
   * @returns {number} A status code.
   * @carbon
   */
  @meta.abstract
  SetPosition(_front, _top, _position) {}

  /**
   * Renames the emitter.
   *
   * @abstract
   * @param {string} _name The new name.
   * @carbon
   */
  @meta.abstract
  SetName(_name) {}

  /**
   * Sets the event-name prefix.
   *
   * @abstract
   * @param {string} _prefix The new prefix.
   * @carbon
   */
  @meta.abstract
  SetPrefix(_prefix) {}

  /**
   * Posts a one-shot event on this emitter.
   *
   * @abstract
   * @param {string} _name The event's name.
   * @param {boolean} [_bypassPrefix] Whether to skip the prefix.
   * @returns {number} The playing id, or 0 when the post failed.
   * @carbon
   */
  @meta.abstract
  SendEvent(_name, _bypassPrefix = false) {}

  /**
   * Sets one switch group to a state.
   *
   * @abstract
   * @param {string} _switchGroup The group's name.
   * @param {string} _switchState The state's name.
   * @returns {boolean} Whether the switch applied.
   * @carbon
   */
  @meta.abstract
  SetSwitch(_switchGroup, _switchState) {}

  /**
   * Sets one RTPC value.
   *
   * @abstract
   * @param {string} _rtpcName The parameter's name.
   * @param {number} _rtpcValue Its new value.
   * @returns {boolean} Whether the parameter applied.
   * @carbon
   */
  @meta.abstract
  SetRTPC(_rtpcName, _rtpcValue) {}

  /**
   * Scales the emitter's attenuation radius.
   *
   * @abstract
   * @param {number} _scalingFactor The scaling factor.
   * @returns {boolean} Whether the factor applied.
   * @carbon
   */
  @meta.abstract
  SetAttenuationScalingFactor(_scalingFactor) {}

  /**
   * The emitter's name.
   *
   * @abstract
   * @returns {string} The name.
   * @carbon
   */
  @meta.abstract
  GetName() {}

  /**
   * Tells the emitter whether its owner is visible.
   *
   * @abstract
   * @param {boolean} _visible Whether the owner is visible.
   * @carbon
   */
  @meta.abstract
  SetVisibility(_visible) {}

  /**
   * Silences the emitter.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  Mute() {}

  /**
   * Restores the emitter after Mute.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  Unmute() {}

  /**
   * Forces the emitter's culling state to be re-evaluated.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  ForceCullingStateChange() {}

  /**
   * Releases a forced culling state.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  ReleaseForcedCullingState() {}
}

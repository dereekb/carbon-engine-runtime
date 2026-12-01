// Source: trinity/trinity/EnumFilter.h
import { meta, type } from "#schema";

/**
 * Carbon EnumFilter: a set of enum values stored as bits, bit `value` standing
 * for the enum value `value`. The lights use it to say under which quality
 * settings they are active, cast shadows or reflect (Tr2Light.h:42,50;
 * Tr2LightManager.h:51-54). LightData's castsShadows is still held as the
 * shipped PerLightShadowSetting (LightData.js), so only the other two use it.
 *
 * Carbon: EnumFilter (trinity/trinity/EnumFilter.h:13-60)
 *
 * @adapted Carbon's template takes the enum and a storage type; JavaScript has no
 *   templates, and every Carbon instantiation keeps the default uint8_t storage
 *   (Tr2Light.h:42,50; Tr2LightManager.h:53), so the filter is always eight bits.
 *
 * Carbon's `operator|( const EnumFilter& other )` (EnumFilter.h:32-35) is not
 * ported: its body builds the result through the `Enum` constructor, which an
 * `enum class` cannot convert to from the storage type, so no instantiation in
 * Carbon compiles it, and nothing calls it.
 *
 * @carbon
 */
@meta.define({
  name: "EnumFilter",
  members: [
    [ meta.ATTR, "filter", meta.PERSISTONLY ]
  ]
})
export class EnumFilter
{

  /**
   * m_filter (StorageType) = 0 (EnumFilter.h:59). Public in Carbon so that a
   * MAP_ATTRIBUTE can map it.
   *
   * @carbon
   */
  @type.uint8
  filter = 0;

  /**
   * Carbon's `EnumFilter( Enum value )` (EnumFilter.h:19-23): a filter with
   * only `value`'s bit set. Carbon's range assert is debug-only and not ported.
   *
   * @adapted StorageType is fixed at uint8_t (the class's adaptation), so the bits are masked to eight.
   * @param {number} value The enum value.
   * @returns {EnumFilter} The new filter.
   * @carbon
   */
  static create__Value(value)
  {
    const result = new EnumFilter();
    result.filter = (1 << value) & 0xff;
    return result;
  }

  /**
   * Carbon's defaulted copy (EnumFilter.h:18): the bits are copied.
   *
   * @renamed operator=
   * @implemented
   * @param {EnumFilter} other The filter to copy.
   * @returns {EnumFilter} this
   * @carbon
   */
  Copy(other)
  {
    this.filter = other.filter;
    return this;
  }

  /**
   * Carbon's `operator|=( Enum value )` (EnumFilter.h:25-30): sets `value`'s bit.
   *
   * @renamed operator|=
   * @adapted StorageType is fixed at uint8_t (the class's adaptation), so the bits are masked to eight.
   * @param {number} value The enum value.
   * @returns {EnumFilter} this
   * @carbon
   */
  OrAssign(value)
  {
    this.filter = (this.filter | (1 << value)) & 0xff;
    return this;
  }

  /**
   * Carbon's `operator|( Enum value )` (EnumFilter.h:37-42): a copy of this
   * filter with `value`'s bit set.
   *
   * @renamed operator|
   * @implemented
   * @param {number} value The enum value.
   * @returns {EnumFilter} The new filter.
   * @carbon
   */
  Or__Value(value)
  {
    return new EnumFilter().Copy(this).OrAssign(value);
  }

  /**
   * Carbon HasBit (EnumFilter.h:44-48): whether `value`'s bit is set.
   *
   * @adapted StorageType is fixed at uint8_t (the class's adaptation), so the bits are masked to eight.
   * @param {number} value The enum value.
   * @returns {boolean} True when the filter holds the value.
   * @carbon
   */
  HasBit(value)
  {
    return (this.filter & (1 << value) & 0xff) !== 0;
  }

  /**
   * Carbon AllBits (EnumFilter.h:51-56): a filter with every bit set.
   *
   * @adapted StorageType is fixed at uint8_t (the class's adaptation), so every bit is 0xff, Carbon's ~uint8_t( 0 ).
   * @returns {EnumFilter} The new filter.
   * @carbon
   */
  static allBits()
  {
    const result = new EnumFilter();
    result.filter = 0xff;
    return result;
  }

}

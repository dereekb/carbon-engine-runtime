// Source: core/include/CcpStatistics.h
// Source: core/CcpStatistics.cpp
import { CcpStatisticsType_t } from "../consts/ccpStatistics.js";
import { CcpStatistics } from "./CcpStatistics.js";

/**
 * A named statistic: the raw value code changes during a frame, the value captured from it once a frame, and the peak
 * the raw value reached. It registers itself with `CcpStatistics` when made. A time entry keeps fixed-point
 * microseconds and reads back in seconds; the integer `Add` and `Set` take microseconds, their double forms seconds.
 *
 * Carbon: CcpStaticStatisticsEntry (core/include/CcpStatistics.h:36-83)
 * Its body: core/CcpStatistics.cpp:96-264.
 *
 * @adapted no atomics: each JavaScript realm has one thread and its own entries. The values are numbers, exact to 2^53
 *   where Carbon's are uint64: one taken below zero stays negative where Carbon's wraps.
 * @adapted no destructor: Carbon's unregisters the entry (cpp:108-111); an owner that ends one calls
 *   `CcpStatistics.Unregister`. Capture plots nothing to Tracy (cpp:123-136).
 */
export class CcpStaticStatisticsEntry
{
    /** The fixed-point scale of a time value: microseconds (SCALING_FACTOR_FOR_TIME, cpp:11). */
    static SCALING_FACTOR_FOR_TIME = 1000000.0;

    /** @type {boolean} m_resetPerFrame (h:68-69): whether the raw value is set to 0 on every capture. */
    _resetPerFrame = false;

    /** @type {number} m_type (h:71): a `CcpStatisticsType_t`. */
    _type = CcpStatisticsType_t.CST_COUNTER_HIGH;

    /** @type {string} m_name (h:72). */
    _name = "";

    /** @type {string} m_description (h:73). */
    _description = "";

    /** @type {number} m_value (h:75-76): the captured value. */
    _value = 0;

    /** @type {number} m_raw (h:78-79): the raw value, which may change many times a frame. */
    _raw = 0;

    /** @type {number} m_peak (h:81-82): the highest raw value since the peak was reset. */
    _peak = 0;

    /**
     * Makes an entry and registers it (cpp:96-106).
     * @param {string} name The name.
     * @param {boolean} resetPerFrame Whether the raw value is set to 0 on every capture.
     * @param {number} type A `CcpStatisticsType_t`.
     * @param {string} description The description.
     */
    constructor(name, resetPerFrame, type, description)
    {
        this._name = name;
        this._description = description;
        this._resetPerFrame = resetPerFrame;
        this._type = type;
        CcpStatistics.Register(this);
    }

    /**
     * Takes the raw value as the value; an entry reset per frame starts its raw value again at 0 (cpp:113-137).
     * @returns {void}
     * @carbon
     */
    Capture()
    {
        const value = this._raw;
        this._value = value;
        if (this._resetPerFrame) this._raw = 0;
    }

    /**
     * Adds 1 (cpp:139-143).
     * @returns {void}
     * @carbon
     */
    Inc()
    {
        ++this._raw;
        this.UpdatePeak();
    }

    /**
     * Takes 1 away, leaving the peak (cpp:145-148).
     * @returns {void}
     * @carbon
     */
    Dec()
    {
        --this._raw;
    }

    /**
     * Adds an integer: a time's in microseconds (cpp:150-154).
     * @param {number} d The integer.
     * @returns {void}
     * @carbon
     */
    Add(d)
    {
        this._raw += d;
        this.UpdatePeak();
    }

    /**
     * Adds a double: a time's in seconds, scaled to microseconds; truncated toward zero (cpp:156-168).
     * @param {number} d The value.
     * @returns {void}
     * @carbon
     */
    Add__double(d)
    {
        const fixedPointValue = Math.trunc(this._type === CcpStatisticsType_t.CST_TIME ? d * CcpStaticStatisticsEntry.SCALING_FACTOR_FOR_TIME : d);
        this.Add(fixedPointValue);
    }

    /**
     * Sets an integer: a time's in microseconds (cpp:170-174).
     * @param {number} d The integer.
     * @returns {void}
     * @carbon
     */
    Set(d)
    {
        this._raw = d;
        this.UpdatePeak();
    }

    /**
     * Sets a double: a time's in seconds, scaled to microseconds; truncated toward zero (cpp:176-188).
     * @param {number} d The value.
     * @returns {void}
     * @carbon
     */
    Set__double(d)
    {
        const fixedPointValue = Math.trunc(this._type === CcpStatisticsType_t.CST_TIME ? d * CcpStaticStatisticsEntry.SCALING_FACTOR_FOR_TIME : d);
        this.Set(fixedPointValue);
    }

    /**
     * The peak, a time's in seconds (cpp:190-200).
     * @returns {number}
     * @carbon
     */
    GetPeak()
    {
        return this._type === CcpStatisticsType_t.CST_TIME ? this._peak / CcpStaticStatisticsEntry.SCALING_FACTOR_FOR_TIME : this._peak;
    }

    /**
     * Sets the peak to 0 (cpp:202-205).
     * @returns {void}
     * @carbon
     */
    ResetPeak()
    {
        this._peak = 0;
    }

    /**
     * The description (cpp:207-210).
     * @returns {string}
     * @carbon
     */
    GetDescription()
    {
        return this._description;
    }

    /**
     * Sets the description (cpp:212-215).
     * @param {string} val The description.
     * @returns {void}
     * @carbon
     */
    SetDescription(val)
    {
        this._description = val;
    }

    /**
     * The name (cpp:217-220).
     * @returns {string}
     * @carbon
     */
    GetName()
    {
        return this._name;
    }

    /**
     * Sets the name (cpp:222-225).
     * @param {string} val The name.
     * @returns {void}
     * @carbon
     */
    SetName(val)
    {
        this._name = val;
    }

    /**
     * Sets the type (cpp:227-230).
     * @param {number} type A `CcpStatisticsType_t`.
     * @returns {void}
     * @carbon
     */
    SetType(type)
    {
        this._type = type;
    }

    /**
     * Whether the raw value is set to 0 on every capture (h:60).
     * @returns {boolean}
     * @carbon
     */
    GetResetPerFrame()
    {
        return this._resetPerFrame;
    }

    /**
     * Sets whether the raw value is set to 0 on every capture (cpp:232-235).
     * @param {boolean} val Whether it is.
     * @returns {void}
     * @carbon
     */
    SetResetPerFrame(val)
    {
        this._resetPerFrame = val;
    }

    /**
     * The captured value, a time's in seconds (cpp:237-247).
     * @returns {number}
     * @carbon
     */
    GetValue()
    {
        return this._type === CcpStatisticsType_t.CST_TIME ? this._value / CcpStaticStatisticsEntry.SCALING_FACTOR_FOR_TIME : this._value;
    }

    /**
     * The type (cpp:249-252).
     * @returns {number} A `CcpStatisticsType_t`.
     * @carbon
     */
    GetType()
    {
        return this._type;
    }

    /**
     * Raises the peak to the raw value where it is higher (cpp:254-264).
     * @returns {void}
     * @carbon
     */
    UpdatePeak()
    {
        if (this._raw > this._peak)
        {
            const value = this._raw;
            this._peak = value;
        }
    }
}

/**
 * A format support report, normalized.
 *
 * Formats return plain report objects; this gives every field its type and
 * default, and answers the two questions a caller asks of one. It is a plain
 * record, never persisted or hydrated, so it carries no schema.
 */
export class CjsResourceProbe
{
  /** Stable name independent of minification; no registry is required. */
  static className = "CjsResourceProbe";

  /** The format that answered. */
  format = "";

  /** The source name probed. */
  source = "";

  /** Whether the format recognized the input. */
  recognized = false;

  /** The output asked about. */
  output = "";

  /** Whether the format can produce that output. */
  supported = false;

  /** Whether that support is verified, not only claimed. */
  verified = false;

  /** The output the format would choose. */
  preferredOutput = "";

  /** Why the input is not supported, when it is not. */
  reason = "";

  /** What the format read of the input, or null. */
  metadata = null;

  /** The capability entry for the output asked about, or null. */
  capability = null;

  /** The capability entries for every output the format has. */
  outputs = [];

  /** The warnings the probe raised. */
  warnings = [];

  /** The errors the probe raised. */
  errors = [];

  /** The error that stopped the probe, or null. */
  error = null;

  /**
   * Create a normalized resource-layer support report.
   * @param {object|null} [values] Plain format support report.
   */
  constructor(values = null)
  {
    const report = normalizeReport(values);

    this.format = report.format;
    this.source = report.source;
    this.recognized = report.recognized;
    this.output = report.output;
    this.supported = report.supported;
    this.verified = report.verified;
    this.preferredOutput = report.preferredOutput;
    this.reason = report.reason;
    this.metadata = report.metadata;
    this.capability = report.capability;
    this.outputs = report.outputs;
    this.warnings = report.warnings;
    this.errors = report.errors;
    this.error = report.error;
  }

  /**
   * A probe from a plain format report, normalized at the resource boundary (a factory, as Carbon's non-default
   * constructors port).
   *
   * @param {object|null} input Plain report, or an object with `toJSON()`.
   * @returns {CjsResourceProbe} The normalized report.
   */
  static create__Report(input)
  {
    if (input && typeof input.toJSON === "function") return new this(input.toJSON());
    return new this(input);
  }

  /**
   * Whether the selected output is usable, optionally requiring real proof.
   *
   * @param {object|null} [options=null] Usage options.
   * @param {boolean} [options.verified] Require the output to be verified.
   * @returns {boolean} True when the selected output is usable.
   */
  canUseSelected(options = null)
  {
    return this.supported === true && (options === null || !options.verified || this.verified === true);
  }

  /**
   * Whether one declared output is usable, optionally requiring real proof.
   *
   * @param {string} output Output name, matched case-insensitively.
   * @param {object|null} [options=null] Usage options.
   * @param {boolean} [options.verified] Require the output to be verified.
   * @returns {boolean} True when that output is usable.
   */
  canUse(output, options = null)
  {
    const normalized = String(output || "").toLowerCase();
    const capability = this.outputs.find(entry =>
      String(entry.output || "").toLowerCase() === normalized);
    return capability !== undefined && capability.supported === true
      && (options === null || !options.verified || capability.verified === true);
  }
}

function normalizeReport(input)
{
  const report = input && typeof input === "object" ? input : {};
  const outputs = Array.isArray(report.outputs)
    ? report.outputs.map(normalizeCapability)
    : [];
  const selected = report.capability && typeof report.capability === "object"
    ? normalizeCapability(report.capability)
    : outputs.find(entry => entry.output === report.output) || null;
  return {
    format: String(report.format || ""),
    source: String(report.source || ""),
    recognized: report.recognized === true,
    output: String(report.output || ""),
    supported: report.supported === true,
    verified: report.verified === true,
    preferredOutput: String(report.preferredOutput || ""),
    reason: String(report.reason || ""),
    metadata: report.metadata ?? null,
    capability: selected,
    outputs,
    warnings: Array.isArray(report.warnings) ? report.warnings.map(String) : [],
    errors: Array.isArray(report.errors) ? report.errors.map(String) : [],
    error: report.error ?? null
  };
}

function normalizeCapability(input)
{
  const capability = input && typeof input === "object" ? input : {};
  return {
    ...capability,
    output: String(capability.output || ""),
    supported: capability.supported === true,
    verified: capability.verified === true,
    requires: Array.isArray(capability.requires) ? capability.requires.map(String) : []
  };
}


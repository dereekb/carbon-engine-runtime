import { meta } from "#schema";

/**
 * Direct execution strategy that reads through a structural source and invokes registered format facades on the caller thread.
 *
 * It is used when no browser worker is selected or when a source or format
 * does not declare a worker-safe operation.
 */
export class CjsResManMainThreadLoader
{
  /**
   * Read through an injected resource source.
   *
   * @param {object|Function} source Source exposing `Read(path, options)`.
   * @param {string} path Normalized resource path.
   * @param {object} [options={}] Source read options.
   * @returns {*} Source result or promise.
   */
  Read(source, path, options = {})
  {
    return source.Read(path, options);
  }

  /**
   * Main-thread loaders never claim worker execution.
   *
   * @returns {false}
   */
  CanReadFormat()
  {
    return false;
  }

  /**
   * Execute one normalized format read on the current thread.
   *
   * @param {object} descriptor Registered format descriptor.
   * @param {*} input Reader input.
   * @param {object} [formatOptions={}] Normalized format options.
   * @param {object|null} [context=null] Normalized resource path context.
   * @returns {Promise<*>} Format result.
   */
  ReadFormat(descriptor, input, formatOptions = {}, context = null)
  {
    return CjsResManMainThreadLoader._readFormatOnCurrentThread(descriptor, input, formatOptions, context);
  }

  /**
   * Main-thread execution owns no pending worker requests.
   *
   * @returns {0}
   */
  GetPendingCount()
  {
    return 0;
  }

  /**
   * Invoke a format facade without crossing a worker boundary.
   *
   * @param {object} descriptor Registered format descriptor.
   * @param {*} input Reader input.
   * @param {object} formatOptions Normalized format options.
   * @param {object|null} context Normalized resource path context.
   * @returns {Promise<*>} Reader result.
   */
  static async _readFormatOnCurrentThread(descriptor, input, formatOptions = {}, context = null)
  {
    if (!descriptor.Format)
    {
      formatOptions = descriptor.GetConfiguration(formatOptions);
      const data = await descriptor.ReadDataAsync(input, formatOptions, context);
      return descriptor.FinishRead(data, formatOptions, context);
    }
    return descriptor.Format.readAsync(input, formatOptions, context);
  }
}

meta.define("CjsResManMainThreadLoader")(CjsResManMainThreadLoader);

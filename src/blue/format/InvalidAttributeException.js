// Source: blue/src/IRootReader.h:46-53 (InvalidAttributeException)
import { IRootReaderException } from "./IRootReaderException.js";

/**
 * `InvalidAttributeException`: a file names a member the class does not persist.
 *
 * Carbon: InvalidAttributeException (blue/src/IRootReader.h:46-53)
 */
export class InvalidAttributeException extends IRootReaderException
{
  /**
   * `InvalidAttributeException(message)`.
   *
   * @implemented
   * @param {string} message The message.
   */
  constructor(message)
  {
    super(message);
  }
}

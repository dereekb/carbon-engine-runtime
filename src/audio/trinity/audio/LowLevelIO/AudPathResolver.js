// Source: audio/src/LowLevelIO/AudPathResolver.h + AudPathResolver.cpp
/** @import { AudStaticDataRepository } from "../AudStaticDataRepository.js" */

/**
 * Default audio I/O flags corresponding to the native file-system flags.
 * @typedef {object} AudFileSystemFlags
 * @property {boolean} isBank Whether the codec identifies a sound bank.
 * @property {boolean} isLanguageSpecific Whether Open should try the language folder.
 */

/**
 * Internal default-I/O request corresponding to AkFileOpenData.
 * @typedef {object} AudFileOpenRequest
 * @property {string|null} fileName Supplied filename, or null to use the ID.
 * @property {number} fileID Unsigned 32-bit file ID.
 * @property {AudFileSystemFlags|null} flags File-system flags, or null.
 * @property {"read"|"write"|"write-overwrite"|"read-write"} mode Open mode.
 */

/** Selects native audio paths for the default resource delivery route. */
export class AudPathResolver
{
  /** Native m_basePath, initialized empty by AudPathResolver.cpp:97–102. */
  _basePath = "";

  /** Native m_essentialPath, initialized empty by AudPathResolver.cpp:97–102. */
  _essentialPath = "";

  /** Native m_audioSrcPath, initialized empty by AudPathResolver.cpp:97–102. */
  _audioSrcPath = "";

  /**
   * Sets the base folder used for read requests with file-system flags.
   * @adapted Returns boolean instead of AKRESULT; JS strings replace fixed OS buffers (AudPathResolver.cpp:104–112).
   * @param {string|null} path Base path; null leaves the current path unchanged.
   * @returns {boolean} Whether the path was accepted.
   */
  SetBasePath(path)
  {
    if (path === null) return false;
    this._basePath = path;
    return true;
  }

  /**
   * Sets the essential bank/media folder beneath the base path.
   * @adapted Returns boolean instead of AKRESULT; JS strings replace fixed OS buffers (AudPathResolver.cpp:114–121).
   * @param {string|null} path Essential path; null leaves the current path unchanged.
   * @returns {boolean} Whether the path was accepted.
   */
  SetEssentialPath(path)
  {
    if (path === null) return false;
    this._essentialPath = path;
    return true;
  }

  /**
   * Sets the nonessential media folder beneath the base path.
   * @adapted Returns boolean instead of AKRESULT; JS strings replace fixed OS buffers (AudPathResolver.cpp:123–130).
   * @param {string|null} path Media path; null leaves the current path unchanged.
   * @returns {boolean} Whether the path was accepted.
   */
  SetAudioSrcPath(path)
  {
    if (path === null) return false;
    this._audioSrcPath = path;
    return true;
  }

  /**
   * Selects the logical filename for one native-style open attempt.
   * Language attempts replace the essential/media folder; the hook owns any
   * missing-file fallback. No resource, offset, decoder or delivery is selected here.
   * @adapted Returns a logical path/null instead of an OS out-buffer/AKRESULT; semantic request fields replace SDK enums and explicit language/repository replace native globals (AudPathResolver.cpp:132–181). The default hook/Paths owns the omitted ResolveResPath acquisition/localization tail.
   * @param {AudFileOpenRequest} request Internal default-I/O request.
   * @param {boolean} useLanguageFolder Whether this attempt uses the language folder.
   * @param {string} language Language from the configured initialization owner.
   * @param {AudStaticDataRepository} repository Existing essential-file metadata.
   * @returns {string|null} Selected logical path, or null if no filename can be formed.
   */
  Resolve(request, useLanguageFolder, language, repository)
  {
    if (request.flags !== null && request.mode === "read")
    {
      let path = appendSeparator(this._basePath);
      if (useLanguageFolder)
      {
        if (language.length > 0) path += language + "/";
      }
      else
      {
        if (isFileEssential(request, repository)) path += this._essentialPath;
        else if (!request.flags.isBank) path += this._audioSrcPath;
        path = appendSeparator(path);
      }

      const name = fileNameFor(request);
      if (name === null) return null;
      return path + name;
    }

    return fileNameFor(request);
  }
}

/**
 * Appends a separator to a nonempty path if needed.
 * @adapted Uses URI slash and unbounded JS strings rather than AK_PATH_SEPARATOR and fixed OS buffers (AudPathResolver.cpp:17–25).
 * @param {string} path Logical path prefix.
 * @returns {string} Prefix with a trailing separator when nonempty.
 */
function appendSeparator(path)
{
  return path.length > 0 && !path.endsWith("/") ? path + "/" : path;
}

/**
 * Keeps a supplied name or formats the unsigned ID with its codec extension.
 * @adapted Semantic flags and JS strings replace SDK codec values and the output buffer (AudPathResolver.cpp:39–55).
 * @param {AudFileOpenRequest} request Internal default-I/O request.
 * @returns {string|null} Filename, or null when both name and flags are absent.
 */
function fileNameFor(request)
{
  if (request.fileName !== null) return request.fileName;
  if (request.flags === null) return null;
  return (request.fileID >>> 0) + (request.flags.isBank ? ".bnk" : ".wem");
}

/**
 * Looks up the original bank name or signed media ID in the existing repository.
 * @adapted Receives the repository explicitly instead of g_staticDataRepository; preserves the native uint32-to-AkInt32 source lookup conversion (AudPathResolver.cpp:57–63).
 * @param {AudFileOpenRequest} request Read request with file-system flags.
 * @param {AudStaticDataRepository} repository Existing essential-file metadata.
 * @returns {boolean} Whether the file is essential.
 */
function isFileEssential(request, repository)
{
  if (request.flags.isBank)
  {
    return repository.SoundBankIsEssential(request.fileName === null ? "" : request.fileName);
  }
  return repository.SourceIsEssential(request.fileID | 0);
}

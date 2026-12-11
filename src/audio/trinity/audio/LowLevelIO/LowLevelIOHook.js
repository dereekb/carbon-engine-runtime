// Source: audio/src/LowLevelIO/LowLevelIOHook.h + LowLevelIOHook.cpp
import { blue } from "../../../../blue/blue.js";
import { meta } from "#schema";
import { AudPathResolver } from "./AudPathResolver.js";

/**
 * Opens default bank resources with native path selection and absence-only language fallback.
 * @adapted Browser bank reads return existing resources instead of OS descriptors; Wwise device registration, writes and streaming callbacks are not implemented (LowLevelIOHook.cpp:42–145).
 */
@meta.define("LowLevelIOHook")
export class LowLevelIOHook
{
  _resolver = new AudPathResolver();
  _language = "";
  _repository = null;

  /**
   * Captures bank paths and language before any bank read.
   * @adapted Existing AudSettings and repository replace StreamMgr globals; no OS device or I/O is created (AudManager.cpp:295–319).
   * @param {import("../../../generated/audio/AudSettings.js").AudSettings} settings Existing audio settings.
   * @param {import("../AudStaticDataRepository.js").AudStaticDataRepository} repository Essential-bank metadata.
   * @returns {void}
   */
  Init(settings, repository)
  {
    this._resolver.SetBasePath(settings.baseSoundbankPath);
    this._resolver.SetEssentialPath(settings.essentialPath);
    this._language = settings.soundbankLanguage;
    this._repository = repository;
  }

  /**
   * Opens a bank, trying its default location only when the localized file is absent.
   * @adapted This public Promise entry replaces native private Open behind BatchOpen for bank reads; empty language uses the default location directly, and resource errors replace AKRESULT (LowLevelIOHook.cpp:96–145).
   * @param {import("./AudPathResolver.js").AudFileOpenRequest} request Native-style bank read request.
   * @returns {Promise<import("../../../resources/AudioBufferRes.js").AudioBufferRes>} Prepared bank resource.
   * @throws {TypeError} For requests outside the bank-read subset.
   */
  async Open(request)
  {
    if (request.mode !== "read" || request.flags === null || !request.flags.isBank)
    {
      throw new TypeError("LowLevelIOHook supports bank read requests only");
    }
    if (this._language.length > 0 && request.flags.isLanguageSpecific)
    {
      try
      {
        return await this._TryOpen(request, true);
      }
      catch (error)
      {
        if (error.code !== "CJS_RESMAN_FILE_NOT_FOUND") throw error;
      }
    }
    return this._TryOpen(request, false);
  }

  /**
   * Resolves one candidate and waits for its normal resource preparation.
   * @adapted GetResource/Ready replace FileHelpers::Open; the host pumps resource work (LowLevelIOHook.cpp:87–94).
   * @param {import("./AudPathResolver.js").AudFileOpenRequest} request Bank read request.
   * @param {boolean} useLanguageFolder Whether this attempt uses the language folder.
   * @returns {Promise<import("../../../resources/AudioBufferRes.js").AudioBufferRes>} Prepared bank resource.
   */
  async _TryOpen(request, useLanguageFolder)
  {
    const path = this._resolver.Resolve(request, useLanguageFolder, this._language, this._repository);
    const resource = blue.resMan.GetResource(path);
    if (resource === null) throw new Error("No resource factory for " + path);
    await blue.resMan.Ready(resource);
    return resource;
  }
}

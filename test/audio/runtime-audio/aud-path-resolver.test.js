import assert from "node:assert/strict";
import test from "node:test";
import { AudPathResolver } from "../../../src/audio/trinity/audio/LowLevelIO/AudPathResolver.js";
import { AudStaticDataRepository } from "../../../npm/dist/audio/trinity/audio/AudStaticDataRepository.js";

function repository(soundBanks = {}, sources = {})
{
  const result = new AudStaticDataRepository();
  result.Initialize({ Events: {}, SoundBanks: soundBanks, WemFileIDs: sources });
  return result;
}

function resolver()
{
  const result = new AudPathResolver();
  result.SetBasePath("res:/Audio");
  result.SetEssentialPath("Essential_Media");
  result.SetAudioSrcPath("Media");
  return result;
}

function request(fileName, fileID, isBank, mode = "read")
{
  return { fileName, fileID, flags: { isBank, isLanguageSpecific: false }, mode };
}

test("resolver constructor has exactly the three empty native path fields", () =>
{
  const value = new AudPathResolver();
  assert.deepEqual(Object.keys(value), ["_basePath", "_essentialPath", "_audioSrcPath"]);
  assert.equal(value.Resolve(request(null, 17, false), false, "en", repository()), "17.wem");
  assert.equal(value.Resolve(request("bank.bnk", 17, true), false, "en", repository()), "bank.bnk");
});

test("path setters accept strings and reject null without replacing prior state", () =>
{
  const value = new AudPathResolver();
  assert.equal(value.SetBasePath("res:/A"), true);
  assert.equal(value.SetEssentialPath("E"), true);
  assert.equal(value.SetAudioSrcPath("M"), true);
  assert.equal(value.SetBasePath(null), false);
  assert.equal(value.SetEssentialPath(null), false);
  assert.equal(value.SetAudioSrcPath(null), false);
  const data = repository({ "yes.bnk": { EssentialSoundBank: true } });
  assert.equal(value.Resolve(request(null, 2, false), false, "", data), "res:/A/M/2.wem");
  assert.equal(value.Resolve(request("yes.bnk", 2, true), false, "", data), "res:/A/E/yes.bnk");
  assert.equal(value.SetBasePath(""), true);
  assert.equal(value.SetEssentialPath(""), true);
  assert.equal(value.SetAudioSrcPath(""), true);
  assert.equal(value.Resolve(request("yes.bnk", 2, true), false, "", data), "yes.bnk");
});

test("nonessential bank filenames stay at base and supplied extensions win", () =>
{
  const value = resolver();
  const data = repository();
  assert.equal(value.Resolve(request("Init.bnk", 91, true), false, "en", data), "res:/Audio/Init.bnk");
  assert.equal(value.Resolve(request("authored.other", 91, true), false, "en", data), "res:/Audio/authored.other");
  assert.equal(value.Resolve(request(null, 91, true), false, "en", data), "res:/Audio/91.bnk");
});

test("bank essential lookup uses the supplied name, never the generated ID filename", () =>
{
  const value = resolver();
  const data = repository({ "yes.bnk": { EssentialSoundBank: true }, "91.bnk": { EssentialSoundBank: true } });
  assert.equal(value.Resolve(request("yes.bnk", 91, true), false, "en", data), "res:/Audio/Essential_Media/yes.bnk");
  assert.equal(value.Resolve(request(null, 91, true), false, "en", data), "res:/Audio/91.bnk");
  data.Initialize({ Events: {}, SoundBanks: { "": { EssentialSoundBank: true } }, WemFileIDs: {} });
  assert.equal(value.Resolve(request(null, 91, true), false, "en", data), "res:/Audio/Essential_Media/91.bnk");
});

test("media filenames use source folder and essential source IDs take precedence", () =>
{
  const value = resolver();
  const data = repository({}, { 23: { IsEssential: true } });
  assert.equal(value.Resolve(request(null, 22, false), false, "en", data), "res:/Audio/Media/22.wem");
  assert.equal(value.Resolve(request("named.wem", 22, false), false, "en", data), "res:/Audio/Media/named.wem");
  assert.equal(value.Resolve(request(null, 23, false), false, "en", data), "res:/Audio/Essential_Media/23.wem");
  assert.equal(value.Resolve(request("named.wem", 23, false), false, "en", data), "res:/Audio/Essential_Media/named.wem");
});

test("language folder replaces essential and source folders for banks and media", () =>
{
  const value = resolver();
  const data = repository({ "yes.bnk": { EssentialSoundBank: true } }, { 23: { IsEssential: true } });
  assert.equal(value.Resolve(request("yes.bnk", 23, true), true, "English(US)", data), "res:/Audio/English(US)/yes.bnk");
  assert.equal(value.Resolve(request(null, 23, false), true, "English(US)", data), "res:/Audio/English(US)/23.wem");
});

test("empty language attempt still omits essential and media folders", () =>
{
  const value = resolver();
  const data = repository({ "yes.bnk": { EssentialSoundBank: true } }, { 23: { IsEssential: true } });
  assert.equal(value.Resolve(request("yes.bnk", 23, true), true, "", data), "res:/Audio/yes.bnk");
  assert.equal(value.Resolve(request(null, 23, false), true, "", data), "res:/Audio/23.wem");
});

test("language branch never queries essential metadata", () =>
{
  const data = repository();
  const failure = new Error("metadata must not be queried");
  data.SoundBankIsEssential = () => { throw failure; };
  data.SourceIsEssential = () => { throw failure; };
  const value = resolver();
  assert.equal(value.Resolve(request(null, 7, true), true, "fr", data), "res:/Audio/fr/7.bnk");
  assert.equal(value.Resolve(request(null, 7, false), true, "", data), "res:/Audio/7.wem");
});

test("language-specific flag does not perform an implicit attempt or fallback", () =>
{
  const value = resolver();
  const data = repository();
  const input = request(null, 42, false);
  input.flags.isLanguageSpecific = true;
  assert.equal(value.Resolve(input, false, "de", data), "res:/Audio/Media/42.wem");
  assert.equal(value.Resolve(input, true, "de", data), "res:/Audio/de/42.wem");
});

test("base and source separators are appended only when absent", () =>
{
  const value = resolver();
  const data = repository();
  value.SetBasePath("res:/Audio/");
  value.SetAudioSrcPath("Media/");
  assert.equal(value.Resolve(request(null, 9, false), false, "", data), "res:/Audio/Media/9.wem");
  value.SetAudioSrcPath("");
  assert.equal(value.Resolve(request(null, 9, false), false, "", data), "res:/Audio/9.wem");
  value.SetBasePath("");
  value.SetAudioSrcPath("Media");
  assert.equal(value.Resolve(request(null, 9, false), false, "", data), "Media/9.wem");
});

test("authored path case, Unicode and concatenation are not normalized by resolver", () =>
{
  const value = resolver();
  value.SetAudioSrcPath("/音声");
  const input = request("声音.WEM", 3, false);
  assert.equal(value.Resolve(input, false, "", repository()), "res:/Audio//音声/声音.WEM");
  assert.equal(value.Resolve(input, true, "日本語/", repository()), "res:/Audio/日本語//声音.WEM");
});

test("explicit empty filename is preserved rather than replaced by ID", () =>
{
  const value = resolver();
  assert.equal(value.Resolve(request("", 6, true), false, "", repository()), "res:/Audio/");
  assert.equal(value.Resolve({ fileName: "", fileID: 6, flags: null, mode: "read" }, false, "", null), "");
});

test("missing filename and flags return null, including with zero ID", () =>
{
  const value = resolver();
  assert.equal(value.Resolve({ fileName: null, fileID: 0, flags: null, mode: "read" }, true, "en", null), null);
  assert.equal(value.Resolve(request(null, 0, false), false, "", repository()), "res:/Audio/Media/0.wem");
});

test("named requests without flags bypass folders and repository", () =>
{
  assert.equal(resolver().Resolve({ fileName: "plain/file", fileID: 8, flags: null, mode: "read" }, true, "en", null), "plain/file");
});

for (const mode of ["write", "write-overwrite", "read-write"])
{
  test(`${mode} bypasses folders, language and repository for name and ID`, () =>
  {
    const value = resolver();
    assert.equal(value.Resolve(request("plain.bnk", 4, true, mode), true, "en", null), "plain.bnk");
    assert.equal(value.Resolve(request(null, 4, false, mode), true, "en", null), "4.wem");
    assert.equal(value.Resolve(request(null, 4, true, mode), false, "en", null), "4.bnk");
  });
}

test("uint32 filenames retain native signed source metadata lookup", () =>
{
  const value = resolver();
  const unsignedOnly = repository({}, { 4294967295: { IsEssential: true } });
  assert.equal(value.Resolve(request(null, 4294967295, false), false, "", unsignedOnly), "res:/Audio/Media/4294967295.wem");
  const signed = repository({}, { "-1": { IsEssential: true } });
  assert.equal(value.Resolve(request(null, 4294967295, false), false, "", signed), "res:/Audio/Essential_Media/4294967295.wem");
});

test("resolution preserves frozen input and does not retain metadata or language", () =>
{
  const value = resolver();
  const input = Object.freeze({ fileName: null, fileID: 16, flags: Object.freeze({ isBank: false, isLanguageSpecific: true }), mode: "read" });
  const before = JSON.stringify(input);
  assert.equal(value.Resolve(input, false, "en", repository()), "res:/Audio/Media/16.wem");
  assert.equal(value.Resolve(input, false, "en", repository({}, { 16: { IsEssential: true } })), "res:/Audio/Essential_Media/16.wem");
  assert.equal(value.Resolve(input, true, "en", repository()), "res:/Audio/en/16.wem");
  assert.equal(value.Resolve(input, true, "fr", repository()), "res:/Audio/fr/16.wem");
  value.SetBasePath("res:/Other");
  assert.equal(value.Resolve(input, false, "", repository()), "res:/Other/Media/16.wem");
  assert.equal(JSON.stringify(input), before);
});

test("required essential lookup failure propagates without fallback", () =>
{
  const value = resolver();
  const data = repository();
  const failure = new Error("repository failed");
  data.SourceIsEssential = () => { throw failure; };
  assert.throws(() => value.Resolve(request(null, 9, false), false, "", data), error => error === failure);
  assert.throws(() => value.Resolve(request(null, 9, false), false, "", null), TypeError);
});

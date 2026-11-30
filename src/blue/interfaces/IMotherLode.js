import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/IMotherLode.h:26-96
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Carbon IMotherLode (blue/include/IMotherLode.h:26-96): the registry and cache of Blue objects and resources, by
 * key. Defined by BLUE_DEFINE_INTERFACE_EXPORT (blue/src/InterfaceDefinitions.cpp:9). MotherLode implements it.
 *
 * @carbon
 */
export class IMotherLode extends IRoot
{
  /**
   * Carbon's `bool Insert( const wchar_t* key, IRoot* object, bool replace = true, bool* inserted = 0,
   * ResourceCaching allowCaching = CACHING_ALLOWED )`: store the object under the key.
   *
   * @abstract
   * @param {string} _key The key to store it under.
   * @param {IRoot} _object The object to store.
   * @param {boolean} [_replace=true] Whether to replace an object already stored under the key.
   * @param {*} [_inserted] Carbon's out-parameter: whether the object was inserted.
   * @param {number} [_allowCaching] `IMotherLode.ResourceCaching`; Carbon's default is `CACHING_ALLOWED`.
   * @returns {boolean} False if an error occurred.
   * @carbon
   */
  Insert(_key, _object, _replace, _inserted, _allowCaching) {}

  /**
   * Carbon's `bool HasKey( const wchar_t* key )`.
   *
   * @abstract
   * @param {string} _key The key.
   * @returns {boolean} Whether an object is stored under the key.
   * @carbon
   */
  HasKey(_key) {}

  /**
   * Carbon's `LookupResult Lookup( const wchar_t* key, const Be::IID& riid, void** ppv,
   * BLUEQIOPT options = BEQI_NONE )`: the object stored under the key, through the requested interface.
   *
   * @abstract
   * @param {string} _key The key.
   * @param {Function} _riid The interface to get.
   * @param {*} _ppv Carbon's out-parameter: the object, or null when the key is absent.
   * @param {number} [_options] `BLUEQIOPT` flags; Carbon's default is `BEQI_NONE`.
   * @returns {number} `IMotherLode.LookupResult`.
   * @carbon
   */
  Lookup(_key, _riid, _ppv, _options) {}

  /**
   * Carbon's `void SetCacheSize( size_t mem )`: the memory budget for cached objects.
   *
   * @abstract
   * @param {number} _mem The budget in bytes.
   * @returns {void}
   * @carbon
   */
  SetCacheSize(_mem) {}

  /**
   * Carbon's `size_t GetCacheSize()`.
   *
   * @abstract
   * @returns {number} The budget in bytes.
   * @carbon
   */
  GetCacheSize() {}

  /**
   * Carbon's `void GetStats( size_t* n_live, size_t* n_cached, size_t* c_mem )`.
   *
   * @abstract
   * @param {*} _nLive Carbon's out-parameter: objects in use.
   * @param {*} _nCached Carbon's out-parameter: cached objects.
   * @param {*} _cMem Carbon's out-parameter: memory used by cached objects.
   * @returns {void}
   * @carbon
   */
  GetStats(_nLive, _nCached, _cMem) {}

  /**
   * Carbon's `void Startup()`.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  Startup() {}

  /**
   * Carbon's `void Shutdown()`.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  Shutdown() {}

  /**
   * Carbon's `bool Delete( const wchar_t* key )`: remove the key from the lookup table.
   *
   * @abstract
   * @param {string} _key The key.
   * @returns {boolean} Whether the key was found.
   * @carbon
   */
  Delete(_key) {}

  /**
   * Carbon's `IMotherLode::ResourceCaching` (IMotherLode.h:34-41): whether one resource may be cached, even when
   * its class supports caching.
   *
   * @carbon
   */
  static ResourceCaching = Object.freeze({
    CACHING_NOT_ALLOWED: 0,
    CACHING_ALLOWED: 1
  });

  /**
   * Carbon's `IMotherLode::LookupResult` (IMotherLode.h:43-53).
   *
   * @carbon
   */
  static LookupResult = Object.freeze({
    LOOKUP_FAILED: 0,
    LOOKUP_SUCCESS: 1,
    LOOKUP_CACHED: 2
  });
}

for (const method of [
  "Insert", "HasKey", "Lookup", "SetCacheSize", "GetCacheSize", "GetStats", "Startup", "Shutdown", "Delete"
])
{
  meta.decorateMethod(IMotherLode, method, be.abstract);
}

be.interface({
  name: "IMotherLode",
  inherit: [ IRoot ]
})(IMotherLode);

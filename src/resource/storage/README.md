# Shared storage

`CjsStorage` is an optional host-neutral service for plain records and bytes. It
has no engine, demo, DOM, network or filesystem dependencies, and importing the
module opens nothing. It is a deliberate application and derived-data extension,
separate from the engine's remote resource cache and live settings registry.

The host makes one service and gives it a backend, a subclass of
`CjsStorageBackend` that decides where records are kept: `CjsIndexedDBStorage` in
a browser or worker, `CjsLocalStorage` for small data, `CjsMemoryStorage`, or a
host's own (a Node or Electron file store). Without a backend, owners keep
records in memory only. Each user of storage registers an owner on the service:

```js
const storage = new CjsStorage({ backend: new CjsIndexedDBStorage() });
const aud = storage.RegisterOwner("aud", { maxPersistentBytes: 512 * 1024 * 1024 });
const key = await CjsStorage.contentKey(bytes);   // SHA-256 hex
await aud.Write("blocks", key, bytes, { kind: "cache" });
aud.Pin("blocks", key);                          // used by a live resource
const record = await aud.Read("blocks", key);
if (record.found) play(record.value);
```

## Owners

An owner holds one namespace, which no other owner may register, with its own
memory layer, operation queue and budgets: `maxMemoryBytes` (64 MiB),
`maxMemoryEntries` (2048) and `maxPersistentBytes` (256 MiB; `Infinity` is an
explicit unbounded policy). One owner never evicts, purges or waits on another.

Persistent cache records are evicted least recently read first, expired records
before any other. A read records its time in the owner's index at once; the times
reach the backend lazily, on `Flush`, before an eviction and on `Close`. `Pin` and
`Unpin` count a live resource's uses of a record; pins are session state and are
not stored. Pinned and saved records are never evicted, and a batch that cannot fit
without evicting one is refused with `QuotaExceededError` before anything is
deleted. The owner loads its index once from the backend's `ListEntries`, without
reading a value; `Trim` reloads it, so writes from another tab or process count,
and evicts down to the budget. `GetUsage` reports usage against the budgets.

## Records

Addresses are `{ namespace, collection, key }`. Keys are strings or safe integers;
numeric and string keys remain distinct. Where the same bytes must share one
record, the key is `CjsStorage.contentKey(bytes)`. A format change belongs in the
entry's `version` (a string or integer). A read of another version is a miss that
leaves the record in place: the owner lists it to see the stored version, reads
that version and writes its conversion, or deletes it. Cache entries use
`kind: "cache"`, optionally `ttlMs`; saved entries (the default) never expire and
do not count against the persistent budget, which suits settings.

Writes return `{ stored, persisted, cached, error }`. Persistence failure can still
leave a usable memory copy, but never returns `persisted: true`. Unsaved records in
memory are protected from eviction; cache entries and memory copies of durable
records are evictable. Budgets sum `estimatedSize`, a data-only estimate
(`estimateStorageSize`): buffers and views count their `byteLength`, blobs their
`size`. It does not measure database quota, heap or GPU memory. Reads return
`{ found, value, version, persisted, updatedAt }`, or an explicit
missing/version/expired/unavailable result. Decode errors throw.

Values are stored by structured clone, so bytes (ArrayBuffer, typed arrays, Blob)
are kept unencoded; export live engine objects first. Write inputs are cloned at
invocation. Each owner queues every complete operation, including codec work and
memory updates; failed operations do not poison the queue. `List` returns a
promise for an array of identities, captured before later queued operations run.
Ordering adds no rollback: backend batches are atomic, memory and persistence
commit separately, and eviction and `Purge` can partially delete before a failure.

`CjsStorage.Close` closes every owner, then the backend once; repeated calls
return the same promise, including any shutdown error.

## Backends

Backends extend `CjsStorageBackend`, declare `persistent`, and implement `Read`,
`WriteBatch`, `Delete` and `List`; the class JSDoc holds the rules: opaque
records, atomic batches, durability when persistent, owned copies, and failure by
rejection. `ListEntries` and `Touch` default to work through those four, so a
minimal backend works; a backend with many records implements them directly, as
the IndexedDB backend does with a second store of value-free entries.

Runtime holds no Node or database code. A Node or Electron host supplies its own
backend, for example one file per record named by its key, which keeps two
processes from sharing one index file. Workers can own a service directly; a
bridge to a host-owned backend sends plain addresses, records and results, never
class instances, codecs, functions or iterators.

## Codecs

Codecs are injected `{ id, version, Encode, Decode }` objects on the service. The
format adapter uses existing format readers and writers; graph codecs unwrap
`{ root, reports }` and reject reported errors. Register exact previous codec
identities to read old entries. Derived shader identities must include source
hash, compiler revision, backend, tier and compilation options. Never store GPU
objects.

## Browser localStorage

`CjsLocalStorage` is an optional small-data backend, configured explicitly:

```js
const backend = new CjsLocalStorage({ storage: window.localStorage, name: "my-app.storage" });
const storage = new CjsStorage({ backend });
```

The adapter owns one browser key. Inside it, identities remain namespace,
collection and scalar key; punctuation has no special meaning. Unrelated browser
keys are never cleared. Each backend batch prepares a complete replacement and
uses one setItem, so quota/encoding failures retain the previous item. This reads
and rewrites the entire owned document, making it a small-data option, not the
preferred backend for SDE/FSD datasets.

Plain JSON values are accepted only when JSON preserves them. Top-level Uint8Array
and ArrayBuffer payloads use base64 framing, preserving view spans and buffer
kind. Other values (including nested binary values, BigInt, Maps, Dates, cycles,
nonfinite numbers and undefined) require an appropriate existing format codec;
they are never silently coerced. Graph markers in plain JSON remain literal.

No automatic IndexedDB-to-localStorage fallback is enabled: switching stores
without migration would hide existing data. Backend failures flow through the
usual stored/persisted/cached result. Corrupt or unsupported documents fail and
are never replaced as if empty.

Use one writer owner per browser key. Separate tabs can overwrite concurrent
read-modify-write operations, and services do not invalidate each other's caches.
Workers use a host bridge; the browser localStorage API itself is not worker
storage. Injected Storage-like implementations must honor getItem/setItem behavior,
including leaving the prior value intact when setItem fails.

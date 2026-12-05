# Graph reference format

GraphWriter is the near-Red JSON reference writer. Production values/JSON doors use `blue.classes.graph`
and GraphUpdater with JavaScript keys; files load through their extension's reader. Reference writer member
names remain the exposed names; this writer is not a substitute values service.

`GraphReader.CreateObjectFromString(text)` reads JSON text; `CreateObjectFromStream(bytes)` reads UTF-8
bytes, and async `CreateObjectFromFile(path)` obtains those bytes through Blue's paths service. These doors
return the object or throw. `ReadFromStream(bytes)` returns null for caught read errors; parsing can throw
before that handler. `GetErrorMessage()` supplies the recorded read diagnostic. `CreateObject(objectMarker, callingProxy)` is the builder's
marker operation, not a plain-object values API. There is no old third-argument options object.

The reader follows the selected Red-style file contract: `_type` precedes members, names are exposed names,
and scalar input uses JSON conversion. Definitions and `_ref` aliases follow file order; an alias before its
definition fails. The retained anchor-length and active-reference limitations are exercised by the fresh
reader tests. Set the native `doInitialize` property to control initialization; no old `skipEvents`, `idMap`,
`onCreated`, `allowedOrigins` or `skipInitialize` compatibility options are supplied.

`GraphWriter.WriteObjectToString(object)` returns JSON text. `WriteObjectToStream` writes UTF-8 and returns
null on success; `WriteObjectToFile` awaits Blue's output service. There is no `WriteObject` bag API and no
writer options bag. Set `_skipDefaults` on the writer to control native default omission. Every object is
compared with a fresh uninitialized factory instance, even when defaults are included; an embedded object
uses its supplied default. This is distinct from the values service's cached defaults.

The writer follows Red's events: `_type` names the class; a repeated pointer adds `_id` to its first definition
and writes `{ "_ref": id }` thereafter. Null pointers stay null. An emitted cycle does not establish that a
reader accepts active aliases. Blue metadata remains `bluemetadata`; `_meta` and `_guid` are not written.

Scalar values pass through their row's `ConvertToJSON`. Nonfinite floats become strings, exact 64-bit integers
are decimal strings, and JSON loses negative zero's sign. Wrapped math stays flat. Custom binary members use
the native Base64 free functions: empty output omits the member without releasing its buffer (CE-200), and
one byte releases its buffer before the retained malformed-output refusal (CE-199). Reader binary calls use
the same byte-buffer decoder, including the selected CE-268 incomplete-group/capacity behavior.

Reference structure lists have a `structure` definition and positional `items`, like Red, in both the writer
and the selected GraphReader. Black and Red retain their separate byte/text controls and native wire member
names. The reference format is separate from the public values service's representation.

`CjsGraph.getValues` and `CjsGraph.fromValues` are retired convenience doors. Use the root's `GetValues`
and static `from` for values through the graph service. No compatibility alias or reader-option fallback is
installed; native Copier and file-format readers remain separate operations.

# Graph values reader and writer

GraphReader and GraphWriter adapt the Carbon-shaped YAML reader/writer to values bags. They inherit
`IRootReaderBase` member handlers and `IRootWriter` member selection, default comparison, proxy and lock scopes.
Scalar conversion uses the existing row's BlueVariable. They introduce no shared variable-handler system.

`GraphReader.CreateObject(bag, Declared, options)` accepts `_type`, operation-local `_id`/`_ref`, and declared
member names. `Declared` supplies an omitted root type. Supplied persisted members are read in declaration
order, regardless of bag key order; omitted members keep construction defaults. Each supplied value is written
without comparing old values. NOTIFY runs after its member; an IInitialize class instead initializes after its
members when enabled. There is no completion traversal. Packed structure lists append as native Red does.

Input definitions are indexed for forward references. Reading a forward alias recursively completes its
definition, including one nested inside a binding endpoint. Completed aliases reuse identity. References to
the document root or to any definition still being read are rejected. Borrowed registered objects and entries
supplied in `idMap` are not populated or initialized. Constructor-owned embedded storage retains its identity;
an embedded member requires a definition rather than an alias.

Reader options are `allowedOrigins`, `initialize`/`skipInitialize`, `skipEvents`, `idMap` and `onCreated`.
Origins default to `ClassInfo.valuesOrigins`; rows still require PERSIST. `onCreated` observes fresh allocation
before population. `valuesMode` and `importContext` are unsupported legacy creation options and throw.
`skipEvents` suppresses member and reader-issued list notifications, not Initialize. It does not change callbacks inside native
constructors or collection operations themselves.

`GraphWriter.WriteObject(object, options)` returns a bag in declaration order. The first occurrence contains a
definition; later pointers use `_ref`, adding `_id` to that definition. This maintained writer compares against
cached class defaults when omitting defaults; embedded members use their supplied default. `full: true` or
`skipDefaults: false` includes defaults without constructing a comparison instance. `allowedOrigins`, `refs`, `typeTags`,
`forceTypeTags`, `metadata` and `copyOverride` control their named representation features. `copyOverride`
applies to pointer members, not the document root, whose entry uses the native reference overload. Native persisted
member selection remains authoritative: `persistOnly: false` and `roundTrip: true` throw pending caller migration.
Disabling references cannot serialize cycles. Emitting a non-root cycle with references enabled does not make
that document readable; active aliases are unsupported by the reader.

Values use named packed-record fields and ordinary numeric sequences for declared math/typed storage.
Custom binary members are the base64 string Red writes, through the ICustomPersist buffer methods. Native
zero-size binary output is omitted without releasing its buffer (CE-200). A structure-list member holds a
`BlueStructureList` of item-class instances, whose layout is the item class's `meta.struct` table; Values hold it
as an array of named records, every layout field of each record by its name. The reader appends to the rows the list
holds (CE-240) with the list observer suspended, restoring it even after failure; already appended rows survive
failure. This is not a new binary format.

Structure fields use the existing Graph variable conversions of the item class's rows, including integer width
coercion and boolean integer inputs; the stricter list script converter is not used.
The maintained Red reader and writer also handle owner-held structure lists. Earlier proofs that covered only
declared-row reads remain limited to that coverage; they do not establish a later implementation's round trip.

`CreateObjectFromString` and `WriteObjectToString` handle JSON at the boundary (`GraphReader.parseJSON`,
`GraphWriter.stringifyJSON`) and convert members with each row variable's `ConvertFromJSON` and `ConvertToJSON`;
`CreateObject` and `WriteObject` use `ConvertFromValues` and `ConvertToValues`, whose floats are plain numbers, NaN
and the infinities included. Exact 64-bit integers become decimal strings in JSON and return through their declared
integer converter. In JSON a float member's non-finite number is the text `String` gives it ("NaN", "Infinity",
"-Infinity"); a read converts it back, then the reader's rule replaces it with 0 and logs it. Blue metadata remains
`bluemetadata`, distinct from document-format metadata.

The explicit `CjsGraph.fromValues/getValues` doors resolve these registered classes. The old `from/get` callers
have not yet migrated; no legacy algorithm is used as fallback by these new doors. Live updates and Copier are
separate operations and are unchanged by this format.

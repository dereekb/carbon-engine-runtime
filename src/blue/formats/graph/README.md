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
`skipEvents` suppresses reader completion/notification calls; it does not change callbacks made inside native
constructors or collection operations themselves.

`GraphWriter.WriteObject(object, options)` returns a bag in declaration order. The first occurrence contains a
definition; later pointers use `_ref`, adding `_id` to that definition. Default omission uses native fresh
comparison instances, including native factory/proxy behavior. `full: true` or `skipDefaults: false` includes
defaults; native comparison-instance construction still occurs. `allowedOrigins`, `refs`, `typeTags`,
`forceTypeTags`, `metadata` and `copyOverride` control their named representation features. `copyOverride`
applies to pointer members, not the document root, whose entry uses the native reference overload. Native persisted
member selection remains authoritative: `persistOnly: false` and `roundTrip: true` throw pending caller migration.
Disabling references cannot serialize cycles. Emitting a non-root cycle with references enabled does not make
that document readable; active aliases are unsupported by the reader.

Values use named packed-record fields and ordinary numeric sequences for declared math/typed storage.
Custom binary members use their owner's declared unsigned typed-array element width and ICustomPersist buffer
methods; unsupported declarations fail, never disappear. Native zero-size binary output is omitted without
releasing its buffer (CE-200); a null result means zero size. Declared item-class structure lists remain arrays
of named records. An embedded `IBlueStructureList`/`BlueStructureList` supplies its own layout and uses
`{ structure: [[name, dataType, offset], ...], items: [namedRecord, ...] }`. The reader compares every layout
name, type and offset before appending; a mismatch warns and skips appends while still validating input rows.
It preserves constructor-held rows and suppresses the list observer during matching appends, restoring it even
after failure. Already appended rows survive failure. This is not a new binary format.

Structure components use the existing Graph variable conversions, including integer width coercion and boolean
integer inputs; the stricter list script converter is not used. Half storage uses Carbon's existing half helpers.
The native Red writer handles actual lists; the current Red reader still requires declared item-class arrays.
Thus Red comparisons cover matching layout/value output and declared-row reads, not an actual-list Red round trip.

`CreateObjectFromString` and `WriteObjectToString` handle JSON at the boundary. Exact 64-bit integers become
decimal strings in JSON and return through their declared integer converter. Non-finite values use text and
retain native reader sanitization. Blue metadata remains `bluemetadata`, distinct from document-format metadata.

The explicit `CjsGraph.fromValues/getValues` doors resolve these registered classes. The old `from/get` callers
have not yet migrated; no legacy algorithm is used as fallback by these new doors. Live updates and Copier are
separate operations and are unchanged by this format.

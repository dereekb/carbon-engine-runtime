# Independent graph foundation

This subtree uses shared constants and the Carbon records in `../blueexposure`. Blue may use it; it does not load Blue,
the define (`../blueexposure/define.js`), formats, Trinity or the legacy model barrel.

`CjsGraph.fromValues` and `getValues` are thin doors to Blue's registered `GraphReader` and `GraphWriter`.
Compose those Blue format modules before using the doors; missing composition throws. Their native recursive
persistence contract is documented in [the values format](../../blue/formats/graph/README.md).
The older `from`, `get` and live-update implementation below remain unchanged during caller migration;
their default filtering, options and cyclic-reference behavior do not describe the new reader/writer.

The graph walks the classes a `be.define({ ... })` or `meta.define({ ... })` bag defines (`ClassInfo.define`), from
their `ClassInfo` records: the interface table, `parentClassInfo` (the class its exposure continues into) and
`baseList` (its C++ bases beside its JavaScript parent). `compiled` (`ClassInfoCompile`) holds the class's own rows
(`ownMembers`: its member table's rows that values carry, then a CJS row for each typed field no row maps), the
rows the chain flattens to (`members`), and the table each kind of operation reads (its rows and those rows by
name), built when first asked. A fact is stored once, and a lookup only where a measured benefit shows: those tables
make get, set and diff about twice as fast, and a map of every chain row by name, beside those tables, made none
faster. Member lookup walks `parentClassInfo`, as Carbon's does; the prototype chain is the bases. Default values are
not cloned or instantiated, and must not later be assigned as shared mutable instance storage.

A member is a `VarEntry` row, listed in every table and never copied, filled once by `VarEntry.create__Member` from
its declaration: `name`, `key` (a field), `index` (-1 for none), `role`, `type` (the VARTYPE; the row has no type-name
field), `iid`, `variable` (its BlueVariable), `direct`, `length`, `bits`, `signed`, `ctor`, `item`, `flags`,
`options`, `edgeKind`, `edgeType`, `collection` and `owner`, from the graph type table (`../blueexposure/graphTraits.js`). `flags` is one integer: Carbon's `EDITFLAGS` from
`global/consts`, and above `EDMASK` our `GraphMemberFlags.BINARY` and `RUNTIMEONLY`, which no value
operation reads, and `NULLABLE`, a value member that may hold null. A member takes a value through WRITE, PERSIST or RPERSIST, or when it has no
access flags; READ alone refuses one.
`edgeType` is always a list, the declared class first; empty is dynamic.

A class with a static `ownValues` of true holds values that are not members, through `GetOwnValues`, `SetOwnValues`
and `IsOwnValues`: its bags carry those names beside its members.

A member with no type is INVALID. Registration and traversal can describe it; any value operation throws.

A class's record is built on first use (`ClassInfo.ready`). A define bumps a global revision, which a walk or
selection under way checks; a later class changes no other record. Neither snapshot may be mutated; nothing but
enums is frozen.

Compiled members preserve derived-first order, including same-name alternatives.
Filtering by flags must precede choosing one: Carbon's HIDDEN derived member can leave a base member visible.
No Blue flags are interpreted by the compiler itself.

Nested metadata/default values are borrowed declaration data and must not be mutated behind registration.
Compilation never constructs instances or reads their properties.

`CjsGraph.get`, `set` and `from` are one engine, options last. Set returns a values bag of what
changed, or false: a nested object read in place is a nested bag, a replaced reference
is the live object, and a changed list is its whole new plain array, so the record can
be replayed through set. The graph validates each value (`CjsGraph.valueIsValid`: the row's BlueVariable, or a handler) and tracks
changes; handlers do neither. One options record runs through a whole operation, and
nothing is allocated per member.

Object copying belongs to Blue's `Copier`, exported by `@carbonenginejs/runtime/blue`.
`CopyTo(source, target)` writes into an existing target; `CloneTo(source)` creates one.
Both return the destination or null. Native copies select Blue rows by default;
authored records explicitly select `ClassInfo.valuesOrigins` through
`Copier.convertOptionsToCarbon`. The old graph `copy`/`clone` and root
`CopyValues`/`CloneValues` forwarding methods are removed. Graph imports no Blue
operation, and supplies no replacement copy facade.

Copier compares native storage bytes, not the values writer's float tolerance.
It initializes an IInitialize target, including an existing target, or notifies
changed persisted members through INotify. Observed BlueLists retain their own
assignment callbacks; plain arrays carry no list observer. Copying does not
copy graph metadata or per-object lifetime state.

There is no policy class or option: Blue's rules are the graph's own behaviour, and variations
are plain options (`persistOnly`, `roundTrip`, `skipEquality`, `skipEvents`, `validate`, `idMap`,
`initialize`, `copyOverride`, `allowedOrigins`). The graph imports nothing from Blue: `Initialize`, `OnModified`
and `OnListModified` are methods on objects, and flags are data: a member carries `flags`, and a
class's interface table says `IInitialize`, `INotify` and `IListNotify`.
Member tables are cached per class, flags and allowed row origins on the compiled record.
`allowedOrigins` applies through nested get/set/from/diff operations; omitted, it selects
`ClassInfo.valuesOrigins`: Carbon's rows (BLUE) and our exposed rows (BLUE_IMPOSTER). Values never read or set a
typed member with no row (CJS); `ClassInfo.typedOrigins` is for walks only (Destruct, `GetResources`). Blue's
readers and writers allow BLUE only. Metadata and own-values hooks have their separate contracts. Defaults
are compared by canonical row, not exposed name. A class's rows of a name replace its bases' rows of that name.

- **Set on a live object:** IsEqual, then commitValues(changedNames), children first and once
  references resolve. It never calls Initialize.
- **from:** writes every value with no comparison and no change tracking, then Initialize once
  if the class has it, otherwise OnModified per NOTIFY member. Never both. References resolve first;
  dependencies complete before their users, including through borrowed objects. Only objects populated
  by this creation complete; cycles complete once and unread properties are not invoked.
- **Lists:** a mapped list goes through its ReplaceItems on a fresh load, because ReadList
  sends LOADFINISHED (`DictReader.cpp:473-476`). A set on a live object edits it with Remove(-1)
  and Append, so it sends UNLOADSTART and INSERTED per item; an ordinary array on a live
  list-notified owner gets the same from the owner, with the old items still in place. Structure lists
  are silent. `skipEvents` writes everything raw.
`get` writes PERSIST members by default; `persistOnly: false` includes other readable members.
It leaves out what a new instance holds, by Carbon's `AreEqual` tolerance; `full: true` includes defaults among
those members. `graphDefaults.js` captures member-row defaults from the first object a door creates,
straight after construction, or from one spare instance. Graph still chooses that instance, held defaults and
comparison policy; capture preserves collection sizes, object-cycle markers and copied value storage.
`diff(object, values)` returns what `set` would change and writes
nothing; a list is one whole value. Object metadata travels as `__bluemetadata__` through the store
given to `setMetadataStore`. A class's presentation is on its records (`ClassInfo.ui`,
each row's `VarEntry.ui`), read and written through `ClassInfoUI`; no value operation reads it.

`_id` marks an object's first occurrence and `{ _ref }` a later one; with `_type` these are the only reserved
keys. `_type` names resolve through the shared named class registry. Each name or alias selects its own
registered factory; refusal and factory errors do not fall back to construction. A failed operation completes
nothing and rolls nothing back.

A define lists its class's own members; the rest come along `chainTo`.

`CjsGraph.commitValues(object, names, options)` forwards to `graphNotifications.js`, which validates names
and dispatches OnModified for the object's NOTIFY members in member-table order. Null names selects all;
unknown names throw unless `skipValidation`. It keeps no baseline, compares nothing and visits no children.
Value-operation completion uses the same dispatcher; reference settlement, Initialize and list-event ordering
remain in CjsGraph. `graphClassInfo.js` supplies their shared first-row lookup. A notification that writes back
through set or commitValues must not loop.

ICjsGraphRoot is the optional base class: thin forwards and `__cjs`, which is null until
`CjsGraph.getState(object)` creates its CjsGraphState (`state`, `prepared`, `guid`). The state
is never a member, so no value operation reads or copies it. `IsDestructed()` reads DESTRUCTED;
`IsPendingDestruct()` reads PENDING. Neither allocates state. Its Destruct
forwards to `CjsGraph.destruct(object, options)`, which runs once and returns whether it ran.
An object already being destructed, or destructed, answers false. Otherwise its `OnDestruct(options)`
runs, one method found by ordinary dispatch, while the object still reads as alive; an answer of
false refuses, and nothing else happens. Then the state becomes DESTRUCTED and the legacy body-only
runner runs. It does not traverse members or clear references. An `OnDestruct` ends
with `return super.OnDestruct(options)`, or `return true` in a class with no parent that has one.

`CjsGraph.finalDelete(object)` runs an object's C++ destruction: each level's own
`destructor` (the class's `_Destructor`, the body of its Carbon destructor), derived first,
including bases, once per owning level. A `_Destructor` never calls super or another
level's. It reads and sets no state and enters no member; an object
whose class has no lifetime record has nothing to run.

`CjsBlueDesMan.FinalDelete` owns the newer ending path: each level's body, then its typed storage
members in reverse declaration order, then its bases. Embedded values end with the owner; ordinary
references enter the claims queue. Resource owners unregister their links; resMan owns resource ending.
The legacy root doors have not yet migrated to the manager's removal door.

`defineLifetime(ctor, { name, bases, destructor })` registers constructor-based ancestry
on a class with no define, on its record. A define records its class's lifetime itself
(`ClassInfoCompile.registerLifetime`); `isDefined` is true once a define has run.

Manual registration through `ClassInfo.registerClassInfo` or `BlueClasses.RegisterClasses` registers
named factories; it does not declare members, before or after importing Blue. Every alias
still selects its registered factory. Declare members through a `be.define({ ... })` or `meta.define({ ... })` bag
(above the class, or `meta.define({ ... })(Class)` without decorator syntax). Importing Blue installs
Blue's metadata store; otherwise call `CjsGraph.setMetadataStore(store)`.

## Traversal

The graph owns traversal: one iterative depth-first walk over declared object edges, in member and list order, each
object once. A member's `edge` gives its `kind` (`embed`, `ref`, `weak`), an optional child `type`
(constructor or registered name) and a `collection`. A member with no edge is a leaf and is not read. A missing or
undefined edge, a bad slot and an object that is not assignable to its declared class throw; null is absent. A plain
struct takes its declared class, and one shared plain struct must have one declared class; a class instance takes its
own. A collection is an array, or a Map or Set whose values are walked. Callbacks must not change topology or
declarations; a define during a walk throws. Each call depth keeps its own stack and marks between walks: a mark is the
walk's pass number in a WeakMap, overwritten in place, so a repeat walk allocates nothing and keeps nothing alive. Only
a plain struct also records its declared class. A finished or failed walk holds no graph object.

`CjsGraphTraversal` owns walk state and compiled selections; `CjsGraph` forwards these public calls.
The shared class-lookup leaf keeps traversal and value operations on the same admission rules.

`CjsGraph.traverse(root, visit, options)` is the ad hoc walk. `options.edges` selects embed/ref edges, both by default.
Weak and `notOwned` members are always skipped. Carbon-shaped `enumerateChildren` ignores our ownership flag.
`options.acceptMember(member, classInfo)` filters members (each name's rows come from its nearest record) before a name resolves to one row, per class, and must answer
the same for a class for as long as it is passed: a depth keeps the member lists of its last edges and acceptMember.
`visit(object, classInfo, parent, member, index)` is told where the object was found, as Carbon's EnumerateChildren
callbacks are (`Find.h`): `parent` and `member` are null for the root, and `index` is the position in the member's
collection, -1 for a direct member. It may return false to skip the object's children. `options.revisit`, with the
same arguments, is told of every later sighting of an object the walk already visited. A walk that wants a table from
object to where it was first found keeps its own Map and clears it when it ends. It returns the number of objects
visited.

`CjsGraph.select(root, plan, visit)` is the targeted walk, with a plan from
`CjsGraph.compileSelection({ matchClass, edges?, acceptMember? }, diagnostics?)`. The plan is compiled once per class,
without reading instances: which classes match, and which members can reach a match, through registered subclasses,
interfaces and class cycles; a dynamic or unregistered target counts as reachable, and `diagnostics` lists those. A
define recompiles it before the next walk. The walk enters only those members and calls `visit` for a matching object
only; false skips below that object, as Find's `prune` does. It does not read the branches it skips, so it does not
check them; `traverse` does. Its visitor gets where a match was found; later sightings are not reported.
`GetResources` is `select` with the resource plan. Carbon walks its member tables every time and has no compiled plan.

Carbon's `EnumerateChildren` (`Find.h`) is `BlueClasses.EnumerateChildren`: one object's children, each with its member
and index, by Carbon's rows along the exposure chain. It takes no origins. Blue's Find ports and `AllReferences` walk
with it, and `blue.EnumerateChildren` and `blue.EnumerateChildren__Filter` forward to it.
`CjsGraph.enumerateChildren(obj, onAttribute, onListItem, onDictItem, filter, allowedOrigins?)` remains only for the
callers that pass `ClassInfo.typedOrigins`, which walks every typed member along the JavaScript `extends` chain, until
they move to the traversal mask. Both read storage as Carbon reads a member at its offset, never through an accessor,
where `traverse` reads by key.

`test/resource/graph-selection-production.test.js` checks selection on the registered classes and real content
through tools-core: SOF ships, explosions, missiles, interiors, hangars, a scene holding six ships, and a doll.
`GetResources` and two other plans must equal what a full traversal over the same edges matches, in order.

`../blueexposure/graphTraits.js` holds the type table and re-exports Carbon's VARTYPE enum with unchanged names and values.
A leaf value goes through its row's BlueVariable (`CjsGraph.value*`); objects and containers of values through the handlers
under types/, found by the row's type (`CjsGraph._handlerOf`). ICjsGraphRoot provides operation forwards.

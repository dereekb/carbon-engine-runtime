# Independent graph foundation

This subtree uses shared constants and the Carbon records in `../blueexposure`. Blue may use it; it does not load Blue,
the define (`../blueexposure/define.js`), formats, Trinity or the legacy model barrel. It holds the graph root
(`ICjsGraphRoot`) and its per-object state (`CjsGraphState`); every value, copy, walk and destruct operation is Blue's,
behind the root's doors (`BeClasses.graph`).

The graph's classes are those a `be.define({ ... })` or `meta.define({ ... })` bag defines (`ClassInfo.define`), with
their `ClassInfo` records: the interface table, `parentClassInfo` (the class its exposure continues into) and
`baseList` (its C++ bases beside its JavaScript parent). `compiled` (`ClassInfoCompile`) holds the class's own rows
(`ownMembers`: its member table as declared, every row, then a CJS row for each typed field no row maps), built when
first asked. Member lookup walks `parentClassInfo`, as Carbon's does (`ClassInfo.GetEntries`, `GetEntry`); the prototype chain is the bases. Default values are not cloned or instantiated, and must not later be assigned
as shared mutable instance storage.

A member is a `VarEntry` row, listed in every table and never copied, filled once by `VarEntry.create__Member` from
its declaration: `name`, `key` (a field), `index` (-1 for none), `role`, `type` (the VARTYPE; the row has no type-name
field), `iid`, `variable` (its BlueVariable), `direct`, `length`, `bits`, `signed`, `ctor`, `item`,
`editFlags`, `options`, `edgeKind`, `edgeType`, `collection` and `owner`, from the graph type table
(`../blueexposure/graphTraits.js`). `editFlags` is the row's one flag word, Carbon's `EDITFLAGS` from
`global/consts`; a binary block is known by its type (`BINARYBLOCK`), and a resource by a row without PERSIST. No
value operation reads a binary block. A member takes a value through WRITE, PERSIST or RPERSIST, or when it has no
access flags; READ alone refuses one.
`edgeType` is always a list, the declared class first; empty is dynamic.

A class's record is built on first use (`ClassInfo.ready`). A define bumps a global revision, which a walk under way
checks; a later class changes no other record. Neither snapshot may be mutated; nothing but enums is frozen.

Compiled members preserve derived-first order, including same-name alternatives.
Filtering by flags must precede choosing one: Carbon's HIDDEN derived member can leave a base member visible.
No Blue flags are interpreted by the compiler itself.

Nested metadata/default values are borrowed declaration data and must not be mutated behind registration.
Compilation never constructs instances or reads their properties.

Object copying belongs to Blue's `Copier`, exported by `@carbonenginejs/runtime/blue`.
`CopyTo(source, target)` writes into an existing target; `CloneTo(source)` creates one.
Both return the destination or null. Copies walk Carbon's and our imposter rows
(`ClassInfo.valuesOrigins`), the rows Blue's readers and writers accept; a record
is usually copied through its values door, `record.Clone()`.

Copier compares native storage bytes, not the values writer's float tolerance.
It initializes an IInitialize target, including an existing target, or notifies
changed persisted members through INotify. Observed BlueLists retain their own
assignment callbacks; plain arrays carry no list observer. Copying does not
copy graph metadata or per-object lifetime state.

A define lists its class's own members; the rest come along `chainTo`.

ICjsGraphRoot is the base class of our graphable classes: thin doors and `__cjs`, which is null until a door
needs its CjsGraphState (`state`, `prepared`, `guid`). The state is never a member, so no value operation reads or
copies it. `IsDestructed()` reads DESTRUCTED; `IsPendingDestruct()` reads PENDING. Neither allocates state. Its
Destruct forwards to the destruction manager (`BeClasses.graph.desMan`), which runs once and returns whether it ran.
An object already being destructed, or destructed, answers false. Otherwise its `OnDestruct(options)`
runs, one method found by ordinary dispatch, while the object still reads as alive. Then the manager's
FinalDelete runs. Only a class with JavaScript destruction requirements defines `OnDestruct`; the root does
not. It returns nothing, and calls `super.OnDestruct(options)` last, only when a base defines one.

`CjsBlueDesMan.FinalDelete` runs an object's C++ destruction: each level's body (the class's `_Destructor`,
the body of its Carbon destructor), then its typed storage members in reverse declaration order, then its
bases. A `_Destructor` never calls super or another level's. Embedded values end with the owner; ordinary
references enter the claims queue. Resource owners unregister their links; resMan owns resource ending.

A define records its class's lifetime (`ClassInfoCompile.registerLifetime`), and the lifetimes of the bases it
names.

Manual registration through `ClassInfo.registerClassInfo` or `BlueClasses.RegisterClasses` registers
named factories; it does not declare members, before or after importing Blue. Every alias
still selects its registered factory. Declare members through a `be.define({ ... })` or `meta.define({ ... })` bag
(above the class, or `meta.define({ ... })(Class)` without decorator syntax).

## Walks

The root's `Traverse(visit, options)` door walks with Blue's traversal (`BeClasses.graph.traversal`, the
`blue.traversal` service): every object, list or container member that has a `@type`, by default; the row mask picks
`BLUE` or `BLUE_IMPOSTER` on request.

Carbon's `EnumerateChildren` (`Find.h`) is `BlueClasses.EnumerateChildren`: one object's children, each with its member
and index, by Carbon's rows along the exposure chain. It takes no origins. Blue's Find ports and `AllReferences` walk
with it, and `blue.EnumerateChildren` and `blue.EnumerateChildren__Filter` forward to it. It reads storage as Carbon
reads a member at its offset, never through an accessor.

`../blueexposure/graphTraits.js` holds the type table and re-exports Carbon's VARTYPE enum with unchanged names and values.

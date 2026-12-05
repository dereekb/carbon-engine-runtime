# Dropped Blue identities

This directory is an intentional quarantine, not an implementation backlog. Nothing here is imported by maintained code, exported from a package entry, or registered at runtime. Source walkers and builds exclude directories named `dropped`.

| File | Owner and disposition | Replacement / revival |
|---|---|---|
| `BlueDict.js` | Blue's native dictionary template; retained source for a superseded object-container pattern, not a supported runtime model. | Use lists of name-and-value item classes, as SOF's `EveSOFDataParameter*` do. No replacement dictionary constructor. Revive only after the dropped disposition is explicitly overturned. |
| `IBlueDict.js` | Blue's native dictionary interface; retained with the dropped dictionary, not an active exposure contract. | No replacement interface. Revive only after the dropped disposition is explicitly overturned. |

These two files preserve the selected `next/blue` source byte-for-byte, including its deprecated notices, original import strings and registration expressions. Their imports describe the original proof location and are not resolved for execution here. Do not import or evaluate these retained artifacts, repair their imports, register them, or add a barrel. They provide source history, not dictionary support for the values service or material owners.

Existing dropped BlueList records retain their individual dispositions in their source headers; these dictionary records do not change them.

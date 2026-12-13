import assert from "node:assert/strict";
import { test } from "node:test";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/blue/index.js";
import { getClassRegistrations } from "../../npm/dist/global/blueexposure/registry.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";

await ImportAllDistModules();

// What the readers read: each class's ClassInfo record (its persisted VarEntry rows).
const { ClassInfo } = await import("../../npm/dist/global/blueexposure/ClassInfo.js");

/** The row a reader finds under each name: the nearest class's that is persisted. */
function persisted(type)
{
  const byName = Object.create(null);
  // FindEntry: the first PERSIST row of each name in walk order (IRootReader.cpp:304-321).
  for (const member of ClassInfo.exposeToBlue(type).GetEntries(EDITFLAGS.PERSIST, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER))
  {
    if (!Object.hasOwn(byName, member.name)) byName[member.name] = member;
  }
  return byName;
}

test("a persisted member the graph compiled is the readers' own row, not a copy", () =>
{
  const copies = [];
  let shared = 0;

  for (const { name, type } of getClassRegistrations())
  {
    const members = persisted(type);

    // The persisted Blue rows by name, the nearest class's first (GetEntries walk order).
    const seen = new Set();
    for (const entry of ClassInfo.exposeToBlue(type).GetEntries(EDITFLAGS.PERSIST, ClassInfo.RowMask.BLUE))
    {
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      if (members[entry.name] === entry) shared++;
      else copies.push(`${name}.${entry.name}`);
    }
  }

  assert.ok(shared > 4000, `shared ${shared}`);
  assert.deepEqual(copies.slice(0, 40), [], `${copies.length} are copies`);
});

test("a class defines its own rows only, and the chain walk gives the readers' flattened list", () =>
{
  const differences = [];
  let own = 0, inherited = 0;

  for (const { name, type } of getClassRegistrations())
  {
    const info = ClassInfo.exposeToBlue(type);
    for (const row of info.compiled.ownMembers)
    {
      if (row.owner === info) own++;
      else differences.push(`${name}.${row.name}: defined by ${name}, owned by ${row.owner.classId}`);
    }

    // Each name once, the nearest class first: the readers' own selection.
    const names = [ ...new Set(info.GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS).map(member => member.name)) ];
    inherited += names.length - new Set(info.compiled.ownMembers.map(row => row.name)).size;
  }

  assert.ok(own > 4000, `own ${own}`);
  assert.ok(inherited > 1000, `inherited ${inherited}`);
  assert.deepEqual(differences.slice(0, 40), [], `${differences.length} differ`);
});

// The graph's compile runs after the schema's on every compile, so the row holds the graph's value.

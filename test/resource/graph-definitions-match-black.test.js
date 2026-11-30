import assert from "node:assert/strict";
import { test } from "node:test";
import { GraphMemberFlags } from "../../npm/dist/global/graph/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import "../../npm/dist/blue/index.js";
import { getClassRegistrations } from "../../npm/dist/global/blueexposure/registry.js";
import { ImportAllDistModules } from "../support/allDistClasses.js";

await ImportAllDistModules();

// What the readers read: each class's ClassInfo record (its persisted VarEntry rows).
const { ClassInfo } = await import("../../npm/dist/global/blueexposure/ClassInfo.js");

/** The row a reader finds under each name: the nearest class's that is persisted or runtime-only. */
function persisted(type)
{
  const byName = Object.create(null);
  for (const member of ClassInfo.exposeToBlue(type).compiled.members)
  {
    if ((member.flags & (EDITFLAGS.PERSIST | GraphMemberFlags.RUNTIMEONLY)) !== 0 && !Object.hasOwn(byName, member.name)) byName[member.name] = member;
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

    for (const [ member, entry ] of ClassInfo.exposeToBlue(type).entries)
    {
      if (members[member] === entry) shared++;
      else copies.push(`${name}.${member}`);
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
    const names = [ ...new Set(info.compiled.members.map(member => member.name)) ];
    inherited += names.length - new Set(info.compiled.ownMembers.map(row => row.name)).size;
  }

  assert.ok(own > 4000, `own ${own}`);
  assert.ok(inherited > 1000, `inherited ${inherited}`);
  assert.deepEqual(differences.slice(0, 40), [], `${differences.length} differ`);
});

test("one row per name between a class and its bases, and no CJS row for a name its chain maps", () =>
{
  // graph-methods-review.md § 1b (2026-12-01): the nearest record's rows of a name replace a base's; a record's own
  // rows of one name (an attribute beside a property) stay, and each table takes its row by flags.
  const twice = [], farther = [], mapped = [];
  let ownRepeats = 0;

  for (const { name, type } of getClassRegistrations())
  {
    const info = ClassInfo.exposeToBlue(type);
    const owners = new Map();
    for (const row of info.compiled.members)
    {
      const seen = owners.get(row.name);
      if (seen === undefined) owners.set(row.name, row.owner);
      else if (seen !== row.owner) twice.push(`${name}.${row.name}: ${seen.classId} and ${row.owner.classId}`);
      else ownRepeats++;
    }
    // Each name's rows come from the nearest record that has the name.
    for (const [ member, owner ] of owners)
    {
      const nearest = info.compiled.chain.find(record => record.compiled.ownMembers.some(row => row.name === member));
      if (nearest !== owner) farther.push(`${name}.${member}: ${owner.classId}, not ${nearest.classId}`);
    }

    // A typed field the chain already maps would make a flagless row that replaces the chain's, so values and the
    // readers would lose the name.
    const chainMaps = new Set();
    for (const record of info.compiled.chain.slice(1)) for (const row of record.memberTable) chainMaps.add(row.key).add(row.name);
    for (const row of info._typedFields) if (chainMaps.has(row.key) || chainMaps.has(row.name)) mapped.push(`${name}.${row.key}`);
  }

  assert.ok(ownRepeats > 10, `own repeats ${ownRepeats}`);
  assert.deepEqual(twice, []);
  assert.deepEqual(farther, []);
  assert.deepEqual(mapped, []);
});

// The graph's compile runs after the schema's on every compile, so the row holds the graph's value.

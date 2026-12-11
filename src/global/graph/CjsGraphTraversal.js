import { ClassInfo } from "../blueexposure/ClassInfo.js";
import { GraphMemberFlags } from "../blueexposure/graphTraits.js";
import { EDITFLAGS } from "../consts/blue.js";
import { ClassInfoCompile } from "../blueexposure/ClassInfoCompile.js";
import { getGraphObjectInfo } from "./graphClassInfo.js";

/**
 * A walk's Map forEach callback: one value into the frame's copied items.
 * @this {{copied: Array<*>, itemCount: number}} The frame.
 * @param {*} item The value.
 * @returns {void}
 */
function CopyItem(item)
{
  this.copied[this.itemCount++] = item;
}

/** Executes declared-edge walks and caches compiled selections over the shared class records. */
export class CjsGraphTraversal
{
  /** Unconstrained root type; declared child edges supply their own types. */
  static _noTypes = [];

  /** Counts definitions: a selection compiled before the last one is rebuilt on its next use, and a walk under way fails. */
  static get _revision() { return ClassInfo._revision; }

  /** Derived selection tables, weakly keyed by immutable selection descriptions. */
  static _selections = new WeakMap();

  /** Reusable traversal storage, isolated by active call depth for nested visitors. */
  static _traversals = [];

  /** traverse's options when none are given, so an omitted bag is not a new object per call. */
  static _noOptions = {};

  /** The bit each edge kind sets in a walk's edge mask. */
  static _edgeBits = { embed: 1, ref: 2, weak: 8 };

  /** The highest pass number before the marks restart: the largest small integer, which V8 stores unboxed. */
  static _maxPass = 0x3fffffff;

  /** Number of currently active synchronous traversals. */
  static _traversalDepth = 0;

  /**
   * Visits registered objects once, depth-first, in eligible declaration/list order.
   * visit(object, classInfo, parent, member, index) may return false to skip that object's children. parent and
   * member say where the object was found (null for the root), and index its position in that member's collection
   * (-1 for a direct member), as Carbon's EnumerateChildren callbacks do (Find.h:66-137).
   * options.revisit(object, classInfo, parent, member, index) is told of every later sighting of an object already
   * visited in this walk; the walk does not enter it again.
   * options.edges selects embed/ref edges (default both); weak and notOwned rows are always skipped;
   * options.acceptMember(member, classInfo) filters BEFORE a name resolves to one row (each name's rows come from its nearest record).
   *
   * Synchronous and read-only. Each call depth keeps the member lists of its last walk, so a repeat walk with the same
   * edges and acceptMember allocates nothing; acceptMember must answer the same for a class for as long as it is
   * passed. Nested calls have their own marks and stack; no graph objects survive in idle frames.
   */
  static traverse(root, visit, options = this._noOptions)
  {
    return this._traverse(root, visit, options, null);
  }

  /**
   * Compiles the plan a targeted walk follows, once, without reading any instance: which classes match, and which of
   * each class's members can lead to a match. A walk that repeats (GetResources) compiles its plan once and reuses it.
   * definition: { matchClass(classInfo), edges?, acceptMember(member, classInfo)? }, the last two as traverse takes
   * them. The predicates must answer the same for a class for the plan's lifetime; a define recompiles it.
   *
   * Ours: Carbon walks its member tables every time (Find.h:66-137) and has no compiled plan.
   *
   * @param {{matchClass: function(object): boolean, edges?: string[], acceptMember?: function(object, object): boolean}} definition The plan.
   * @param {?Array<object>} [diagnostics=null] Receives a record per member whose target class is unknown or dynamic.
   * @returns {object} The plan, for select.
   */
  static compileSelection(definition, diagnostics = null)
  {
    if (typeof definition.matchClass !== "function") throw new TypeError("Selection requires matchClass.");
    const selection = {
      matchClass: definition.matchClass,
      acceptMember: definition.acceptMember ?? null,
      edges: Array.from(definition.edges ?? ["embed", "ref"])
    };
    this._selections.set(selection, this._compileSelection(selection, diagnostics));
    return selection;
  }

  /**
   * The targeted walk: traverse's walk, entering only the members of a compiled plan that can lead to a match, and
   * calling visit(object, classInfo, parent, member, index) for a matching object only, with where it was found as
   * traverse gives it. A later sighting of a visited object is not reported. visit may return false to skip that object's
   * children, as Carbon's Find skips below a match with prune (Find.cpp:230-231). A define since the plan was
   * compiled recompiles it first.
   *
   * The walk does not read a branch the plan skips, so it does not check that branch's storage; traverse does.
   *
   * @param {?object} root Where the walk starts.
   * @param {object} selection A plan from compileSelection.
   * @param {function(object, object, ?object, ?object, number): (boolean|void)} visit Called per matching object.
   * @returns {number} How many objects were visited, matching or not.
   */
  static select(root, selection, visit)
  {
    let compiled = this._selections.get(selection);
    if (!compiled) throw new TypeError("Selection must come from compileSelection.");
    if (compiled.revision !== this._revision)
    {
      compiled = this._compileSelection(selection, null);
      this._selections.set(selection, compiled);
    }
    return this._traverse(root, visit, null, compiled);
  }

  /**
   * The one iterative walk behind traverse (options) and select (a compiled plan).
   *
   * Each call depth keeps its state between walks: its frames, a pass mark per object and, for traverse, the member
   * lists of its last edges and acceptMember. A mark is the pass number in a WeakMap, overwritten in place by the next
   * walk, so a repeat walk allocates nothing and no visited object is kept alive. A plain struct also records the class
   * it was declared as, so one struct declared as two classes throws; a class instance's class is its own.
   */
  static _traverse(root, visit, options, selection)
  {
    const depth = this._traversalDepth++;
    const state = this._traversals[depth] ??= {
      frames: [], seen: new WeakMap(), types: new WeakMap(), pass: 0,
      classes: new Map(), revision: -1, mask: 0, acceptMember: null
    };
    if (state.pass === this._maxPass)
    {
      state.seen = new WeakMap();
      state.types = new WeakMap();
      state.pass = 0;
    }
    const pass = ++state.pass;
    const revision = this._revision;

    // An ad hoc walk keeps the last walk's member lists while its edges, acceptMember and the declarations are the same.
    if (!selection)
    {
      const mask = this._edgeMask(options.edges ?? this._defaultEdges);
      const acceptMember = options.acceptMember ?? null;
      if (state.revision !== revision || state.mask !== mask || state.acceptMember !== acceptMember)
      {
        state.classes.clear();
        state.revision = revision;
        state.mask = mask;
        state.acceptMember = acceptMember;
      }
    }

    const revisit = selection ? null : options.revisit ?? null;
    let top = 0, count = 0;
    this._setFrame(state.frames, top, root, this._noTypes, null, null, -1);

    try
    {
      while (top >= 0)
      {
        if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");
        const frame = state.frames[top];

        if (!frame.members)
        {
          const object = frame.object;
          if (object === null)
          {
            this._clearFrame(frame);
            top--;
            continue;
          }

          const info = getGraphObjectInfo(object, frame.type);
          const plain = this._isPlain(object);
          if (state.seen.get(object) === pass)
          {
            if (plain && state.types.get(object) !== info) throw new TypeError("Shared graph struct has conflicting declared types.");
            if (revisit !== null) revisit(object, info, frame.parent, frame.member, frame.index);
            this._clearFrame(frame);
            top--;
            continue;
          }
          state.seen.set(object, pass);
          if (plain) state.types.set(object, info);
          count++;

          if (selection)
          {
            const row = selection.classes.get(info);
            if (row.matches && visit(object, info, frame.parent, frame.member, frame.index) === false)
            {
              this._clearFrame(frame);
              top--;
              continue;
            }
            frame.members = row.selected;
          }
          else if (visit(object, info, frame.parent, frame.member, frame.index) === false)
          {
            this._clearFrame(frame);
            top--;
            continue;
          }

          else
          {
            let members = state.classes.get(info);
            if (!members)
            {
              members = this._selectEdges(info, options);
              state.classes.set(info, members);
            }
            frame.members = members;
          }
        }

        if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");

        // Continue a collection before reading the next declared member.
        if (frame.itemIndex < frame.itemCount)
        {
          const index = frame.itemIndex++;
          this._setFrame(state.frames, ++top, frame.items[index], frame.type, frame.object, frame.collection, index);
          continue;
        }
        this._clearItems(frame);

        if (frame.memberIndex === frame.members.length)
        {
          this._clearFrame(frame);
          top--;
          continue;
        }

        const member = frame.members[frame.memberIndex++];
        const value = this._readEdge(frame.object, member);
        if (member.collection !== null)
        {
          this._setItems(frame, value, member);
          frame.type = member.edgeType;
        }
        else
        {
          this._setFrame(state.frames, ++top, value, member.edgeType, frame.object, member, -1);
        }
      }

      if (revision !== this._revision) throw new Error("Graph declarations changed during traversal.");
      return count;
    }
    finally
    {
      for (; top >= 0; top--) this._clearFrame(state.frames[top]);
      this._traversalDepth--;
    }
  }

  /** The edges traverse follows when its options name none: what an object holds strongly. */
  static _defaultEdges = [ "embed", "ref" ];

  /**
   * One bit per edge kind named; a kind the graph does not know adds none.
   * @param {string[]} edges Edge kinds.
   * @returns {number} The mask.
   */
  static _edgeMask(edges)
  {
    let mask = 0;
    for (let i = 0; i < edges.length; i++) mask |= this._edgeBits[edges[i]] ?? 0;
    return mask;
  }

  /**
   * Whether an object is a plain struct: no class of its own, so it takes the class its slot declares.
   * @param {object} object The object.
   * @returns {boolean} Whether its prototype is Object's or null.
   */
  static _isPlain(object)
  {
    const prototype = Object.getPrototypeOf(object);
    return prototype === Object.prototype || prototype === null;
  }

  /**
   * Starts a frame's collection. An array is read in place; a Map's or Set's values are copied into the frame's own
   * items array, which keeps its length between walks, so a repeat walk allocates nothing.
   * @param {object} frame The frame.
   * @param {*} value The member's value.
   * @param {object} member The member.
   * @returns {void}
   */
  static _setItems(frame, value, member)
  {
    frame.collection = member;
    frame.itemIndex = 0;
    if (Array.isArray(value))
    {
      frame.items = value;
      frame.itemCount = value.length;
      return;
    }
    if (!(value instanceof Map)) throw new TypeError(`Graph collection must be an array or Map: ${member.name}`);
    frame.items = frame.copied;
    frame.itemCount = 0;
    value.forEach(CopyItem, frame);
  }

  /**
   * Ends a frame's collection, releasing what its copied items held.
   * @param {object} frame The frame.
   * @returns {void}
   */
  static _clearItems(frame)
  {
    if (frame.items === frame.copied)
    {
      for (let i = 0; i < frame.itemCount; i++) frame.items[i] = null;
    }
    frame.items = null;
    frame.collection = null;
    frame.itemIndex = 0;
    frame.itemCount = 0;
  }

  /**
   * Reads one edge member's value: its field, or one slot of it.
   * @param {object} object The object holding the member.
   * @param {object} member The member's row.
   * @returns {*} The value; null is an absent edge.
   * @throws {TypeError} When the slot is outside its storage or the value is undefined.
   */
  static _readEdge(object, member)
  {
    const stored = object[member.key];
    if (member.index >= 0 && (!Array.isArray(stored) || member.index >= stored.length))
      throw new TypeError(`Graph member index is outside its storage: ${member.name}`);
    const value = member.index < 0 ? stored : stored[member.index];
    if (value === undefined) throw new TypeError(`Graph edge is undefined: ${member.name}`);
    return value;
  }

  /**
   * Derives reachability by propagating matches/dynamic edges through reverse dependencies.
   *
   * Cycles need no recursion or repeated whole-registry fixed-point scan. Classes exposing a declared IID are possible targets too. Unknown targets remain conservative until registration.
   */
  static _compileSelection(selection, diagnostics)
  {
    const revision = this._revision;
    const classes = new Map(), descendants = new Map();
    const queue = [];

    for (const info of ClassInfo._byType.values())
    {
      if (!info.exposed) continue;
      ClassInfo.ready(info);
      const full = this._selectEdges(info, selection);
      const matches = !!selection.matchClass(info);
      if (revision !== this._revision) throw new Error("Graph declarations changed during selection compilation.");

      const row = { info, full, matches, reachable: matches, parents: [], dependencies: [], selected: [] };
      classes.set(info, row);
      if (matches) queue.push(row);

      // Exact records, plain structs and explicit member-chain parents without a self IID need no QI.
      // Interface targets use exactly the same flat interface closure as runtime admission.
      const admitted = new Set([ info ]);
      // A chain parent with no graph definition (a Carbon exposure record only) is never an edge's declared type:
      // getClassInfo resolves a type to its nearest defined record, as _getObjectInfo admits it.
      for (const parent of ClassInfoCompile.getExposureChain(info))
      {
        if (parent.exposed && !ClassInfo.ready(parent).compiled.interfaces.has(parent.classId)) admitted.add(parent);
      }
      for (const name of info.compiled.interfaces)
      {
        const base = ClassInfo._byName.get(name);
        if (base) admitted.add(base);
      }
      for (const base of admitted)
      {
        let targets = descendants.get(base);
        if (!targets) descendants.set(base, targets = []);
        targets.push(row);
      }
    }

    for (const row of classes.values())
    {
      for (const member of row.full)
      {
        const types = member.edgeType;
        const known = types.map(type =>
        {
          const target = typeof type === "string" ? ClassInfo._byName.get(type) : ClassInfo._byType.get(type);
          return target?.exposed ? target : null;
        });
        const targets = types.length !== 0 && known.every(Boolean) ? known.flatMap(target => descendants.get(target) ?? []) : null;
        row.dependencies.push({ member, targets });
        if (targets)
        {
          for (const child of targets) child.parents.push(row);
        }
        else
        {
          if (!row.reachable)
          {
            row.reachable = true;
            queue.push(row);
          }
          if (diagnostics) diagnostics.push({
            className: row.info.classId, member: member.name,
            reason: types.length === 0 ? "dynamic" : "unregistered target"
          });
        }
      }
    }

    for (let i = 0; i < queue.length; i++)
    {
      for (const parent of queue[i].parents)
      {
        if (parent.reachable) continue;
        parent.reachable = true;
        queue.push(parent);
      }
    }

    for (const row of classes.values())
    {
      for (const dependency of row.dependencies)
      {
        let reachable = !dependency.targets;
        if (dependency.targets)
        {
          for (const target of dependency.targets)
          {
            if (target.reachable) { reachable = true; break; }
          }
        }
        if (reachable) row.selected.push(dependency.member);
      }
      // Only the warm execution data survives; discard compilation's dependency graph.
      row.parents = null;
      row.dependencies = null;
    }
    return { revision, classes };
  }

  /** Resolves eligible names before edge filtering, once per class per traversal. */
  static _selectEdges(info, options)
  {
    const selected = new Map();
    const edges = options.edges ?? ["embed", "ref"];
    for (const member of info.compiled.members)
    {
      // CjsGraph reads a property row only when it persists or is runtime-only.
      if (member.role === "property" && member.isProperty && (member.editFlags & EDITFLAGS.PERSIST) === 0
        && (member.flags & GraphMemberFlags.RUNTIMEONLY) === 0) continue;
      if (selected.has(member.name)) continue;
      if (options.acceptMember && !options.acceptMember(member, info)) continue;
      selected.set(member.name, member);
    }

    const members = [];
    for (const member of selected.values())
    {
      if (member.notOwned !== true && member.edgeKind !== "weak" && member.edgeKind !== null && edges.includes(member.edgeKind)) members.push(member);
    }
    return members;
  }

  /**
   * Reuses a depth frame rather than allocating one per visited object.
   * @param {object[]} frames The depth's frames.
   * @param {number} index The frame's position.
   * @param {?object} object The object the frame enters.
   * @param {Array<Function|string>} type The classes its slot declares.
   * @param {?object} parent The object it was found in; null for the root.
   * @param {?object} member The member it was found in; null for the root.
   * @param {number} position Its position in that member's collection; -1 for a direct member or the root.
   * @returns {void}
   */
  static _setFrame(frames, index, object, type, parent, member, position)
  {
    const frame = frames[index] ??= {
      object: null, type: null, parent: null, member: null, index: -1, members: null, memberIndex: 0,
      collection: null, items: null, itemIndex: 0, itemCount: 0, copied: []
    };
    frame.object = object;
    frame.type = type;
    frame.parent = parent;
    frame.member = member;
    frame.index = position;
    frame.memberIndex = 0;
    frame.itemIndex = 0;
    frame.itemCount = 0;
  }

  /** Releases all graph/declaration references when a frame completes or fails. */
  static _clearFrame(frame)
  {
    this._clearItems(frame);
    frame.object = null;
    frame.type = null;
    frame.parent = null;
    frame.member = null;
    frame.members = null;
  }

}

// Source: trinity/trinity/Tr2Event.h
import { meta } from "#schema";

/**
 * Native weak-owner multicast event. JavaScript passes template method arguments explicitly.
 *
 * @carbon
 */
@meta.define("Tr2Event")
export class Tr2Event
{
  /** @carbon */
  listeners = [];
  /** @carbon */
  inBroadcast = false;

  /**
   * Ours: each live owner's registered callbacks (one callback, or a Set of them), so Register's duplicate check
   * scans nothing. Held weakly, like the list's owners: a collected owner's entry goes with it.
   */
  _registered = new WeakMap();

  /**
   * Ours: the list length at which Register next drops the entries of collected owners. Carbon's weak refs go dead
   * the same way, but its listeners are released with their objects; here a collected owner leaves an entry only
   * Broadcast dropped, and a settled texture never broadcasts again, so a shared texture kept one dead entry for
   * every texture parameter that ever listened to it. The threshold doubles past the live count at each
   * compaction, so the list stays under twice its peak live length and a Register costs O(1) amortized.
   */
  _compactAt = Tr2Event.COMPACT_MIN;

  /** Ours: the list length below which Register never compacts. */
  static COMPACT_MIN = 64;

  /**
   * Registers a weak owner and its unbound member function (Tr2Event.h:58-64).
   *
   * @adapted
   * @carbon
   */
  RegisterListener(owner, method)
  {
    if (this.inBroadcast) throw new Error("Trying to register a listener while broadcasting an event");
    this.Register(owner, method);
  }

  /**
   * Unregisters one member, or all members of an owner (Tr2Event.h:78-105).
   *
   * @adapted
   * @carbon
   */
  UnregisterListener(owner, method)
  {
    if (this.inBroadcast) throw new Error("Trying to unregister a listener while broadcasting an event");
    if (method !== undefined) return this.Unregister(owner, method);
    // Ours: the same pass drops collected owners' entries.
    let removed = 0;
    const kept = this.listeners.filter(entry =>
    {
      const live = entry.owner.deref();
      if (live === owner) removed += 1;
      return live !== owner && live !== undefined;
    });
    if (removed === 0) throw new Error("Trying to unregister an unregistered listener");
    this.listeners = kept;
    this._registered.delete(owner);
  }

  /**
   * WeakRef substitutes for BlueWeakRefBase; JS keeps the dereferenced owner live during callbacks.
   *
   * @adapted
   * @carbon
   */
  Broadcast(...args)
  {
    this.inBroadcast = true;
    try
    {
      this.listeners = this.listeners.filter(entry => entry.owner.deref() !== undefined);
      this._compactAt = Math.max(Tr2Event.COMPACT_MIN, 2 * this.listeners.length);
      for (const entry of this.listeners) Tr2Event.methodWrapper(entry.owner.deref(), entry.callback, ...args);
    }
    finally { this.inBroadcast = false; }
  }

  /**
   * Explicit method argument replaces Carbon's template parameter (Tr2Event.h:148-151).
   *
   * @adapted
   * @carbon
   */
  static methodWrapper(owner, method, ...args)
  {
    return method.apply(owner, args);
  }

  /**
   * JS has no const-qualified methods; Carbon's const wrapper calls the same member (h:157-160).
   *
   * @adapted
   * @carbon
   */
  static constMethodWrapper(owner, method, ...args)
  {
    return method.apply(owner, args);
  }

  /**
   * Stores the native owner/callback pair; WeakRef replaces BlueWeakRefBase (Tr2Event.h:124-132).
   *
   * @adapted the duplicate check reads `_registered` and scans the list only to confirm a hit, and the list drops
   *   collected owners' entries when it reaches `_compactAt` (never mid-broadcast), so neither grows with them.
   * @carbon
   */
  Register(owner, callback)
  {
    const registered = this._registered.get(owner);
    if ((registered === callback || (registered instanceof Set && registered.has(callback)))
      && this.listeners.some(entry => entry.owner.deref() === owner && entry.callback === callback))
      throw new Error("Trying to register a listener already registered");
    if (!this.inBroadcast && this.listeners.length >= this._compactAt)
    {
      this.listeners = this.listeners.filter(entry => entry.owner.deref() !== undefined);
      this._compactAt = Math.max(Tr2Event.COMPACT_MIN, 2 * this.listeners.length);
    }
    this.listeners.push({ owner: new WeakRef(owner), callback });
    if (registered === undefined || registered === callback) this._registered.set(owner, callback);
    else if (registered instanceof Set) registered.add(callback);
    else this._registered.set(owner, new Set([ registered, callback ]));
  }

  /**
   * Removes the matching native owner/callback pair (Tr2Event.h:135-143).
   *
   * @implemented
   * @carbon
   */
  Unregister(owner, callback)
  {
    const index = this.listeners.findIndex(entry => entry.owner.deref() === owner && entry.callback === callback);
    if (index === -1) throw new Error("Trying to unregister an unregistered listener");
    this.listeners.splice(index, 1);
    const registered = this._registered.get(owner);
    if (registered === callback) this._registered.delete(owner);
    else if (registered instanceof Set)
    {
      registered.delete(callback);
      if (registered.size === 0) this._registered.delete(owner);
    }
  }
}

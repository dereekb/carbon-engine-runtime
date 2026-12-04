// Source: blue/include/BlueAsyncRes.h:23-28
import { meta } from "#schema";

/**
 * Receives notifications from an asynchronously loaded resource.
 *
 * Carbon: IBlueAsyncResNotifyTarget (blue/include/BlueAsyncRes.h:23-28)
 *
 * A plain C++ interface, not a Blue one: Carbon never exposes it, so it carries
 * no exposure. `BlueAsyncRes` calls `RebuildCachedData` when a load finishes
 * (or at once, for a target added to a prepared resource) and
 * `ReleaseCachedData` before a reload. Ours adds `RemoveCachedData`, for a
 * holder letting go of a resource for good.
 *
 * @carbon
 */
export class IBlueAsyncResNotifyTarget
{
  /**
   * `ReleaseCachedData( BlueAsyncRes* p )` - drop data derived from the resource.
   *
   * @abstract
   * @param {import("../resman/BlueAsyncRes.js").BlueAsyncRes} _resource The notifying resource.
   * @carbon
   */
  ReleaseCachedData(_resource) {}

  /**
   * `RebuildCachedData( BlueAsyncRes* p )` - rebuild data derived from the resource.
   *
   * @abstract
   * @param {import("../resman/BlueAsyncRes.js").BlueAsyncRes} _resource The notifying resource.
   * @carbon
   */
  RebuildCachedData(_resource) {}

  /**
   * Ours: lets go of a resource for good: releases what was derived from it,
   * empties every slot holding it, and removes the holder's notify link. The
   * resource manager calls it when a link expires. Native destructor bodies
   * instead call the resource's RemoveNotifyTarget directly; this callback
   * does not replace their teardown or the desMan's member release.
   *
   * @abstract
   * @param {import("../resman/BlueAsyncRes.js").BlueAsyncRes} _resource The resource let go of.
   */
  RemoveCachedData(_resource) {}
}

meta.decorateMethod(IBlueAsyncResNotifyTarget, "ReleaseCachedData", meta.abstract);
meta.decorateMethod(IBlueAsyncResNotifyTarget, "RebuildCachedData", meta.abstract);
meta.decorateMethod(IBlueAsyncResNotifyTarget, "RemoveCachedData", meta.abstract);
meta.define("IBlueAsyncResNotifyTarget")(IBlueAsyncResNotifyTarget);

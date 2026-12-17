import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/ITr2BoundingBox.h
import { be } from "#schema";


/**
 * Dependency-free contract for objects that publish a ready world-space axis-aligned bounding box.
 */
@be.interface("ITr2BoundingBox")
export class ITr2BoundingBox extends IRoot
{

    /**
     * Writes the current world-space minimum and maximum bounds.
     *
     * @abstract
     */
    @be.abstract
    GetWorldBoundingBox(_minBounds, _maxBounds)
    {
    }

    /**
     * Reports whether the provider can currently answer a bounds query.
     *
     * @abstract
     * @carbon
     */
    @be.abstract
    IsBoundingBoxReady()
    {
    }
}

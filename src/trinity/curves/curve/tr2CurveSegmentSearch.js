// Source: trinity/trinity/Curves/Tr2CurveSegmentSearch.h (trinity a0d47196)


/**
 * Index i of the key segment [keys[i], keys[i + 1]) that contains t, for a curve with at least two keys. Falls back
 * to the last segment when none contains t.
 *
 * The cached segment is a hint, updated to the segment found: curves sampled at steadily moving times find their
 * segment at or next to the cached one. Each caller sampling at its own times - a curve's own UpdateValue, or a
 * binding with a time offset - keeps its own hint, or they keep moving each other's and every lookup has to search.
 *
 * Carbon: FindCurveSegment (trinity/trinity/Curves/Tr2CurveSegmentSearch.h:17-60)
 *
 * @adapted Carbon's `size_t& cachedSegment` is element `index` of the caller's cache array, updated in place.
 * @param {ArrayLike<{time: number}>} keys The curve's keys, sorted by time.
 * @param {number} t Local time in seconds.
 * @param {number[]} segmentCaches The caller's segment cache array.
 * @param {number} index The element of segmentCaches that is this lookup's cache.
 * @returns {number} The index of the segment's first key.
 */
export function findCurveSegment(keys, t, segmentCaches, index)
{
  const count = keys.length;
  const cached = segmentCaches[index];

  if (cached + 1 < count)
  {
    const start = keys[cached].time;
    const end = keys[cached + 1].time;
    if (t >= start && t < end)
    {
      return cached;
    }
    if (t >= end && cached + 2 < count && t < keys[cached + 2].time)
    {
      return segmentCaches[index] = cached + 1;
    }
    if (t < start && cached > 0 && t >= keys[cached - 1].time)
    {
      return segmentCaches[index] = cached - 1;
    }
  }

  // Keys are kept sorted by time, so binary search for the segment: std::upper_bound, the first key after t.
  let found = 0;
  for (let length = count; length > 0;)
  {
    const step = length >>> 1;
    if (t < keys[found + step].time)
    {
      length = step;
    }
    else
    {
      found += step + 1;
      length -= step + 1;
    }
  }
  if (found > 0 && found < count && t >= keys[found - 1].time && t < keys[found].time)
  {
    return segmentCaches[index] = found - 1;
  }

  // Keys edited out of order without being re-sorted: try every segment.
  for (let i = 0; i + 1 < count; ++i)
  {
    if (t >= keys[i].time && t < keys[i + 1].time)
    {
      return segmentCaches[index] = i;
    }
  }
  return segmentCaches[index] = count - 2;
}

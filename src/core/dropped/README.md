# Dropped classes - deliberately not ported, never exported

Carbon classes from `core`'s domains that CarbonEngineJS has decided not to port
as runtime classes. They are kept as provenance only: nothing here is exported,
bundled or imported by runtime code. Do not add an `index.js`.

## FrameOwner and FrameDeleter

`videoplayer/Metadata.h:120-158`. Carbon's frame queues hand out raw `Frame*`,
so `FrameOwner` says how a finished frame is returned to its pool or deleted,
and `FrameDeleter` is the `unique_ptr` deleter that calls it. A JavaScript frame
is reclaimed when nothing holds it, so neither is needed. The live video ports
are in `src/core/platform/video`.

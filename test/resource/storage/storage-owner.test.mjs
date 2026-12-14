import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { CjsStorage, CjsStorageBackend, CjsIndexedDBStorage } from "../../../src/resource/storage/index.js";
import { matchesStorage, storageKey } from "../../../src/resource/storage/storageRecord.js";

const KiB = 1024;

// Synthetic bank data: a member block of one repeated byte, and the offset table a bank's members would carry.
function block(fill, size = KiB)
{
    return new Uint8Array(size).fill(fill);
}

function offsets(count)
{
    return { offsets: Uint32Array.from({ length: count }, (_, i) => i * KiB), sizes: new Uint32Array(count).fill(KiB) };
}

function indexed(factory = new IDBFactory(), name = "owners")
{
    return new CjsIndexedDBStorage({ name, indexedDB: factory, keyRange: IDBKeyRange });
}

async function keys(owner, collection)
{
    return (await owner.List(collection)).map(row => row.key).sort();
}

test("owners register once on the service and are found by namespace", async () =>
{
    const service = new CjsStorage();
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 8 * KiB });
    assert.equal(service.GetOwner("aud"), aud);
    assert.equal(service.GetOwner("shaders"), null);
    assert.throws(() => service.RegisterOwner("aud"), /already registered/);
    assert.throws(() => service.RegisterOwner(""), TypeError);
    await service.Close();
    assert.throws(() => service.RegisterOwner("late"), /closed/);
    await assert.rejects(aud.Read("blocks", "a"), /closed/);
});

test("a content key is the SHA-256 of the bytes, so equal blocks share one record", async () =>
{
    assert.equal(await CjsStorage.contentKey(new TextEncoder().encode("abc")),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(await CjsStorage.contentKey(block(7)), await CjsStorage.contentKey(block(7).buffer));
    assert.notEqual(await CjsStorage.contentKey(block(7)), await CjsStorage.contentKey(block(8)));
});

test("bank blocks are evicted least recently read first, and bytes come back unencoded", async () =>
{
    let now = 0;
    const backend = indexed();
    const service = new CjsStorage({ backend, now: () => ++now });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 3 * KiB });

    const ids = [];
    for (let i = 0; i < 3; i++)
    {
        ids.push(await CjsStorage.contentKey(block(i)));
        assert.equal((await aud.Write("blocks", ids[i], block(i), { kind: "cache" })).persisted, true);
    }

    // Reading the oldest block makes the second the least recently read.
    assert.equal((await aud.Read("blocks", ids[0])).value[0], 0);
    ids.push(await CjsStorage.contentKey(block(3)));
    await aud.Write("blocks", ids[3], block(3), { kind: "cache" });
    assert.deepEqual(await keys(aud, "blocks"), [ids[0], ids[2], ids[3]].sort());

    const stored = await backend.Read({ namespace: "aud", collection: "blocks", key: ids[3] });
    assert.ok(stored.value instanceof Uint8Array);
    assert.equal(stored.value.byteLength, KiB);

    const usage = await aud.GetUsage();
    assert.equal(usage.persistentCacheBytes, 3 * KiB);
    assert.equal(usage.persistentEntries, 3);
    await service.Close();
});

test("pinned blocks are never evicted; a batch that cannot fit is refused before anything is deleted", async () =>
{
    let now = 0;
    const backend = indexed();
    const service = new CjsStorage({ backend, now: () => ++now });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB, maxMemoryEntries: 2 });

    await aud.WriteBatch("blocks", [{ key: "a", value: block(1), kind: "cache" }, { key: "b", value: block(2), kind: "cache" }]);
    aud.Pin("blocks", "a");
    aud.Pin("blocks", "b");
    aud.Pin("blocks", "b");

    const refused = await aud.Write("blocks", "c", block(3), { kind: "cache" });
    assert.equal(refused.persisted, false);
    assert.equal(refused.error.name, "QuotaExceededError");
    assert.ok(await backend.Read({ namespace: "aud", collection: "blocks", key: "a" }));
    assert.ok(await backend.Read({ namespace: "aud", collection: "blocks", key: "b" }));

    // Pins count; the last unpin makes a block evictable at the next write.
    aud.Unpin("blocks", "b");
    assert.equal(aud.IsPinned("blocks", "b"), true);
    aud.Unpin("blocks", "b");
    assert.equal(aud.IsPinned("blocks", "b"), false);
    assert.equal((await aud.Write("blocks", "c", block(3), { kind: "cache" })).persisted, true);
    assert.deepEqual(await keys(aud, "blocks"), ["a", "c"]);
    assert.equal(aud.memory.records.has(storageKey({ namespace: "aud", collection: "blocks", key: "a" })), true);
    await service.Close();
});

test("owners never evict each other: aud pressure leaves settings and shader records alone", async () =>
{
    let now = 0;
    const service = new CjsStorage({ backend: indexed(), now: () => ++now });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB });
    const shaders = service.RegisterOwner("shaders", { maxPersistentBytes: 4 * KiB });
    const settings = service.RegisterOwner("settings");

    await settings.Write("graphics", "quality", { shadows: "high" });
    await shaders.Write("compiled", "quad", block(9), { kind: "cache" });
    for (let i = 0; i < 6; i++) await aud.Write("blocks", i, block(i), { kind: "cache" });
    await aud.Write("offsets", "bank-1", offsets(4), { kind: "cache" });

    assert.equal((await settings.Read("graphics", "quality")).value.shadows, "high");
    assert.equal((await shaders.Read("compiled", "quad")).found, true);
    assert.ok((await aud.GetUsage()).persistentCacheBytes <= 2 * KiB);
    assert.deepEqual((await aud.Read("offsets", "bank-1")).value.offsets, offsets(4).offsets);

    // A purge is the owner's own: saved settings survive theirs, and aud's leaves shaders untouched.
    assert.deepEqual(await settings.Purge(), { deleted: 0 });
    await aud.Purge();
    assert.deepEqual(await keys(aud), []);
    assert.equal((await shaders.Read("compiled", "quad")).found, true);
    await service.Close();
});

test("a settings owner upgrades an old version by listing it, reading it and writing the new one", async () =>
{
    const service = new CjsStorage({ backend: indexed() });
    const settings = service.RegisterOwner("settings");
    await settings.Write("workspace", "layout", { panels: 2 });

    assert.equal((await settings.Read("workspace", "layout", { version: 2 })).reason, "version");
    const [row] = await settings.List("workspace");
    const old = await settings.Read("workspace", "layout", { version: row.version });
    await settings.Write("workspace", "layout", { panels: old.value.panels, scale: 1 }, { version: 2 });
    assert.deepEqual((await settings.Read("workspace", "layout", { version: 2 })).value, { panels: 2, scale: 1 });
    await service.Close();
});

test("read times reach the backend lazily and order eviction in the next session", async () =>
{
    let now = 0;
    const factory = new IDBFactory();
    const first = new CjsStorage({ backend: indexed(factory), now: () => ++now });
    const aud = first.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB });
    await aud.Write("blocks", "a", block(1), { kind: "cache" });
    await aud.Write("blocks", "b", block(2), { kind: "cache" });
    await aud.Read("blocks", "a");
    await first.Close();

    const second = new CjsStorage({ backend: indexed(factory), now: () => ++now });
    const next = second.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB });
    await next.Write("blocks", "c", block(3), { kind: "cache" });
    assert.deepEqual(await keys(next, "blocks"), ["a", "c"]);
    await second.Close();
});

test("Trim reloads what another session wrote and evicts down to the budget", async () =>
{
    let now = 0;
    const factory = new IDBFactory();
    const service = new CjsStorage({ backend: indexed(factory), now: () => ++now });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB });
    await aud.Write("blocks", "a", block(1), { kind: "cache" });

    const other = new CjsStorage({ backend: indexed(factory), now: () => ++now });
    const tab = other.RegisterOwner("aud", { maxPersistentBytes: 4 * KiB });
    await tab.WriteBatch("blocks", [{ key: "b", value: block(2), kind: "cache" }, { key: "c", value: block(3), kind: "cache" }]);
    await other.Close();

    assert.deepEqual(await aud.Trim(), { evicted: 1 });
    assert.deepEqual(await keys(aud, "blocks"), ["b", "c"]);
    await service.Close();
});

test("an IndexedDB version 1 database gains value-free entries on upgrade", async () =>
{
    const factory = new IDBFactory();
    const address = key => ({ namespace: "aud", collection: "blocks", key });
    await new Promise((resolve, reject) =>
    {
        const request = factory.open("owners", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "storageID" });
        request.onerror = () => reject(request.error);
        request.onsuccess = () =>
        {
            const database = request.result;
            const transaction = database.transaction("records", "readwrite");
            for (const key of ["a", "b"])
            {
                transaction.objectStore("records").put({ storageID: storageKey(address(key)),
                    record: { address: address(key), kind: "cache", version: 1, value: block(1), updatedAt: key === "a" ? 1 : 2, expiresAt: null } });
            }
            transaction.oncomplete = () => { database.close(); resolve(); };
        };
    });

    const backend = indexed(factory);
    const entries = [];
    for await (const entry of backend.ListEntries({ namespace: "aud" })) entries.push(entry);
    assert.deepEqual(entries.map(entry => [entry.address.key, entry.estimatedSize, Object.hasOwn(entry, "value")]),
        [["a", KiB, false], ["b", KiB, false]]);

    // The upgraded records take part in eviction: the older write goes first.
    const service = new CjsStorage({ backend, now: () => 10 });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB });
    await aud.Write("blocks", "c", block(3), { kind: "cache" });
    assert.deepEqual(await keys(aud, "blocks"), ["b", "c"]);
    await service.Close();
});

test("a backend with only the four record methods gets listing and read times from the base class", async () =>
{
    // The shape a host's own store (a Node file store, say) starts from.
    class MapBackend extends CjsStorageBackend
    {
        persistent = true;
        rows = new Map();
        async Read(address) { return structuredClone(this.rows.get(storageKey(address)) ?? null); }
        async WriteBatch(records) { for (const record of records) this.rows.set(storageKey(record.address), structuredClone(record)); }
        async Delete(address) { this.rows.delete(storageKey(address)); }
        async *List(query) { for (const record of this.rows.values()) if (matchesStorage(record, query)) yield structuredClone(record); }
    }

    let now = 0;
    const backend = new MapBackend();
    const service = new CjsStorage({ backend, now: () => ++now });
    const aud = service.RegisterOwner("aud", { maxPersistentBytes: 2 * KiB, maxMemoryBytes: 0 });
    await aud.Write("blocks", "a", block(1), { kind: "cache" });
    await aud.Write("blocks", "b", block(2), { kind: "cache" });
    await aud.Read("blocks", "a");
    await aud.Flush();
    assert.ok(backend.rows.get(storageKey({ namespace: "aud", collection: "blocks", key: "a" })).accessedAt >
        backend.rows.get(storageKey({ namespace: "aud", collection: "blocks", key: "b" })).accessedAt);

    await aud.Write("blocks", "c", block(3), { kind: "cache" });
    assert.deepEqual(await keys(aud, "blocks"), ["a", "c"]);
    await service.Close();
});

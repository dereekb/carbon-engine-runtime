import { parentPort } from "node:worker_threads";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { CjsStorage, CjsIndexedDBStorage } from "../../../src/resource/storage/index.js";

const service = new CjsStorage({ backend: new CjsIndexedDBStorage({ indexedDB: new IDBFactory(), keyRange: IDBKeyRange }) });
const storage = service.RegisterOwner("worker");
await storage.Write("artifacts", "shader", { bytes: new Uint8Array([3, 1, 4]), id: 9007199254740993n });
const result = await storage.Read("artifacts", "shader");
await service.Close();
parentPort.postMessage(result, [result.value.bytes.buffer]);

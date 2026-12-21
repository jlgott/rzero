// Browser storage (IndexedDB): the log lives here. One event per record.
import { merge } from "./core.js";
const DB_NAME = "rzero";
const STORE = "log"; // the old "events" store stays untouched
function open() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 2);
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains(STORE)) {
                request.result.createObjectStore(STORE, { keyPath: "id" });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}
// Ask the browser not to clear our data.
// Gives true if the browser agreed, false if it refused or cannot.
export async function askPersist() {
    if (!navigator.storage?.persist)
        return false;
    return navigator.storage.persist();
}
export async function loadAll() {
    const db = await open();
    try {
        const stored = await new Promise((resolve, reject) => {
            const request = db.transaction(STORE).objectStore(STORE).getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        return merge(stored, []);
    }
    finally {
        db.close();
    }
}
// Add events (never change or delete old ones).
export async function append(events) {
    const db = await open();
    try {
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, "readwrite");
            for (const e of events)
                tx.objectStore(STORE).put(e);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    }
    finally {
        db.close();
    }
}

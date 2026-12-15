// G3code keeps its own data (realms, folders, colors, icons, links, instructions) in this
// browser's localStorage, and mirrors it to the G3code data server (~/.g3code/data.json) so a
// browser reset or a second machine does not lose it. The server is optional: without it
// everything keeps working from localStorage alone.
const SERVER_URL = "http://127.0.0.1:37373";
const SYNCED_KEYS: ReadonlySet<string> = new Set([
  "t3code:realm-data:v1",
  "t3code:pinned-thread-style:v1",
  "t3code:thread-links:v1",
  "t3code:thread-prompt:v1",
  "t3code:pinned-browsers:v1",
]);
// Keys changed here and not yet saved on the server. They win over the server's copy.
const DIRTY_KEY = "t3code:g3-sync-dirty:v1";
const PUSH_DELAY_MS = 600;
const REQUEST_TIMEOUT_MS = 2000;

interface ServerData {
  readonly keys: Readonly<Record<string, { readonly value: string; readonly updatedAt: string }>>;
}

const readDirty = (storage: Storage): Set<string> => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DIRTY_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
};

async function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${SERVER_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

export function startG3Sync(): void {
  if (typeof window === "undefined" || typeof Storage === "undefined") return;
  const storage = window.localStorage;
  const dirty = readDirty(storage);
  const saveDirty = () => {
    try {
      originalSetItem.call(storage, DIRTY_KEY, JSON.stringify([...dirty]));
    } catch {
      // Without storage nothing can be marked; the next start pulls from the server.
    }
  };
  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const push = async (key: string) => {
    const value = storage.getItem(key);
    try {
      const reply =
        value === null
          ? await request(`/data/${encodeURIComponent(key)}`, { method: "DELETE" })
          : await request(`/data/${encodeURIComponent(key)}`, {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ value }),
            });
      if (reply.ok && storage.getItem(key) === value) {
        dirty.delete(key);
        saveDirty();
      }
    } catch {
      // Server not running: the key stays marked and goes out at the next start.
    }
  };

  const schedule = (key: string) => {
    dirty.add(key);
    saveDirty();
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        void push(key);
      }, PUSH_DELAY_MS),
    );
  };

  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    originalSetItem.call(this, key, value);
    if (this === storage && SYNCED_KEYS.has(key)) schedule(key);
  };
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    originalRemoveItem.call(this, key);
    if (this === storage && SYNCED_KEYS.has(key)) schedule(key);
  };

  const sync = async () => {
    let remote: ServerData;
    try {
      const reply = await request("/data");
      if (!reply.ok) return;
      remote = (await reply.json()) as ServerData;
    } catch {
      return;
    }
    for (const key of SYNCED_KEYS) {
      const local = storage.getItem(key);
      const server = remote.keys[key];
      if (dirty.has(key) || (server === undefined && local !== null)) {
        if (!timers.has(key)) void push(key);
      } else if (server !== undefined && server.value !== local) {
        originalSetItem.call(storage, key, server.value);
        // The stores already reload when another window changes their key.
        window.dispatchEvent(
          new StorageEvent("storage", { key, newValue: server.value, storageArea: storage }),
        );
      }
    }
  };

  void sync();
  window.addEventListener("focus", () => void sync());
}

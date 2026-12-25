// Offline expense queue in IndexedDB, shared by the page and the service worker (sw.js importScripts this).
// Items carry their own id + createdAt, and the server ignores repeats, so double-sending is harmless.
self.hq = {
  _db: null,
  open() {
    return (this._db ??= new Promise((res, rej) => {
      const r = indexedDB.open('hisaab', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  },
  async get(k) {
    const db = await this.open();
    return new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  },
  async set(k, v) {
    const db = await this.open();
    return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
  },
  async queue() { return (await this.get('queue')) || []; },
  async add(item) { await this.set('queue', [...(await this.queue()), item]); },
  async remove(id) { await this.set('queue', (await this.queue()).filter((x) => x.id !== id)); },
  /** Sends queued expenses. Returns how many are still waiting. */
  async flush() {
    const token = await this.get('token');
    if (!token) return (await this.queue()).length;
    for (const item of await this.queue()) {
      let res;
      try {
        res = await fetch('/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'addExpense', ...item }) });
      } catch { break; } // still offline
      // Drop on success, or on a validation error that a retry can never fix.
      if (res.ok || res.status === 400 || res.status === 404) await this.remove(item.id);
      else break;
    }
    return (await this.queue()).length;
  },
};

const memory = new Map();
// Pending changes that could not reach disk override stale persisted values.
const pending = new Set();
const selfTest = ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname) &&
  new URLSearchParams(globalThis.location.search).has("selftest");
let persistent = true;
export const gameStorage = {
  get persistent() {
    return persistent;
  },
  getItem(key) {
    if (selfTest || pending.has(key)) return memory.get(key) ?? null;
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) memory.set(key, value);
      else memory.delete(key);
      return value;
    } catch {
      persistent = false;
      return memory.get(key) ?? null;
    }
  },
  setItem(key, value) {
    memory.set(key, String(value));
    if (selfTest) return true;
    try {
      window.localStorage.setItem(key, String(value));
      pending.delete(key);
      return true;
    } catch {
      persistent = false;
      pending.add(key);
      return false;
    }
  },
  removeItem(key) {
    memory.delete(key);
    if (selfTest) return true;
    try {
      window.localStorage.removeItem(key);
      pending.delete(key);
      return true;
    } catch {
      persistent = false;
      pending.add(key);
      return false;
    }
  },
};

// A restore reloads the page, so its writes must survive beyond this session.
export function persistCampaignRestore(state) {
  const activeKey = "warclash-save";
  const recoveryKey = "warclash-local-before-cloud";
  const replacement = JSON.stringify(state);
  const current = gameStorage.getItem(activeKey);

  function write(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      return false;
    }
    memory.set(key, value);
    pending.delete(key);
    return true;
  }

  if (current && !write(recoveryKey, current)) return "backup-failed";
  if (!write(activeKey, replacement)) return "restore-failed";
  return "restored";
}

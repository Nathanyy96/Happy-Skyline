const memory = new Map();
let persistent = true;
export const gameStorage = {
  get persistent() {
    return persistent;
  },
  getItem(key) {
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) memory.set(key, value);
      return value ?? memory.get(key) ?? null;
    } catch {
      persistent = false;
      return memory.get(key) ?? null;
    }
  },
  setItem(key, value) {
    memory.set(key, String(value));
    try {
      window.localStorage.setItem(key, String(value));
      return true;
    } catch {
      persistent = false;
      return false;
    }
  },
  removeItem(key) {
    memory.delete(key);
    try {
      window.localStorage.removeItem(key);
      return true;
    } catch {
      persistent = false;
      return false;
    }
  },
};

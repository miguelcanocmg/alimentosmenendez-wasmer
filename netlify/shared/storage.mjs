import fs from "node:fs";
import path from "node:path";

// Resolves persistent storage directory:
// 1. Explicit DATA_DIR env var (recommended for Wasmer Edge: /data)
// 2. /data if mounted in the container
// 3. Local ./data folder fallback for development
function resolveDataDir() {
  if (process.env.DATA_DIR && process.env.DATA_DIR.trim()) {
    return path.resolve(process.env.DATA_DIR.trim());
  }
  try {
    if (fs.existsSync("/data") && fs.statSync("/data").isDirectory()) {
      fs.accessSync("/data", fs.constants.W_OK);
      return "/data";
    }
  } catch {
    // Fall through to local ./data directory
  }
  return path.resolve(process.cwd(), "data");
}

const DATA_DIR = resolveDataDir();
const cache = new Map();

function sanitizeName(name) {
  return String(name || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
}

function getFilePath(name) {
  return path.join(DATA_DIR, `${sanitizeName(name)}.json`);
}

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadStore(name) {
  if (cache.has(name)) return cache.get(name);
  const filePath = getFilePath(name);
  let data = {};
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed;
      }
    }
  } catch (err) {
    console.warn(`[storage] Failed to read ${filePath}, starting fresh:`, err.message);
  }
  cache.set(name, data);
  return data;
}

function persistStore(name, data) {
  ensureDir();
  const filePath = getFilePath(name);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

// Simple per-store write serialization so concurrent edits don't clobber writes
const writeQueues = new Map();

function enqueueWrite(name, fn) {
  const prev = writeQueues.get(name) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeQueues.set(name, next.catch(() => {}));
  return next;
}

export function getStore({ name = "default" } = {}) {
  const storeName = sanitizeName(name);
  return {
    async get(key, options = {}) {
      const data = loadStore(storeName);
      if (!Object.prototype.hasOwnProperty.call(data, key)) return null;
      const value = data[key];
      if (options.type === "json") {
        return structuredClone(value);
      }
      return typeof value === "string" ? value : JSON.stringify(value);
    },
    async setJSON(key, value) {
      return enqueueWrite(storeName, async () => {
        const data = loadStore(storeName);
        data[key] = structuredClone(value);
        persistStore(storeName, data);
      });
    },
    async delete(key) {
      return enqueueWrite(storeName, async () => {
        const data = loadStore(storeName);
        delete data[key];
        persistStore(storeName, data);
      });
    },
  };
}

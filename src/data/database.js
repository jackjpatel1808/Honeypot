import initSqlJs from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { randomUUID } from '../uuid';
import { createSqlJsAdapter } from './sqlAdapter';
import { createRepository } from './repository';

const IDB_NAME = 'honeypot-sqlite';
const IDB_STORE = 'files';
const IDB_KEY = 'honeypot.db';
const FALLBACK_KEY = 'honeypot.sqlite.b64';

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readDbBytes() {
  try {
    const idb = await openIdb();
    const result = await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    if (result instanceof Uint8Array) return result;
    if (result instanceof ArrayBuffer) return new Uint8Array(result);
    return null;
  } catch {
    try {
      const b64 = localStorage.getItem(FALLBACK_KEY);
      return b64 ? base64ToBytes(b64) : null;
    } catch {
      return null;
    }
  }
}

async function writeDbBytes(bytes) {
  try {
    const idb = await openIdb();
    await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    idb.close();
  } catch {
    try {
      localStorage.setItem(FALLBACK_KEY, bytesToBase64(bytes));
    } catch {
      // Storage quota exceeded or blocked.
    }
  }
}

let connection;

export function getRepository() {
  if (!connection) {
    connection = (async () => {
      const SQL = await initSqlJs({
        locateFile: () => sqlWasmUrl,
      });
      const existing = await readDbBytes();
      const sqliteDb = existing ? new SQL.Database(existing) : new SQL.Database();
      const adapter = createSqlJsAdapter(sqliteDb);
      return createRepository(adapter, randomUUID, (db) => writeDbBytes(db.exportBytes()));
    })().catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function loadBook() {
  const repo = await getRepository();
  return repo.load(
    () => localStorage.getItem('honeypot.web.v1') ?? localStorage.getItem('honeypot.v1'),
  );
}

export async function saveBook(book) {
  const repo = await getRepository();
  return repo.save(book);
}

export async function getAppMeta(key) {
  const repo = await getRepository();
  return repo.getMeta(key);
}

export async function setAppMeta(key, value) {
  const repo = await getRepository();
  return repo.setMeta(key, value);
}

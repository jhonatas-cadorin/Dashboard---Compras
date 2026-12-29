/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Módulo de Armazenamento Resiliente em IndexedDB
 * Previne erros de QuotaExceededError do localStorage ao salvar planilhas grandes (>5MB).
 */

const DB_NAME = 'cortex_storage_db';
const STORE_NAME = 'keyval_store';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB não suportado neste ambiente.'));
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Falha ao abrir IndexedDB'));
    };
  });

  return dbPromise;
}

/**
 * Salva com segurança qualquer valor (mesmo planilhas >5MB) sem disparar QuotaExceededError.
 */
export async function setItemSafe<T>(key: string, value: T): Promise<void> {
  try {
    const db = await getDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);

      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });

    // Opcional: tenta salvar um espelho leve no localStorage para chave curta/leve, ignorando QuotaExceededError
    try {
      const str = JSON.stringify(value);
      if (str.length < 500000) {
        localStorage.setItem(key, str);
      }
    } catch {
      // Ignora silenciosamente se o localStorage já estiver lotado
    }
  } catch (err) {
    console.warn('[Storage] Falha no IndexedDB, tentando fallback para localStorage:', err);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (lsErr) {
      console.error('[Storage] Erro crítico ao salvar dados (Quota excedida no localStorage):', lsErr);
      throw lsErr;
    }
  }
}

/**
 * Recupera dados do IndexedDB com fallback transparente para localStorage.
 */
export async function getItemSafe<T>(key: string): Promise<T | null> {
  try {
    const db = await getDB();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);

      req.onsuccess = () => {
        resolve(req.result !== undefined ? (req.result as T) : null);
      };
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });

    if (result !== null) {
      return result;
    }
  } catch (err) {
    console.warn('[Storage] Falha ao ler do IndexedDB, tentando localStorage:', err);
  }

  // Fallback para localStorage
  try {
    const item = localStorage.getItem(key);
    if (item) {
      return JSON.parse(item) as T;
    }
  } catch {
    // Ignorado
  }

  return null;
}

/**
 * Remove chave de ambos IndexedDB e localStorage.
 */
export async function removeItemSafe(key: string): Promise<void> {
  try {
    const db = await getDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);

      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[Storage] Falha ao remover de IndexedDB:', err);
  }

  try {
    localStorage.removeItem(key);
  } catch {
    // Ignorado
  }
}

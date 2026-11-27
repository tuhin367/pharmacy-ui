import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { drizzle, ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export type AppDatabase = ExpoSQLiteDatabase<typeof schema>;

let _expoDb: SQLite.SQLiteDatabase | null = null;
let _db: AppDatabase | null = null;
let _initPromise: Promise<AppDatabase> | null = null;

/**
 * Initializes the SQLite database safely across platforms:
 * - On Web: uses openDatabaseAsync in the browser so the Worker & WASM load without
 *   blocking the main thread (preventing "Sync operation timeout") and skips Node SSR.
 * - On Native (iOS/Android): opens synchronously with WAL mode enabled.
 */
export async function initDatabase(): Promise<AppDatabase> {
  if (_db) {
    return _db;
  }

  if (_initPromise) {
    return _initPromise;
  }

  _initPromise = (async () => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') {
        throw new Error('Cannot initialize Web SQLite during server-side rendering.');
      }
      _expoDb = await SQLite.openDatabaseAsync('offline_app.db', {
        enableChangeListener: true,
      });
    } else {
      _expoDb = SQLite.openDatabaseSync('offline_app.db', {
        enableChangeListener: true,
      });
      _expoDb.execSync('PRAGMA journal_mode = WAL;');
    }

    _db = drizzle(_expoDb, { schema });
    return _db;
  })();

  try {
    return await _initPromise;
  } catch (err) {
    _initPromise = null;
    throw err;
  }
}

function getDbInstance(): AppDatabase {
  if (!_db) {
    if (Platform.OS !== 'web') {
      _expoDb = SQLite.openDatabaseSync('offline_app.db', {
        enableChangeListener: true,
      });
      _expoDb.execSync('PRAGMA journal_mode = WAL;');
      _db = drizzle(_expoDb, { schema });
      return _db;
    }
    throw new Error('Database not initialized yet. Call initDatabase() before querying.');
  }
  return _db;
}

// Lazy proxy ensures importing `db` at module scope never triggers top-level SQLite calls during SSR or before Web Worker boot
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = getDbInstance();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

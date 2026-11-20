import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

// enableChangeListener: true powers reactive UI updates via useLiveQuery()
export const expoDb = SQLite.openDatabaseSync('offline_app.db', {
  enableChangeListener: true,
});

// WAL mode is optimal for native concurrency (iOS/Android), but unsupported/problematic on Web WASM
if (Platform.OS !== 'web') {
  expoDb.execSync('PRAGMA journal_mode = WAL;');
}

export const db = drizzle(expoDb, { schema });

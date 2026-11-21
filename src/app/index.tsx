import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Link } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { items } from '@/core/db/schema';
import { syncEngine, SyncState } from '@/core/sync/syncEngine';
import { useAuth } from '@/core/auth/authContext';

export default function HomeScreen() {
  const { session, logout } = useAuth();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [syncState, setSyncState] = useState<SyncState>(syncEngine.getState());
  const [syncMsg, setSyncMsg] = useState<string | undefined>();

  // Subscribe to real-time sync state changes
  useEffect(() => {
    const unsubscribe = syncEngine.subscribe((state, message) => {
      setSyncState(state);
      setSyncMsg(message);
    });
    return unsubscribe;
  }, []);

  // Reactive query: updates immediately on local SQLite write OR remote MySQL sync
  const { data: itemList } = useLiveQuery(
    db
      .select()
      .from(items)
      .where(isNull(items.deletedAt))
      .orderBy(desc(items.updatedAt))
  );

  const handleAddItem = async () => {
    if (!title.trim()) return;

    await db.insert(items).values({
      id: Crypto.randomUUID(),
      title: title.trim(),
      notes: notes.trim() || null,
      updatedAt: Date.now(),
      deletedAt: null,
      syncStatus: 'PENDING',
    });

    setTitle('');
    setNotes('');
    syncEngine.run(); // Auto-sync if online
  };

  const handleDeleteItem = async (id: string) => {
    // Soft delete: sets deletedAt and marks PENDING so deletion syncs to backend
    await db
      .update(items)
      .set({
        deletedAt: Date.now(),
        updatedAt: Date.now(),
        syncStatus: 'PENDING',
      })
      .where(eq(items.id, id));

    syncEngine.run();
  };

  const getSyncBadge = () => {
    switch (syncState) {
      case 'SYNCING':
        return { label: 'Syncing...', bg: '#E0F2FE', color: '#0369A1' };
      case 'OFFLINE':
        return { label: 'Offline (Local Only)', bg: '#FEF3C7', color: '#B45309' };
      case 'ERROR':
        return { label: `Sync Failed (${syncMsg || 'Error'})`, bg: '#FEE2E2', color: '#B91C1C' };
      case 'SUCCESS':
      default:
        return { label: 'Online & Synced', bg: '#DCFCE7', color: '#15803D' };
    }
  };

  const badge = getSyncBadge();

  return (
    <View style={styles.container}>
      {/* Active Pharmacist Profile Bar */}
      {session && (
        <View style={styles.sessionCard}>
          <View style={styles.sessionLeft}>
            <View style={styles.avatarBadge}>
              <Text style={styles.avatarText}>
                {session.fullName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.sessionDetails}>
              <Text style={styles.sessionName} numberOfLines={1}>
                {session.fullName}
              </Text>
              <Text style={styles.sessionPharmacy} numberOfLines={1}>
                🏥 {session.pharmacyName} • <Text style={styles.designationText}>{session.designation}</Text>
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.logoutButton} onPress={logout}>
            <Text style={styles.logoutButtonText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Sync Status Banner */}
      <View style={[styles.statusBanner, { backgroundColor: badge.bg }]}>
        <View style={styles.statusLeft}>
          {syncState === 'SYNCING' && (
            <ActivityIndicator size="small" color={badge.color} style={{ marginRight: 6 }} />
          )}
          <Text style={[styles.statusText, { color: badge.color }]}>{badge.label}</Text>
        </View>
        <TouchableOpacity
          style={styles.syncButton}
          onPress={() => syncEngine.run()}
          disabled={syncState === 'SYNCING'}>
          <Text style={styles.syncButtonText}>Sync Now</Text>
        </TouchableOpacity>
      </View>

      {/* Input Form */}
      <View style={styles.formCard}>
        <TextInput
          style={styles.input}
          placeholder="Medicine or Item Name *"
          value={title}
          onChangeText={setTitle}
        />
        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Notes / Dosage / Batch (optional)"
          value={notes}
          onChangeText={setNotes}
        />
        <TouchableOpacity style={styles.addButton} onPress={handleAddItem}>
          <Text style={styles.addButtonText}>Save Item (Offline First)</Text>
        </TouchableOpacity>
      </View>

      {/* List Header */}
      <View style={styles.listHeaderRow}>
        <Text style={styles.listHeaderTitle}>
          Items ({itemList?.length ?? 0})
        </Text>
        <Link href="/explore" asChild>
          <TouchableOpacity>
            <Text style={styles.navLink}>Explore Info →</Text>
          </TouchableOpacity>
        </Link>
      </View>

      {/* Items List */}
      <FlatList
        data={itemList ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.title}>{item.title}</Text>
              <TouchableOpacity
                onPress={() => handleDeleteItem(item.id)}
                style={styles.deleteButton}>
                <Text style={styles.deleteButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            {item.notes ? <Text style={styles.notes}>{item.notes}</Text> : null}

            <View style={styles.cardFooter}>
              <Text
                style={[
                  styles.badge,
                  item.syncStatus === 'SYNCED' ? styles.badgeSynced : styles.badgePending,
                ]}>
                {item.syncStatus === 'SYNCED' ? '● Synced' : '○ Pending Sync'}
              </Text>
              <Text style={styles.timestamp}>
                {new Date(item.updatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No items added yet.</Text>
            <Text style={styles.emptySubtext}>
              Add items above; they save instantly to offline SQLite and sync when online.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  sessionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  sessionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  avatarBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  sessionDetails: {
    flex: 1,
  },
  sessionName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  sessionPharmacy: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  designationText: {
    color: '#0284c7',
    fontWeight: '600',
  },
  logoutButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#fee2e2',
  },
  logoutButtonText: {
    color: '#b91c1c',
    fontSize: 12,
    fontWeight: '600',
  },
  statusBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    marginBottom: 16,
  },
  statusLeft: { flexDirection: 'row', alignItems: 'center' },
  statusText: { fontSize: 13, fontWeight: '600' },
  syncButton: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  syncButtonText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  formCard: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 10,
    backgroundColor: '#ffffff',
  },
  notesInput: {
    paddingVertical: 8,
    fontSize: 14,
  },
  addButton: {
    backgroundColor: '#0284c7',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  addButtonText: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  listHeaderTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b' },
  navLink: { fontSize: 13, color: '#0284c7', fontWeight: '500' },
  listContent: { paddingBottom: 24 },
  card: {
    backgroundColor: '#ffffff',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 16, fontWeight: '600', color: '#0f172a', flex: 1 },
  deleteButton: { padding: 4, marginLeft: 8 },
  deleteButtonText: { fontSize: 16, color: '#94a3b8', fontWeight: 'bold' },
  notes: { fontSize: 14, color: '#475569', marginTop: 4, marginBottom: 8 },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
  },
  badge: { fontSize: 12, fontWeight: '600' },
  badgeSynced: { color: '#16a34a' },
  badgePending: { color: '#ea580c' },
  timestamp: { fontSize: 11, color: '#94a3b8' },
  emptyContainer: { alignItems: 'center', marginTop: 40, paddingHorizontal: 20 },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#64748b' },
  emptySubtext: { fontSize: 13, color: '#94a3b8', textAlign: 'center', marginTop: 6 },
});

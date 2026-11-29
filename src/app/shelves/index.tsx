import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { syncEngine } from '@/core/sync/syncEngine';
import { MedicineWithStock } from '@/features/dashboard/types';
import { getLocalMedicines } from '@/features/medicines/medicineService';
import {
  fetchShelvesForPharmacy,
  formatShelfLabel,
  ShelfRecord,
} from '@/features/shelves/shelfService';

export default function ShelfLocationListScreen() {
  const { session } = useAuth();
  const [shelves, setShelves] = useState<ShelfRecord[]>([]);
  const [medicines, setMedicines] = useState<MedicineWithStock[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const pharmacyId = session?.pharmacyId || '';
  const role = session?.role || 'staff';

  const loadData = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        const [shelfRes, localMeds] = await Promise.all([
          fetchShelvesForPharmacy(pharmacyId),
          getLocalMedicines({ role, pharmacyId }),
        ]);

        setShelves(shelfRes.shelves);
        setMedicines(localMeds);
        setIsOnline(!shelfRes.isOffline);

        if (shelfRes.isOffline) {
          setStatusNotice('Offline mode — showing locally cached shelves & medicines');
        } else if (!shelfRes.fromServer && shelfRes.errorMessage) {
          setStatusNotice(`Local cache (${shelfRes.errorMessage})`);
        } else {
          setStatusNotice(null);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pharmacyId, role]
  );

  useFocusEffect(
    useCallback(() => {
      loadData(false);
    }, [loadData])
  );

  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        loadData(true);
      }
    });

    const unsubSync = syncEngine.subscribe((syncState) => {
      if (syncState === 'SUCCESS') {
        loadData(true);
      }
    });

    return () => {
      unsubNet();
      unsubSync();
    };
  }, [loadData]);

  const medsByLowerName = useMemo(() => {
    const map = new Map<string, MedicineWithStock>();
    for (const m of medicines) {
      const key = m.brandName.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, m);
      }
    }
    return map;
  }, [medicines]);

  const filteredShelves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shelves;
    return shelves.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.rowNumber.toLowerCase().includes(q) ||
        s.columnNumber.toLowerCase().includes(q) ||
        s.shelfNumber.toLowerCase().includes(q) ||
        s.medicines.some((m) => m.brandName.toLowerCase().includes(q))
    );
  }, [shelves, searchQuery]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return medicines;
    return medicines.filter(
      (m) =>
        m.brandName.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.shelfLocation.toLowerCase().includes(q) ||
        m.categoryName.toLowerCase().includes(q)
    );
  }, [medicines, searchQuery]);

  // Helper to locate a shelf record matching a medicine's name or shelf label
  const findShelfForMedicine = (med: MedicineWithStock): ShelfRecord | undefined => {
    const cleanName = med.brandName.trim().toLowerCase();
    return shelves.find((s) =>
      s.medicines.some((m) => m.brandName.trim().toLowerCase() === cleanName)
    );
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#ebfdf6' }}>
      {/* Top Bar */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 mr-2">
          <Pressable
            hitSlop={8}
            onPress={() => router.back()}
            style={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderWidth: 1 }}
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
          >
            <Ionicons name="arrow-back" size={20} color="#0f172a" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-bold text-slate-900" numberOfLines={1}>
              Shelf Locations
            </Text>
            <View className="flex-row items-center">
              <Text className="text-xs text-slate-600 mr-2" numberOfLines={1}>
                {shelves.length} shelves • {medicines.length} medicines
              </Text>
              <View
                style={{ backgroundColor: isOnline ? '#d1fae5' : '#fef3c7' }}
                className="px-2 py-0.5 rounded-full"
              >
                <Text
                  style={{ color: isOnline ? '#065f46' : '#92400e' }}
                  className="text-[10px] font-bold"
                >
                  {isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* New Shelf Add Button */}
        <Pressable
          onPress={() => router.push('/shelves/manage' as any)}
          style={{ backgroundColor: '#00a86b' }}
          className="px-3.5 py-2.5 rounded-xl flex-row items-center"
        >
          <Ionicons name="add" size={18} color="#ffffff" />
          <Text className="text-white text-xs font-bold ml-1">New Shelf</Text>
        </Pressable>
      </View>

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            tintColor="#00a86b"
          />
        }
      >
        {/* Search Input */}
        <View
          style={{ borderColor: '#86efac', borderWidth: 1.2 }}
          className="bg-white rounded-xl px-3.5 py-2.5 flex-row items-center mb-3"
        >
          <Ionicons name="search-outline" size={18} color="#64748b" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search shelf name, row/col, or medicine..."
            placeholderTextColor="#94a3b8"
            className="flex-1 ml-2.5 text-sm text-slate-900"
          />
          {searchQuery.length > 0 && (
            <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </Pressable>
          )}
        </View>

        {statusNotice && (
          <View className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 mb-3">
            <Text className="text-[11px] font-medium text-slate-600">
              {statusNotice}
            </Text>
          </View>
        )}

        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator size="large" color="#00a86b" />
            <Text className="text-xs text-slate-500 mt-2">
              Loading shelves and medicine locations...
            </Text>
          </View>
        ) : (
          <>
            {/* Section 1: Shelves with Edit Button on Every Shelf */}
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                Shelves ({filteredShelves.length})
              </Text>
            </View>

            {filteredShelves.length === 0 ? (
              <View
                style={{ borderColor: '#86efac', borderWidth: 1 }}
                className="bg-white rounded-2xl p-5 items-center mb-5"
              >
                <Ionicons name="albums-outline" size={38} color="#00a86b" />
                <Text className="text-sm font-bold text-slate-900 mt-2">
                  {searchQuery ? 'No Matching Shelves' : 'No Shelves Created Yet'}
                </Text>
                <Text className="text-xs text-slate-500 text-center mt-1 mb-3">
                  {searchQuery
                    ? `No shelf matches "${searchQuery}".`
                    : 'Tap New Shelf to create a shelf and assign medicines.'}
                </Text>
                {!searchQuery && (
                  <Pressable
                    onPress={() => router.push('/shelves/manage' as any)}
                    style={{ backgroundColor: '#00a86b' }}
                    className="px-4 py-2.5 rounded-xl flex-row items-center"
                  >
                    <Ionicons name="add-circle-outline" size={16} color="#ffffff" />
                    <Text className="text-white text-xs font-bold ml-1.5">
                      Add New Shelf
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : (
              filteredShelves.map((shelf) => {
                const isPending = shelf.syncStatus === 'PENDING';
                const isFailed = shelf.syncStatus === 'FAILED';
                const borderColor = isFailed
                  ? '#f87171'
                  : isPending
                    ? '#fbbf24'
                    : '#4ade80';

                return (
                  <View
                    key={shelf.id}
                    style={{ borderColor, borderWidth: 1.2 }}
                    className="bg-white rounded-2xl p-4 mb-3"
                  >
                    {/* Shelf Header + Edit Button */}
                    <View className="flex-row justify-between items-start mb-2">
                      <View className="flex-1 mr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {shelf.name}
                        </Text>
                        <Text className="text-xs text-emerald-700 font-semibold mt-0.5">
                          Row {shelf.rowNumber || '-'} • Col {shelf.columnNumber || '-'} • Shelf{' '}
                          {shelf.shelfNumber || '-'}
                        </Text>
                      </View>

                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/shelves/manage',
                            params: { shelfId: shelf.id },
                          } as any)
                        }
                        style={{ backgroundColor: '#ecfdf5', borderColor: '#6ee7b7', borderWidth: 1 }}
                        className="px-3 py-1.5 rounded-xl flex-row items-center"
                      >
                        <Ionicons name="create-outline" size={14} color="#047857" />
                        <Text className="text-[11px] font-bold text-emerald-800 ml-1">
                          Edit
                        </Text>
                      </Pressable>
                    </View>

                    {/* Shelf Category, Capacity & Sync Status */}
                    <View className="flex-row flex-wrap items-center gap-1.5 mb-2.5">
                      <View className="bg-slate-100 px-2.5 py-0.5 rounded-full">
                        <Text className="text-[10px] font-semibold text-slate-700">
                          {shelf.category}
                        </Text>
                      </View>
                      <View className="bg-sky-50 px-2.5 py-0.5 rounded-full">
                        <Text className="text-[10px] font-bold text-sky-700">
                          Capacity: {shelf.medicines.length}/{shelf.capacity}
                        </Text>
                      </View>
                      {isPending && (
                        <View className="bg-amber-50 px-2.5 py-0.5 rounded-full">
                          <Text className="text-[10px] font-bold text-amber-700">
                            ● Pending Sync
                          </Text>
                        </View>
                      )}
                      {isFailed && (
                        <View className="bg-red-50 px-2.5 py-0.5 rounded-full">
                          <Text className="text-[10px] font-bold text-red-700">
                            ✕ Sync Failed
                          </Text>
                        </View>
                      )}
                    </View>

                    {isFailed && shelf.lastError ? (
                      <Text className="text-[11px] text-red-600 mb-2">
                        {shelf.lastError}
                      </Text>
                    ) : null}

                    {/* Assigned Medicines inside Shelf */}
                    <View className="pt-2.5 border-t border-slate-100">
                      <Text className="text-[11px] font-semibold text-slate-500 mb-1.5">
                        Assigned Medicines ({shelf.medicines.length})
                      </Text>
                      {shelf.medicines.length === 0 ? (
                        <Text className="text-xs text-slate-400 italic">
                          No medicines assigned to this shelf yet.
                        </Text>
                      ) : (
                        <View className="flex-row flex-wrap gap-1.5">
                          {shelf.medicines.map((med, idx) => {
                            const matchedLocal = medsByLowerName.get(
                              med.brandName.trim().toLowerCase()
                            );
                            const qty = med.quantityAvailable ?? matchedLocal?.quantityAvailable;
                            return (
                              <View
                                key={`${shelf.id}-${med.brandName}-${idx}`}
                                style={{
                                  borderColor: '#bbf7d0',
                                  borderWidth: 1,
                                }}
                                className="bg-emerald-50/70 px-2.5 py-1 rounded-xl flex-row items-center"
                              >
                                <Text className="text-[11px] font-bold text-slate-800">
                                  {med.brandName}
                                </Text>
                                {qty !== undefined && (
                                  <Text className="text-[10px] font-semibold text-emerald-700 ml-1">
                                    ({qty})
                                  </Text>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}

            {/* Section 2: All Medicines and Their Shelf Locations */}
            <View className="flex-row items-center justify-between mt-3 mb-2">
              <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                All Medicines & Shelf ({filteredMedicines.length})
              </Text>
            </View>

            {filteredMedicines.length === 0 ? (
              <View
                style={{ borderColor: '#cbd5e1', borderWidth: 1 }}
                className="bg-white rounded-2xl p-5 items-center"
              >
                <Text className="text-xs text-slate-500">
                  No medicines found in local inventory.
                </Text>
              </View>
            ) : (
              filteredMedicines.map((med) => {
                const matchedShelf = findShelfForMedicine(med);
                const shelfText = matchedShelf
                  ? formatShelfLabel(matchedShelf)
                  : med.shelfLocation && med.shelfLocation !== 'Not assigned'
                    ? med.shelfLocation
                    : 'Not assigned';
                const isAssigned = shelfText !== 'Not assigned';

                return (
                  <View
                    key={`${med.id}-${med.batchId}`}
                    style={{
                      borderColor: isAssigned ? '#86efac' : '#fde68a',
                      borderWidth: 1,
                    }}
                    className="bg-white rounded-2xl p-3.5 mb-2.5 flex-row justify-between items-center"
                  >
                    <View className="flex-1 mr-3">
                      <Text className="text-xs font-bold text-slate-900">
                        {med.brandName}{' '}
                        {med.strength ? (
                          <Text className="font-medium text-slate-500">
                            ({med.strength})
                          </Text>
                        ) : null}
                      </Text>
                      <Text className="text-[11px] text-slate-500 mt-0.5">
                        Stock: {med.quantityAvailable} • {med.categoryName}
                      </Text>
                      <View
                        style={{
                          backgroundColor: isAssigned ? '#ecfdf5' : '#fef3c7',
                        }}
                        className="self-start px-2.5 py-0.5 rounded-full mt-1.5"
                      >
                        <Text
                          style={{
                            color: isAssigned ? '#065f46' : '#92400e',
                          }}
                          className="text-[10px] font-bold"
                        >
                          📍 {shelfText}
                        </Text>
                      </View>
                    </View>

                    <Pressable
                      onPress={() => {
                        if (matchedShelf) {
                          router.push({
                            pathname: '/shelves/manage',
                            params: { shelfId: matchedShelf.id },
                          } as any);
                        } else {
                          router.push({
                            pathname: '/shelves/manage',
                            params: { assignMed: med.brandName },
                          } as any);
                        }
                      }}
                      style={{
                        backgroundColor: matchedShelf ? '#ecfdf5' : '#00a86b',
                        borderColor: matchedShelf ? '#6ee7b7' : '#00a86b',
                        borderWidth: 1,
                      }}
                      className="px-3 py-2 rounded-xl"
                    >
                      <Text
                        style={{ color: matchedShelf ? '#047857' : '#ffffff' }}
                        className="text-[11px] font-bold"
                      >
                        {matchedShelf ? 'Edit' : 'Assign'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

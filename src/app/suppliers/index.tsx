import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { syncEngine } from '@/core/sync/syncEngine';
import {
  fetchSuppliersForPharmacy,
  fetchSupplierDetails,
  deleteLocalSupplier,
  SupplierRecord,
} from '@/features/suppliers/supplierService';

export default function SupplierListScreen() {
  const { session } = useAuth();
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [selectedSupplier, setSelectedSupplier] = useState<SupplierRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const isOwner =
    (session?.role || '').toLowerCase().includes('owner') ||
    (session?.designation || '').toLowerCase().includes('owner');

  const loadSuppliers = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const res = await fetchSuppliersForPharmacy();
      setSuppliers(res.suppliers);
      setIsOnline(!res.isOffline);
      if (!res.fromServer && res.errorMessage && !res.isOffline) {
        setStatusNotice(`Offline cache (${res.errorMessage})`);
      } else if (res.isOffline) {
        setStatusNotice('Offline mode — showing locally cached suppliers');
      } else {
        setStatusNotice(null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSuppliers(false);
    }, [loadSuppliers])
  );

  // Auto-refresh list when connectivity returns or syncEngine completes
  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        loadSuppliers(true);
      }
    });

    const unsubSync = syncEngine.subscribe((syncState) => {
      if (syncState === 'SUCCESS') {
        loadSuppliers(true);
      }
    });

    return () => {
      unsubNet();
      unsubSync();
    };
  }, [loadSuppliers]);

  const handleSyncNow = async () => {
    try {
      setSyncingNow(true);
      await loadSuppliers(true);
    } finally {
      setSyncingNow(false);
    }
  };

  const handleOpenDetails = async (item: SupplierRecord) => {
    setSelectedSupplier(item);
    if (item.supplierId != null && isOnline) {
      setLoadingDetail(true);
      const fresh = await fetchSupplierDetails(item.supplierId);
      if (fresh) {
        setSelectedSupplier(fresh);
      }
      setLoadingDetail(false);
    }
  };

  const handleDeleteDraft = (item: SupplierRecord) => {
    Alert.alert(
      'Discard Supplier Draft',
      `Remove "${item.supplierName}" from local device storage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: async () => {
            await deleteLocalSupplier(item.id, item.userId);
            setSelectedSupplier(null);
            loadSuppliers(true);
          },
        },
      ]
    );
  };

  const filteredSuppliers = suppliers.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.supplierName.toLowerCase().includes(q) ||
      s.companyName.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.tradeLicense.toLowerCase().includes(q) ||
      s.businessAddress.toLowerCase().includes(q)
    );
  });

  const pendingCount = suppliers.filter((s) => s.syncStatus === 'PENDING').length;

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
              Supplier List
            </Text>
            <View className="flex-row items-center">
              <Text className="text-xs text-slate-600 mr-2" numberOfLines={1}>
                {session?.pharmacyName || 'Pharmacy'} • {suppliers.length}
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

        {isOwner && (
          <Pressable
            onPress={() => router.push('/suppliers/add' as any)}
            style={{ backgroundColor: '#00a86b' }}
            className="px-3.5 py-2.5 rounded-xl flex-row items-center"
          >
            <Ionicons name="add" size={18} color="#ffffff" />
            <Text className="text-white text-xs font-bold ml-1">Add New</Text>
          </Pressable>
        )}
      </View>

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadSuppliers(true)}
            tintColor="#00a86b"
          />
        }
      >
        {/* Search Input */}
        <View
          style={{ borderColor: '#86efac', borderWidth: 1 }}
          className="bg-white rounded-xl px-3.5 py-2.5 flex-row items-center mb-3"
        >
          <Ionicons name="search-outline" size={18} color="#64748b" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search supplier name, company, phone, license..."
            placeholderTextColor="#94a3b8"
            className="flex-1 ml-2.5 text-sm text-slate-900"
          />
          {searchQuery.length > 0 && (
            <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </Pressable>
          )}
        </View>

        {/* Pending Sync Banner */}
        {pendingCount > 0 && (
          <View className="bg-amber-50 border border-amber-300 rounded-xl p-3 mb-3 flex-row items-center justify-between">
            <View className="flex-row items-center flex-1 mr-2">
              <Ionicons name="cloud-upload-outline" size={18} color="#b45309" />
              <Text className="text-xs font-semibold text-amber-900 ml-2 flex-1">
                {pendingCount} supplier(s) queued offline for sync.
              </Text>
            </View>
            <Pressable
              onPress={handleSyncNow}
              disabled={syncingNow}
              style={{ backgroundColor: '#d97706' }}
              className="px-3 py-1.5 rounded-lg"
            >
              {syncingNow ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text className="text-white text-[11px] font-bold">Sync Now</Text>
              )}
            </Pressable>
          </View>
        )}

        {statusNotice && (
          <View className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 mb-3">
            <Text className="text-[11px] font-medium text-slate-600">
              {statusNotice}
            </Text>
          </View>
        )}

        {/* Loading / Empty / Supplier Cards */}
        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator size="large" color="#00a86b" />
            <Text className="text-xs text-slate-500 mt-2">
              Loading pharmacy suppliers...
            </Text>
          </View>
        ) : filteredSuppliers.length === 0 ? (
          <View
            style={{ borderColor: '#86efac', borderWidth: 1 }}
            className="bg-white rounded-2xl p-6 items-center mt-4"
          >
            <Ionicons name="storefront-outline" size={44} color="#00a86b" />
            <Text className="text-base font-bold text-slate-900 mt-3">
              {searchQuery ? 'No Matching Suppliers' : 'No Suppliers Found'}
            </Text>
            <Text className="text-xs text-slate-500 text-center mt-1 mb-4">
              {searchQuery
                ? `No supplier matches "${searchQuery}".`
                : 'Add distributors and medicine suppliers for your pharmacy.'}
            </Text>
            {isOwner && !searchQuery && (
              <Pressable
                onPress={() => router.push('/suppliers/add' as any)}
                style={{ backgroundColor: '#00a86b' }}
                className="px-5 py-3 rounded-xl flex-row items-center"
              >
                <Ionicons name="add-circle-outline" size={18} color="#ffffff" />
                <Text className="text-white text-xs font-bold ml-1.5">
                  Add New Supplier
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          filteredSuppliers.map((item) => {
            const isFailed = item.syncStatus === 'FAILED';
            const isPending = item.syncStatus === 'PENDING';
            const borderColor = isFailed ? '#f87171' : isPending ? '#fbbf24' : '#4ade80';

            return (
              <Pressable
                key={item.id}
                onPress={() => handleOpenDetails(item)}
                style={{
                  backgroundColor: '#ffffff',
                  borderColor,
                  borderWidth: 1.2,
                }}
                className="rounded-2xl p-4 mb-3"
              >
                {/* Header Row */}
                <View className="flex-row justify-between items-start mb-2">
                  <View className="flex-1 mr-2">
                    <Text className="text-sm font-bold text-slate-900">
                      {item.supplierName}
                    </Text>
                    <Text className="text-xs font-semibold text-emerald-700 mt-0.5">
                      🏢 {item.companyName}
                    </Text>
                  </View>

                  <View className="items-end">
                    <View
                      style={{
                        backgroundColor: item.isVerified ? '#d1fae5' : '#fef3c7',
                      }}
                      className="px-2.5 py-1 rounded-full mb-1"
                    >
                      <Text
                        style={{
                          color: item.isVerified ? '#065f46' : '#92400e',
                        }}
                        className="text-[10px] font-bold"
                      >
                        {item.isVerified ? '✓ Verified' : 'Unverified'}
                      </Text>
                    </View>

                    {isPending && (
                      <Text className="text-[10px] font-bold text-amber-700">
                        ● Pending Sync
                      </Text>
                    )}
                    {isFailed && (
                      <Text className="text-[10px] font-bold text-red-600">
                        ✕ Sync Failed
                      </Text>
                    )}
                  </View>
                </View>

                {isFailed && item.lastError && (
                  <View className="bg-red-50 border border-red-200 rounded-lg p-2 mb-2">
                    <Text className="text-[11px] font-medium text-red-700">
                      {item.lastError}
                    </Text>
                  </View>
                )}

                {/* Metadata Row */}
                <View className="pt-2 border-t border-slate-100">
                  <View className="flex-row justify-between mb-1">
                    <Text className="text-xs text-slate-600">
                      📞 {item.phone || 'N/A'}
                    </Text>
                    <Text className="text-xs font-bold text-slate-800">
                      Margin: {item.percentage}%
                    </Text>
                  </View>
                  {item.tradeLicense ? (
                    <Text className="text-[11px] text-slate-500">
                      License: {item.tradeLicense}
                    </Text>
                  ) : null}
                  {item.businessAddress ? (
                    <Text className="text-[11px] text-slate-500 mt-0.5" numberOfLines={1}>
                      📍 {item.businessAddress}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Supplier Details Modal (uses GET /api/suppliers/{supplierId}) */}
      <Modal
        visible={Boolean(selectedSupplier)}
        animationType="slide"
        transparent
      >
        <View
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          className="flex-1 justify-end"
        >
          <View className="bg-white rounded-t-3xl p-5 max-h-[82%]">
            <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-3">
              <Text className="text-base font-bold text-slate-900">
                Supplier Profile
              </Text>
              <Pressable hitSlop={8} onPress={() => setSelectedSupplier(null)}>
                <Ionicons name="close-circle" size={26} color="#64748b" />
              </Pressable>
            </View>

            {loadingDetail && (
              <View className="py-2 flex-row items-center">
                <ActivityIndicator size="small" color="#00a86b" />
                <Text className="text-xs text-slate-500 ml-2">
                  Refreshing details from server...
                </Text>
              </View>
            )}

            {selectedSupplier && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {[
                  { label: 'Supplier Name', value: selectedSupplier.supplierName },
                  { label: 'Company Name', value: selectedSupplier.companyName },
                  {
                    label: 'Supplier ID',
                    value:
                      selectedSupplier.supplierId != null
                        ? `#${selectedSupplier.supplierId}`
                        : 'Pending Server ID',
                  },
                  { label: 'Trade / Drug License', value: selectedSupplier.tradeLicense || 'N/A' },
                  { label: 'Business Address', value: selectedSupplier.businessAddress || 'N/A' },
                  { label: 'Phone', value: selectedSupplier.phone || 'N/A' },
                  { label: 'Email', value: selectedSupplier.email || 'N/A' },
                  { label: 'Percentage', value: `${selectedSupplier.percentage}%` },
                  { label: 'Verified', value: selectedSupplier.isVerified ? 'Yes' : 'No' },
                  { label: 'Account Status', value: selectedSupplier.accountStatus },
                  { label: 'Sync Status', value: selectedSupplier.syncStatus },
                ].map((row) => (
                  <View
                    key={row.label}
                    className="py-2.5 border-b border-slate-100 flex-row justify-between items-center"
                  >
                    <Text className="text-xs text-slate-500">{row.label}</Text>
                    <Text className="text-xs font-bold text-slate-900 max-w-[60%] text-right">
                      {row.value}
                    </Text>
                  </View>
                ))}

                {selectedSupplier.syncStatus !== 'SYNCED' && (
                  <Pressable
                    onPress={() => handleDeleteDraft(selectedSupplier)}
                    className="mt-4 bg-red-50 border border-red-200 py-3 rounded-xl items-center"
                  >
                    <Text className="text-xs font-bold text-red-700">
                      Discard Local Draft
                    </Text>
                  </Pressable>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

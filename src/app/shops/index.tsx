import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import {
  fetchNearbyAndOtherPharmacies,
  fetchPharmacyDetails,
  PharmacyShopRecord,
  searchPharmaciesByName,
} from '@/features/pharmacies/pharmacyService';

export default function SearchMedicineShopScreen() {
  const { session } = useAuth();
  const pharmacyId = session?.pharmacyId || '';

  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('');

  const [currentPharmacy, setCurrentPharmacy] = useState<PharmacyShopRecord | null>(null);
  const [nearbyPharmacies, setNearbyPharmacies] = useState<PharmacyShopRecord[]>([]);
  const [otherPharmacies, setOtherPharmacies] = useState<PharmacyShopRecord[]>([]);
  const [searchResults, setSearchResults] = useState<PharmacyShopRecord[] | null>(null);

  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [selectedShop, setSelectedShop] = useState<PharmacyShopRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadShops = useCallback(
    async (isRefresh = false, locOverride?: string) => {
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        const res = await fetchNearbyAndOtherPharmacies(
          pharmacyId,
          locOverride ?? locationFilter
        );
        setCurrentPharmacy(res.currentPharmacy);
        setNearbyPharmacies(res.nearbyPharmacies);
        setOtherPharmacies(res.otherPharmacies);
        setIsOnline(!res.isOffline);

        if (res.isOffline) {
          setStatusNotice('Offline mode — showing locally cached pharmacy locations');
        } else if (!res.fromServer && res.errorMessage) {
          setStatusNotice(res.errorMessage);
        } else {
          setStatusNotice(null);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pharmacyId, locationFilter]
  );

  useFocusEffect(
    useCallback(() => {
      loadShops(false);
    }, [loadShops])
  );

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        loadShops(true);
      }
    });
    return () => unsub();
  }, [loadShops]);

  // Debounced search by pharmacy shop name (`GET /api/pharmacies/search`)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      setSearchResults(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchPharmaciesByName(clean, pharmacyId);
        if (!cancelled) {
          setSearchResults(res.results);
          setIsOnline(!res.isOffline);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, pharmacyId]);

  const handleOpenDetails = async (shop: PharmacyShopRecord) => {
    setSelectedShop(shop);
    setLoadingDetail(true);
    try {
      const fresh = await fetchPharmacyDetails(shop, pharmacyId);
      setSelectedShop(fresh);
    } finally {
      setLoadingDetail(false);
    }
  };

  const renderShopCard = (shop: PharmacyShopRecord, isNearby: boolean) => (
    <Pressable
      key={shop.id}
      onPress={() => handleOpenDetails(shop)}
      style={{
        borderColor: shop.isCurrentPharmacy
          ? '#059669'
          : isNearby
            ? '#4ade80'
            : '#cbd5e1',
        borderWidth: 1.2,
      }}
      className="bg-white rounded-2xl p-4 mb-2.5"
    >
      <View className="flex-row justify-between items-start">
        <View className="flex-1 mr-2">
          <View className="flex-row items-center flex-wrap gap-1.5">
            <Text className="text-sm font-bold text-slate-900">
              {shop.pharmacyName}
            </Text>
            {shop.isCurrentPharmacy && (
              <View className="bg-emerald-100 px-2 py-0.5 rounded-full">
                <Text className="text-[10px] font-bold text-emerald-800">
                  Current Store
                </Text>
              </View>
            )}
          </View>

          <Text className="text-xs text-slate-600 mt-1">
            📍 {shop.address || 'Address not provided'}
          </Text>
          {shop.phone ? (
            <Text className="text-[11px] text-slate-500 mt-0.5">
              📞 {shop.phone}
            </Text>
          ) : null}
        </View>

        <View className="items-end">
          {shop.distanceKm != null ? (
            <View className="bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full mb-1.5">
              <Text className="text-[10px] font-bold text-emerald-800">
                {shop.distanceKm} km
              </Text>
            </View>
          ) : shop.matchReason ? (
            <View className="bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-full mb-1.5">
              <Text className="text-[10px] font-bold text-sky-700">
                {shop.matchReason}
              </Text>
            </View>
          ) : null}

          <Ionicons name="information-circle-outline" size={20} color="#059669" />
        </View>
      </View>
    </Pressable>
  );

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
              Search Medicine Shop
            </Text>
            <View className="flex-row items-center">
              <Text className="text-xs text-slate-600 mr-2" numberOfLines={1}>
                Nearby & Other Pharmacies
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

        <Pressable
          hitSlop={8}
          onPress={() => loadShops(true)}
          style={{ backgroundColor: '#ffffff', borderColor: '#86efac', borderWidth: 1 }}
          className="w-10 h-10 rounded-full items-center justify-center"
        >
          <Ionicons name="refresh" size={18} color="#059669" />
        </Pressable>
      </View>

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadShops(true)}
            tintColor="#00a86b"
          />
        }
      >
        {/* Search by Pharmacy Name Bar */}
        <View
          style={{ borderColor: '#86efac', borderWidth: 1.2 }}
          className="bg-white rounded-2xl px-3.5 py-2.5 flex-row items-center mb-3"
        >
          <Ionicons name="search-outline" size={18} color="#059669" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search pharmacy by shop name..."
            placeholderTextColor="#94a3b8"
            autoCapitalize="none"
            className="flex-1 ml-2.5 text-sm text-slate-900"
          />
          {searching ? (
            <ActivityIndicator size="small" color="#00a86b" />
          ) : searchQuery.length > 0 ? (
            <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </Pressable>
          ) : null}
        </View>

        {/* Current Pharmacy Location Card */}
        <View
          style={{ backgroundColor: '#14532d' }}
          className="rounded-2xl p-4 mb-3.5"
        >
          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-[11px] font-bold text-emerald-200 uppercase tracking-wider">
              Current Pharmacy Location
            </Text>
            <Ionicons name="navigate-circle-outline" size={18} color="#86efac" />
          </View>
          <Text className="text-base font-bold text-white">
            {currentPharmacy?.pharmacyName || session?.pharmacyName || 'Active Pharmacy'}
          </Text>
          <Text className="text-xs text-emerald-100 mt-0.5">
            📍 {currentPharmacy?.address || 'Location not set — enter area below to match nearby'}
          </Text>
          {currentPharmacy?.latitude != null && currentPharmacy?.longitude != null && (
            <Text className="text-[10px] text-emerald-200/90 mt-1">
              GPS: {currentPharmacy.latitude.toFixed(4)}, {currentPharmacy.longitude.toFixed(4)}
            </Text>
          )}

          {/* Optional Location Filter override */}
          <View className="mt-2.5 flex-row items-center bg-emerald-950/60 border border-emerald-700 rounded-xl px-3 py-1.5">
            <TextInput
              value={locationFilter}
              onChangeText={setLocationFilter}
              onSubmitEditing={() => loadShops(true, locationFilter)}
              placeholder="Filter nearby by area/address..."
              placeholderTextColor="#a7f3d0"
              className="flex-1 text-xs text-white"
            />
            <Pressable
              onPress={() => loadShops(true, locationFilter)}
              className="bg-emerald-600 px-2.5 py-1 rounded-lg ml-2"
            >
              <Text className="text-[10px] font-bold text-white">Find</Text>
            </Pressable>
          </View>
        </View>

        {statusNotice && (
          <View className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 mb-3">
            <Text className="text-[11px] font-medium text-slate-600">
              {statusNotice}
            </Text>
          </View>
        )}

        {loading ? (
          <View className="py-14 items-center">
            <ActivityIndicator size="large" color="#00a86b" />
            <Text className="text-xs text-slate-500 mt-2">
              Loading nearby & other pharmacies...
            </Text>
          </View>
        ) : searchResults !== null ? (
          /* ================= SEARCH RESULTS BY SHOP NAME ================= */
          <View>
            <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
              Search Results ({searchResults.length})
            </Text>
            {searchResults.length === 0 ? (
              <View
                style={{ borderColor: '#86efac', borderWidth: 1 }}
                className="bg-white rounded-2xl p-6 items-center"
              >
                <Ionicons name="storefront-outline" size={38} color="#00a86b" />
                <Text className="text-sm font-bold text-slate-900 mt-2">
                  No Pharmacies Found
                </Text>
                <Text className="text-xs text-slate-500 text-center mt-1">
                  No medicine shop matches "{searchQuery.trim()}".
                </Text>
              </View>
            ) : (
              searchResults.map((shop) => renderShopCard(shop, shop.distanceKm != null && shop.distanceKm <= 15))
            )}
          </View>
        ) : (
          /* ================= NEARBY + OTHER PHARMACIES ================= */
          <>
            <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
              Nearby Pharmacies ({nearbyPharmacies.length})
            </Text>

            {nearbyPharmacies.length === 0 ? (
              <View
                style={{ borderColor: '#cbd5e1', borderWidth: 1 }}
                className="bg-white rounded-2xl p-5 items-center mb-4"
              >
                <Text className="text-xs text-slate-500 text-center">
                  No nearby pharmacies matched your current pharmacy location yet.
                </Text>
              </View>
            ) : (
              nearbyPharmacies.map((shop) => renderShopCard(shop, true))
            )}

            <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mt-3 mb-2">
              Other Pharmacies ({otherPharmacies.length})
            </Text>

            {otherPharmacies.length === 0 ? (
              <View
                style={{ borderColor: '#cbd5e1', borderWidth: 1 }}
                className="bg-white rounded-2xl p-5 items-center"
              >
                <Text className="text-xs text-slate-500 text-center">
                  No other pharmacies available.
                </Text>
              </View>
            ) : (
              otherPharmacies.map((shop) => renderShopCard(shop, false))
            )}
          </>
        )}
      </ScrollView>

      {/* Pharmacy Shop Details Modal (`GET /api/pharmacies/{pharmacyId}`) */}
      <Modal visible={Boolean(selectedShop)} transparent animationType="slide">
        <View
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          className="flex-1 justify-end"
        >
          <View className="bg-white rounded-t-3xl p-5 max-h-[80%]">
            <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-3">
              <Text className="text-base font-bold text-slate-900">
                Pharmacy Details
              </Text>
              <Pressable hitSlop={8} onPress={() => setSelectedShop(null)}>
                <Ionicons name="close-circle" size={26} color="#64748b" />
              </Pressable>
            </View>

            {loadingDetail && (
              <View className="py-2 flex-row items-center">
                <ActivityIndicator size="small" color="#00a86b" />
                <Text className="text-xs text-slate-500 ml-2">
                  Refreshing shop details...
                </Text>
              </View>
            )}

            {selectedShop && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {[
                  { label: 'Pharmacy Name', value: selectedShop.pharmacyName },
                  { label: 'Address', value: selectedShop.address || 'N/A' },
                  { label: 'Phone', value: selectedShop.phone || 'N/A' },
                  { label: 'Email', value: selectedShop.email || 'N/A' },
                  { label: 'License Number', value: selectedShop.licenseNumber || 'N/A' },
                  {
                    label: 'Distance',
                    value:
                      selectedShop.distanceKm != null
                        ? `${selectedShop.distanceKm} km`
                        : selectedShop.matchReason || 'N/A',
                  },
                  {
                    label: 'Coordinates',
                    value:
                      selectedShop.latitude != null && selectedShop.longitude != null
                        ? `${selectedShop.latitude}, ${selectedShop.longitude}`
                        : 'N/A',
                  },
                  { label: 'Status', value: selectedShop.status },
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
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

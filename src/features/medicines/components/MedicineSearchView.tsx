import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ScrollView,
  RefreshControl,
  Modal,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  DashboardThemeVariant,
  MedicineWithStock,
} from '@/features/dashboard/types';
import { MedicineTrie } from '../medicineTrie';

interface MedicineSearchViewProps {
  medicineList: MedicineWithStock[];
  themeVariant: DashboardThemeVariant;
  darkAccent?: boolean;
  showPharmacyName?: boolean;
  sourceLabel?: string;
  onQuickBill?: (med: MedicineWithStock) => void;
  onRefresh?: () => Promise<void> | void;
}

export function MedicineSearchView({
  medicineList,
  themeVariant,
  darkAccent = false,
  showPharmacyName,
  sourceLabel,
  onQuickBill,
  onRefresh,
}: MedicineSearchViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedMed, setSelectedMed] = useState<MedicineWithStock | null>(null);

  useEffect(() => {
    let active = true;
    NetInfo.fetch().then((state) => {
      if (active) {
        setIsOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
      }
    });
    const unsubscribe = NetInfo.addEventListener((state) => {
      setIsOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const isCream = themeVariant === 'cream';
  const shouldShowPharmacy = showPharmacyName ?? isCream;
  const primaryColor = isCream ? '#f29339' : '#16a34a';
  const cardBorder = isCream ? '#e6d3be' : '#4ade80';
  const textPrimary = darkAccent ? '#f8fafc' : '#0f172a';
  const textSecondary = darkAccent ? '#cbd5e1' : '#64748b';

  // Build Trie whenever the local/synced medicine catalog updates
  const medicineTrie = useMemo(() => new MedicineTrie(medicineList), [medicineList]);

  // Unique categories for quick filtering
  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(medicineList.map((m) => m.categoryName).filter(Boolean))
    ).sort();
    return ['All', ...unique];
  }, [medicineList]);

  // Instant O(L) Trie prefix search
  const trieResults = useMemo(() => {
    const baseResults = medicineTrie.search(searchQuery);
    if (selectedCategory === 'All') {
      return baseResults;
    }
    return baseResults.filter((m) => m.categoryName === selectedCategory);
  }, [medicineTrie, searchQuery, selectedCategory]);

  // Prefix autocomplete suggestions from the Trie
  const suggestions = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return medicineTrie.getAutocompleteLabels(searchQuery, 5);
  }, [medicineTrie, searchQuery]);

  const handleRefresh = async () => {
    if (!onRefresh) return;
    try {
      setRefreshing(true);
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const getBoxStyle = (qty: number) => {
    if (qty <= 0) {
      return {
        bg: '#fca5a5', // Red box when quantity is 0
        border: '#ef4444',
        iconColor: '#dc2626',
        qtyColor: '#7f1d1d',
      };
    }
    if (qty <= 5) {
      return {
        bg: '#fef08a', // Yellow box when quantity <= 5
        border: '#eab308',
        iconColor: '#ca8a04',
        qtyColor: '#713f12',
      };
    }
    return {
      bg: isCream ? '#fffaf3' : '#dcfce7',
      border: isCream ? '#e6d3be' : '#4ade80',
      iconColor: isCream ? '#b45309' : '#16a34a',
      qtyColor: '#0f172a',
    };
  };

  const renderMedicineRow = ({ item: med }: { item: MedicineWithStock }) => {
    const box = getBoxStyle(med.quantityAvailable);
    const locationOrPharmacy = shouldShowPharmacy
      ? med.pharmacyName || med.shelfLocation || 'Not assigned'
      : med.shelfLocation || 'Not assigned';

    return (
      <Pressable
        onPress={() => setSelectedMed(med)}
        style={{
          backgroundColor: box.bg,
          borderColor: box.border,
          borderWidth: 1.2,
        }}
        className="rounded-2xl px-3.5 py-3 mb-2.5 flex-row items-center"
      >
        <View className="flex-[1.6] pr-2">
          <Text className="text-xs font-bold text-slate-900" numberOfLines={1}>
            {med.brandName}
          </Text>
          {med.strength ? (
            <Text className="text-[10px] text-slate-700 mt-0.5" numberOfLines={1}>
              {med.strength} • ৳{med.sellingPrice.toFixed(2)}
            </Text>
          ) : (
            <Text className="text-[10px] text-slate-700 mt-0.5" numberOfLines={1}>
              ৳{med.sellingPrice.toFixed(2)}
            </Text>
          )}
        </View>

        <View className="w-16 items-center justify-center">
          <Text style={{ color: box.qtyColor }} className="text-xs font-extrabold">
            {med.quantityAvailable}
          </Text>
        </View>

        <View className="flex-[1.4] px-1 items-center">
          <Text className="text-[11px] font-medium text-slate-800 text-center" numberOfLines={2}>
            {locationOrPharmacy}
          </Text>
        </View>

        <Pressable
          hitSlop={10}
          onPress={() => setSelectedMed(med)}
          className="w-12 items-center justify-center"
        >
          <Ionicons
            name="information-circle-outline"
            size={24}
            color={box.iconColor}
          />
        </Pressable>
      </Pressable>
    );
  };

  return (
    <>
      <FlatList
        data={trieResults}
        keyExtractor={(item) => `${item.id}-${item.batchId}-${item.pharmacyId ?? ''}`}
        renderItem={renderMedicineRow}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={primaryColor}
            />
          ) : undefined
        }
        ListHeaderComponent={
          <View>
            {/* Status Row */}
            <View className="flex-row items-center justify-between mb-2">
              <Text style={{ color: textSecondary }} className="text-[11px] flex-1 mr-2">
                {sourceLabel ||
                  (isOnline
                    ? 'Online • Instant Trie local index'
                    : 'Offline • Searching local SQLite cache')}
              </Text>
              <View
                style={{
                  backgroundColor: isOnline ? '#d1fae5' : '#fef3c7',
                }}
                className="px-2.5 py-1 rounded-full flex-row items-center"
              >
                <Ionicons
                  name={isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
                  size={12}
                  color={isOnline ? '#065f46' : '#92400e'}
                />
                <Text
                  style={{ color: isOnline ? '#065f46' : '#92400e' }}
                  className="text-[10px] font-bold ml-1"
                >
                  {isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>

            {/* Pill Search Bar matching wireframe */}
            <View
              style={{
                backgroundColor: isCream ? '#fffaf3' : '#a7f3d0',
                borderColor: cardBorder,
                borderWidth: 1,
              }}
              className="rounded-full px-4 py-2 flex-row items-center mb-2.5"
            >
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={
                  shouldShowPharmacy
                    ? 'Search medicine, pharmacy, or barcode...'
                    : 'Search medicine name, generic, or barcode...'
                }
                placeholderTextColor={isCream ? '#9a6b3b' : '#065f46'}
                autoCapitalize="none"
                autoCorrect={false}
                className="flex-1 text-sm text-slate-900 py-1"
              />
              {searchQuery.length > 0 ? (
                <Pressable hitSlop={8} onPress={() => setSearchQuery('')} className="mr-2">
                  <Ionicons name="close-circle" size={18} color="#475569" />
                </Pressable>
              ) : null}
              <Ionicons name="search" size={19} color="#0f172a" />
            </View>

            {/* Trie Autocomplete Suggestions while typing */}
            {suggestions.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                className="mb-2"
              >
                {suggestions.map((label) => (
                  <Pressable
                    key={label}
                    onPress={() => setSearchQuery(label)}
                    style={{
                      borderColor: cardBorder,
                      borderWidth: 1,
                    }}
                    className="bg-white px-3 py-1 rounded-full mr-2 flex-row items-center"
                  >
                    <Ionicons name="flash-outline" size={12} color={primaryColor} />
                    <Text className="text-[11px] font-semibold text-slate-700 ml-1">
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            {/* Category Filter Chips */}
            {categories.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                className="mb-2.5"
              >
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setSelectedCategory(cat)}
                      style={{
                        backgroundColor: active ? primaryColor : '#ffffff',
                        borderColor: active ? primaryColor : cardBorder,
                        borderWidth: 1,
                      }}
                      className="px-3 py-1 rounded-full mr-2"
                    >
                      <Text
                        style={{ color: active ? '#ffffff' : '#334155' }}
                        className="text-[11px] font-semibold"
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {/* Result Summary & Color Legend */}
            <View className="flex-row items-center justify-between mb-2">
              <Text style={{ color: textPrimary }} className="text-xs font-semibold">
                {searchQuery.trim()
                  ? `${trieResults.length} Trie ${trieResults.length === 1 ? 'match' : 'matches'}`
                  : `All Medicines (${trieResults.length} of ${medicineTrie.size})`}
              </Text>
              <View className="flex-row items-center gap-2">
                <View className="flex-row items-center">
                  <View className="w-2.5 h-2.5 rounded-full bg-yellow-400 mr-1" />
                  <Text style={{ color: textSecondary }} className="text-[10px]">
                    ≤5
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <View className="w-2.5 h-2.5 rounded-full bg-red-400 mr-1" />
                  <Text style={{ color: textSecondary }} className="text-[10px]">
                    0
                  </Text>
                </View>
              </View>
            </View>

            {/* Green Table Header Bar matching wireframe */}
            <View
              style={{ backgroundColor: primaryColor }}
              className="rounded-xl px-3.5 py-2.5 mb-2.5 flex-row items-center"
            >
              <Text className="flex-[1.6] text-[11px] font-bold text-slate-950">
                Medicine name
              </Text>
              <Text className="w-16 text-[11px] font-bold text-slate-950 text-center">
                Available quantity
              </Text>
              <Text className="flex-[1.4] text-[11px] font-bold text-slate-950 text-center">
                {shouldShowPharmacy ? 'Pharmacy' : 'Shelf location'}
              </Text>
              <Text className="w-12 text-[11px] font-bold text-slate-950 text-center">
                Update info
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View
            style={{ borderColor: cardBorder, borderWidth: 1 }}
            className="bg-white rounded-2xl p-6 items-center mt-2"
          >
            <Ionicons name="medkit-outline" size={38} color={primaryColor} />
            <Text className="text-sm font-bold text-slate-900 mt-2.5">
              No Matching Medicines
            </Text>
            <Text className="text-xs text-slate-500 text-center mt-1">
              {searchQuery.trim()
                ? `No medicine prefix matches "${searchQuery.trim()}". Try brand name, generic, or barcode.`
                : 'No medicines stored in local inventory yet.'}
            </Text>
          </View>
        }
      />

      {/* Medicine Details & Update Info Modal */}
      <Modal visible={Boolean(selectedMed)} transparent animationType="slide">
        <View
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          className="flex-1 justify-end"
        >
          <View className="bg-white rounded-t-3xl p-5 max-h-[80%]">
            <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-3">
              <Text className="text-base font-bold text-slate-900">
                Medicine Details
              </Text>
              <Pressable hitSlop={8} onPress={() => setSelectedMed(null)}>
                <Ionicons name="close-circle" size={26} color="#64748b" />
              </Pressable>
            </View>

            {selectedMed && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {[
                  { label: 'Brand Name', value: selectedMed.brandName },
                  { label: 'Generic Name', value: selectedMed.genericName },
                  { label: 'Strength', value: selectedMed.strength || 'N/A' },
                  { label: 'Dosage Form', value: selectedMed.dosageForm },
                  { label: 'Category', value: selectedMed.categoryName },
                  ...(shouldShowPharmacy && selectedMed.pharmacyName
                    ? [{ label: 'Pharmacy', value: selectedMed.pharmacyName }]
                    : []),
                  {
                    label: 'Available Quantity',
                    value: String(selectedMed.quantityAvailable),
                  },
                  { label: 'Shelf Location', value: selectedMed.shelfLocation || 'Not assigned' },
                  {
                    label: 'Selling Price',
                    value: `৳${selectedMed.sellingPrice.toFixed(2)}`,
                  },
                  { label: 'Batch Number', value: selectedMed.batchNumber || 'N/A' },
                  { label: 'Expiry Date', value: selectedMed.expiryDate || 'N/A' },
                  { label: 'Barcode', value: selectedMed.barcode || 'N/A' },
                ].map((row) => (
                  <View
                    key={row.label}
                    className="py-2 border-b border-slate-100 flex-row justify-between items-center"
                  >
                    <Text className="text-xs text-slate-500">{row.label}</Text>
                    <Text className="text-xs font-bold text-slate-900 max-w-[60%] text-right">
                      {row.value}
                    </Text>
                  </View>
                ))}

                <View className="flex-row mt-4 gap-2">
                  {!shouldShowPharmacy && (
                    <Pressable
                      onPress={() => {
                        const target = selectedMed;
                        setSelectedMed(null);
                        router.push({
                          pathname: '/inventory/update',
                          params: {
                            medId: target.id,
                            batchId: target.batchId,
                          },
                        } as any);
                      }}
                      style={{ backgroundColor: '#0f172a' }}
                      className="flex-1 py-3 rounded-xl items-center"
                    >
                      <Text className="text-white text-xs font-bold">
                        Update Stock / Info
                      </Text>
                    </Pressable>
                  )}

                  {onQuickBill && (
                    <Pressable
                      onPress={() => {
                        const target = selectedMed;
                        setSelectedMed(null);
                        onQuickBill(target);
                      }}
                      style={{ backgroundColor: primaryColor }}
                      className="flex-1 py-3 rounded-xl items-center"
                    >
                      <Text className="text-white text-xs font-bold">
                        {isCream ? 'Order Medicine' : 'Generate Bill'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

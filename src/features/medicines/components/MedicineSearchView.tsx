import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ScrollView,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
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
  const primaryColor = isCream ? '#f29339' : '#00a86b';
  const cardBorder = isCream ? '#e6d3be' : '#86efac';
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

  const renderMedicineCard = ({ item: med }: { item: MedicineWithStock }) => {
    const isOut = med.quantityAvailable <= 0;
    const isLow = med.quantityAvailable > 0 && med.quantityAvailable < 15;
    const stockBg = isOut ? '#fee2e2' : isLow ? '#fef3c7' : '#d1fae5';
    const stockColor = isOut ? '#b91c1c' : isLow ? '#92400e' : '#065f46';
    const stockLabel = isOut
      ? 'Out of Stock'
      : isLow
        ? `Low: ${med.quantityAvailable}`
        : `Stock: ${med.quantityAvailable}`;

    return (
      <View
        style={{
          borderColor: cardBorder,
          borderWidth: 1.2,
        }}
        className="bg-white rounded-2xl p-4 mb-3"
      >
        <View className="flex-row justify-between items-start">
          <View className="flex-1 mr-3">
            <Text className="text-sm font-bold text-slate-900">
              {med.brandName}{' '}
              <Text className="text-xs font-semibold text-slate-500">
                ({med.strength})
              </Text>
            </Text>
            <Text className="text-xs text-slate-600 mt-0.5">
              {med.genericName} • {med.dosageForm}
            </Text>
          </View>

          <Text
            style={{ color: primaryColor }}
            className="text-sm font-extrabold"
          >
            ৳{med.sellingPrice.toFixed(2)}
          </Text>
        </View>

        <View className="flex-row flex-wrap items-center mt-2 gap-1.5">
          {shouldShowPharmacy && med.pharmacyName ? (
            <View className="bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full flex-row items-center">
              <Ionicons name="storefront-outline" size={10} color="#b45309" />
              <Text className="text-[10px] font-bold text-amber-800 ml-1">
                {med.pharmacyName}
              </Text>
            </View>
          ) : null}

          <View
            style={{ backgroundColor: stockBg }}
            className="px-2.5 py-0.5 rounded-full"
          >
            <Text style={{ color: stockColor }} className="text-[10px] font-bold">
              {stockLabel}
            </Text>
          </View>

          <View className="bg-slate-100 px-2.5 py-0.5 rounded-full">
            <Text className="text-[10px] font-semibold text-slate-700">
              {med.categoryName}
            </Text>
          </View>

          <View className="bg-slate-100 px-2.5 py-0.5 rounded-full">
            <Text className="text-[10px] font-medium text-slate-600">
              {med.unitType}
            </Text>
          </View>
        </View>

        <View className="mt-2.5 pt-2.5 border-t border-slate-100 flex-row justify-between items-center">
          <View className="flex-1 mr-2">
            <Text className="text-[11px] text-slate-500" numberOfLines={1}>
              📍 {med.shelfLocation}
            </Text>
            <Text className="text-[10px] text-slate-400 mt-0.5" numberOfLines={1}>
              {[
                med.batchNumber ? `Batch ${med.batchNumber}` : null,
                med.expiryDate ? `Exp ${med.expiryDate}` : null,
                med.barcode || null,
              ]
                .filter(Boolean)
                .join(' • ') || 'No batch metadata'}
            </Text>
          </View>

          {onQuickBill && (
            <Pressable
              onPress={() => onQuickBill(med)}
              style={{ backgroundColor: primaryColor }}
              className="px-3.5 py-2 rounded-xl"
            >
              <Text className="text-white text-xs font-bold">
                {isCream ? 'Order' : 'Bill'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <FlatList
      data={trieResults}
      keyExtractor={(item) => `${item.id}-${item.batchId}-${item.pharmacyId ?? ''}`}
      renderItem={renderMedicineCard}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 }}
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
          {/* Header Row with Online/Offline Badge */}
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 mr-2">
              <Text style={{ color: textPrimary }} className="text-lg font-bold">
                Search Medicine
              </Text>
              <Text style={{ color: textSecondary }} className="text-[11px] mt-0.5">
                {sourceLabel ||
                  (isOnline
                    ? 'Online • Instant Trie local index'
                    : 'Offline • Searching local SQLite cache')}
              </Text>
            </View>

            <View className="flex-row items-center">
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
          </View>

          {/* Trie Search Input */}
          <View
            style={{ borderColor: cardBorder, borderWidth: 1.2 }}
            className="bg-white rounded-2xl px-3.5 py-2.5 flex-row items-center mb-2.5"
          >
            <Ionicons name="search-outline" size={18} color={primaryColor} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                shouldShowPharmacy
                  ? 'Type medicine, generic, pharmacy, or barcode...'
                  : 'Type brand, generic, strength, or barcode...'
              }
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              autoCorrect={false}
              className="flex-1 ml-2.5 text-sm text-slate-900"
            />
            {searchQuery.length > 0 && (
              <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </Pressable>
            )}
          </View>

          {/* Trie Autocomplete Suggestions while typing */}
          {suggestions.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              className="mb-2.5"
            >
              {suggestions.map((label) => (
                <Pressable
                  key={label}
                  onPress={() => setSearchQuery(label)}
                  style={{
                    borderColor: cardBorder,
                    borderWidth: 1,
                  }}
                  className="bg-white px-3 py-1.5 rounded-full mr-2 flex-row items-center"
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
              className="mb-3"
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
                    className="px-3 py-1.5 rounded-full mr-2"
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

          {/* Result Count Summary */}
          <View className="flex-row items-center justify-between mb-2.5">
            <Text style={{ color: textSecondary }} className="text-xs font-semibold">
              {searchQuery.trim()
                ? `${trieResults.length} Trie ${trieResults.length === 1 ? 'match' : 'matches'} for "${searchQuery.trim()}"`
                : `All Medicines (${trieResults.length} of ${medicineTrie.size})`}
            </Text>
            {selectedCategory !== 'All' && (
              <Pressable onPress={() => setSelectedCategory('All')}>
                <Text style={{ color: primaryColor }} className="text-xs font-bold">
                  Reset Filter
                </Text>
              </Pressable>
            )}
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
  );
}

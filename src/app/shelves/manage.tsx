import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { db } from '@/core/db/client';
import { medsCategory } from '@/core/db/schema';
import { useAuth } from '@/core/auth/authContext';
import { MedicineWithStock } from '@/features/dashboard/types';
import { MedicineTrie } from '@/features/medicines/medicineTrie';
import { getSqliteMedicineCacheForInput } from '@/features/medicines/medicineService';
import {
  getLocalShelfById,
  saveShelfOfflineFirst,
} from '@/features/shelves/shelfService';

export default function ManageShelfScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ shelfId?: string; assignMed?: string }>();
  const isEditing = Boolean(params.shelfId);

  const [darkAccent, setDarkAccent] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const [catalogMeds, setCatalogMeds] = useState<MedicineWithStock[]>([]);
  const [localCategories, setLocalCategories] = useState<string[]>([]);

  const [shelfServerId, setShelfServerId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [rowNumber, setRowNumber] = useState('');
  const [columnNumber, setColumnNumber] = useState('');
  const [shelfNumber, setShelfNumber] = useState('');
  const [category, setCategory] = useState('');
  const [capacity, setCapacity] = useState('50');
  const [medicineInputs, setMedicineInputs] = useState<string[]>(['']);
  const [replaceMedicines, setReplaceMedicines] = useState<boolean>(isEditing);

  // Track which medicine row index has an open autocomplete dropdown
  const [activeMedIdx, setActiveMedIdx] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    NetInfo.fetch().then((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    const unsub = NetInfo.addEventListener((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let active = true;
    const pharmacyId = session?.pharmacyId || '';

    getSqliteMedicineCacheForInput(pharmacyId).then((list) => {
      if (active) setCatalogMeds(list);
    });

    db.select()
      .from(medsCategory)
      .then((cats) => {
        if (!active) return;
        const names = cats
          .filter((c) => !c.deletedAt)
          .map((c) => c.categoryName);
        setLocalCategories(Array.from(new Set(names)));
      })
      .catch(() => {});

    if (params.shelfId) {
      getLocalShelfById(params.shelfId).then((existing) => {
        if (!active || !existing) return;
        setShelfServerId(existing.shelfId);
        setName(existing.name);
        setRowNumber(existing.rowNumber);
        setColumnNumber(existing.columnNumber);
        setShelfNumber(existing.shelfNumber);
        setCategory(existing.category);
        setCapacity(String(existing.capacity || 50));
        setMedicineInputs(
          existing.medicines.length > 0
            ? existing.medicines.map((m) => m.brandName)
            : ['']
        );
        setReplaceMedicines(true);
      });
    } else if (params.assignMed) {
      setMedicineInputs([params.assignMed]);
    }

    return () => {
      active = false;
    };
  }, [session?.pharmacyId, params.shelfId, params.assignMed]);

  const medicineTrie = useMemo(() => new MedicineTrie(catalogMeds), [catalogMeds]);

  const getSuggestionsForRow = (query: string) => {
    const clean = query.trim();
    if (!clean) return [];
    return medicineTrie.search(clean).slice(0, 5);
  };

  const handleMedicineTextChange = (index: number, text: string) => {
    setMedicineInputs((prev) => prev.map((v, i) => (i === index ? text : v)));
    setActiveMedIdx(index);
  };

  const handleSelectSuggestedMedicine = (index: number, med: MedicineWithStock) => {
    setMedicineInputs((prev) =>
      prev.map((v, i) => (i === index ? med.brandName : v))
    );
    if (!category.trim() && med.categoryName) {
      setCategory(med.categoryName);
    }
    setActiveMedIdx(null);
  };

  const handleAddMoreMedicine = () => {
    setMedicineInputs((prev) => [...prev, '']);
    setActiveMedIdx(medicineInputs.length);
  };

  const handleRemoveMedicineRow = (index: number) => {
    setMedicineInputs((prev) => {
      if (prev.length <= 1) return [''];
      return prev.filter((_, i) => i !== index);
    });
    if (activeMedIdx === index) setActiveMedIdx(null);
  };

  const handleSave = async () => {
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Shelf name is required.');
      return;
    }
    if (!rowNumber.trim()) {
      setErrorMsg('Row number is required.');
      return;
    }
    if (!columnNumber.trim()) {
      setErrorMsg('Column number is required.');
      return;
    }
    if (!shelfNumber.trim()) {
      setErrorMsg('Shelf number is required.');
      return;
    }
    const parsedCapacity = Number(capacity);
    if (!capacity.trim() || !Number.isInteger(parsedCapacity) || parsedCapacity <= 0) {
      setErrorMsg('Capacity must be a positive whole number.');
      return;
    }

    const cleanMedicines = Array.from(
      new Set(medicineInputs.map((m) => m.trim()).filter(Boolean))
    );

    if (cleanMedicines.length > parsedCapacity) {
      setErrorMsg(
        `Assigned medicines (${cleanMedicines.length}) cannot exceed shelf capacity (${parsedCapacity}).`
      );
      return;
    }

    try {
      setSubmitting(true);
      const res = await saveShelfOfflineFirst({
        id: params.shelfId,
        shelfId: shelfServerId,
        pharmacyId: session?.pharmacyId,
        name,
        rowNumber,
        columnNumber,
        shelfNumber,
        category: category.trim() || 'General',
        capacity: parsedCapacity,
        medicines: cleanMedicines,
        replaceMedicines,
      });

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      Alert.alert(
        res.synced ? 'Shelf Saved' : 'Saved Offline',
        res.message,
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save shelf location.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayName = session?.fullName || 'Account';
  const roleLabel = session?.designation || session?.role || 'Owner';
  const screenBg = darkAccent ? '#0f172a' : '#ebfdf6';
  const pillBg = darkAccent ? '#1e293b' : '#f5faf7';
  const pillBorder = darkAccent ? '#334155' : '#cbd5e1';
  const labelColor = darkAccent ? '#e2e8f0' : '#0f172a';
  const subLabelColor = darkAccent ? '#94a3b8' : '#475569';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: screenBg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        {/* Top Header Row matching Dashboard & Wireframe */}
        <View className="px-4 pt-2 pb-2 flex-row items-center">
          <Pressable
            hitSlop={8}
            onPress={() => router.back()}
            style={{ backgroundColor: pillBg, borderColor: pillBorder, borderWidth: 1 }}
            className="w-10 h-10 rounded-full items-center justify-center mr-2"
          >
            <Ionicons name="arrow-back" size={19} color={labelColor} />
          </Pressable>

          <View
            style={{
              backgroundColor: pillBg,
              borderColor: pillBorder,
              borderWidth: 1,
            }}
            className="flex-1 rounded-full px-2.5 py-1.5 flex-row items-center"
          >
            <View
              style={{ backgroundColor: '#00a86b' }}
              className="w-9 h-9 rounded-full items-center justify-center mr-2.5"
            >
              <Text className="text-white font-bold text-sm">
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>

            <View className="flex-1 mr-1">
              <Text style={{ color: labelColor }} className="text-xs font-bold" numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={{ color: subLabelColor }} className="text-[11px]" numberOfLines={1}>
                {roleLabel}
              </Text>
            </View>

            <Pressable
              hitSlop={8}
              onPress={() => setDarkAccent((prev) => !prev)}
              className="p-1.5"
            >
              <Ionicons
                name={darkAccent ? 'moon-outline' : 'sunny-outline'}
                size={20}
                color="#00a86b"
              />
            </Pressable>
          </View>

          <View
            style={{ backgroundColor: isOnline ? '#a7f3d0' : '#fef3c7' }}
            className="w-10 h-10 rounded-full items-center justify-center ml-2"
          >
            <Ionicons
              name={isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
              size={19}
              color={isOnline ? '#065f46' : '#92400e'}
            />
          </View>
        </View>

        <ScrollView
          className="flex-1 px-4"
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Warm Amber Title matching wireframe */}
          <View className="items-center mt-2 mb-4">
            <Text style={{ color: '#e68a2e' }} className="text-xl font-bold">
              {isEditing ? 'Edit Shelf Location' : 'Shelf Location'}
            </Text>
            <Text style={{ color: subLabelColor }} className="text-[11px] mt-0.5">
              {isOnline
                ? 'Online • Syncs with server & local SQLite'
                : 'Offline • Saves locally and syncs automatically'}
            </Text>
          </View>

          {errorMsg && (
            <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-3">
              <Text className="text-xs font-semibold text-red-700">⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Form Card */}
          <View
            style={{ borderColor: '#86efac', borderWidth: 1.2 }}
            className="bg-white rounded-2xl p-4 mb-5"
          >
            {/* Name */}
            <View className="mb-3">
              <Text className="text-xs font-bold text-slate-800 mb-1">Name *</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Pain & Fever Rack"
                placeholderTextColor="#94a3b8"
                className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
              />
            </View>

            {/* Row number & Column number */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-bold text-slate-800 mb-1">
                  Row number *
                </Text>
                <TextInput
                  value={rowNumber}
                  onChangeText={setRowNumber}
                  placeholder="e.g. 4"
                  placeholderTextColor="#94a3b8"
                  className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-800 mb-1">
                  Column number *
                </Text>
                <TextInput
                  value={columnNumber}
                  onChangeText={setColumnNumber}
                  placeholder="e.g. 3"
                  placeholderTextColor="#94a3b8"
                  className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            {/* Shelf Number & Capacity */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-bold text-slate-800 mb-1">
                  Shelf Number *
                </Text>
                <TextInput
                  value={shelfNumber}
                  onChangeText={setShelfNumber}
                  placeholder="e.g. S2"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="characters"
                  className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-bold text-slate-800 mb-1">
                  Capacity *
                </Text>
                <TextInput
                  value={capacity}
                  onChangeText={setCapacity}
                  placeholder="e.g. 50"
                  placeholderTextColor="#94a3b8"
                  keyboardType="numeric"
                  className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            {/* Category */}
            <View className="mb-3.5">
              <Text className="text-xs font-bold text-slate-800 mb-1">Category</Text>
              <TextInput
                value={category}
                onChangeText={setCategory}
                placeholder="e.g. Analgesics & Antipyretics"
                placeholderTextColor="#94a3b8"
                className="bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
              />
              {localCategories.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  className="mt-2"
                >
                  {localCategories.map((catName) => (
                    <Pressable
                      key={catName}
                      onPress={() => setCategory(catName)}
                      className="bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full mr-2"
                    >
                      <Text className="text-[11px] font-semibold text-slate-700">
                        {catName}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Medicine Assign with + Add more */}
            <View className="mb-2">
              <Text className="text-xs font-bold text-slate-800 mb-1.5">
                Medicine Assign
              </Text>

              {medicineInputs.map((medValue, index) => {
                const suggestions =
                  activeMedIdx === index ? getSuggestionsForRow(medValue) : [];
                return (
                  <View key={`med-row-${index}`} className="mb-2.5">
                    <View className="flex-row items-center">
                      <TextInput
                        value={medValue}
                        onFocus={() => setActiveMedIdx(index)}
                        onChangeText={(text) => handleMedicineTextChange(index, text)}
                        placeholder={`Medicine ${index + 1} (search SQLite inventory)`}
                        placeholderTextColor="#94a3b8"
                        className="flex-1 bg-emerald-50/50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                      />
                      {medicineInputs.length > 1 && (
                        <Pressable
                          hitSlop={8}
                          onPress={() => handleRemoveMedicineRow(index)}
                          className="ml-2 p-1.5"
                        >
                          <Ionicons name="close-circle" size={22} color="#ef4444" />
                        </Pressable>
                      )}
                    </View>

                    {suggestions.length > 0 && (
                      <View className="mt-1 bg-slate-50 border border-emerald-200 rounded-xl overflow-hidden">
                        {suggestions.map((med, sIdx) => (
                          <Pressable
                            key={`${med.id}-${med.batchId}`}
                            onPress={() => handleSelectSuggestedMedicine(index, med)}
                            className={`px-3 py-2 flex-row items-center justify-between ${
                              sIdx < suggestions.length - 1 ? 'border-b border-slate-200' : ''
                            }`}
                          >
                            <Text className="text-xs font-bold text-slate-800">
                              {med.brandName}{' '}
                              {med.strength ? (
                                <Text className="font-normal text-slate-500">
                                  ({med.strength})
                                </Text>
                              ) : null}
                            </Text>
                            <Text className="text-[10px] font-semibold text-emerald-700">
                              Stock: {med.quantityAvailable}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}

              {/* + Add more button aligned right as in wireframe */}
              <Pressable
                onPress={handleAddMoreMedicine}
                className="self-end flex-row items-center py-1 px-2"
              >
                <Ionicons name="add-circle" size={18} color="#00a86b" />
                <Text className="text-xs font-bold text-emerald-600 ml-1">
                  Add more
                </Text>
              </Pressable>
            </View>

            {/* Replace vs Append toggle when editing */}
            {isEditing && (
              <Pressable
                onPress={() => setReplaceMedicines((prev) => !prev)}
                className="flex-row items-center justify-between pt-3 mt-2 border-t border-slate-100"
              >
                <Text className="text-xs font-semibold text-slate-700 flex-1 mr-2">
                  Replace shelf medicine list with above items
                </Text>
                <View
                  style={{
                    backgroundColor: replaceMedicines ? '#00a86b' : '#cbd5e1',
                  }}
                  className="w-10 h-5 rounded-full justify-center px-0.5"
                >
                  <View
                    style={{
                      alignSelf: replaceMedicines ? 'flex-end' : 'flex-start',
                    }}
                    className="w-4 h-4 rounded-full bg-white"
                  />
                </View>
              </Pressable>
            )}
          </View>

          {/* Save Button matching wireframe */}
          <Pressable
            onPress={handleSave}
            disabled={submitting}
            style={{
              backgroundColor: '#00a86b',
              opacity: submitting ? 0.7 : 1,
            }}
            className="py-3.5 px-14 rounded-xl self-center items-center justify-center"
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-white text-sm font-bold">Save</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

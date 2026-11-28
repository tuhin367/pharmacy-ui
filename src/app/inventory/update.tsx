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
import { useAuth } from '@/core/auth/authContext';
import { MedicineWithStock } from '@/features/dashboard/types';
import { MedicineTrie } from '@/features/medicines/medicineTrie';
import {
  getSqliteMedicineCacheForInput,
  updateInventoryStock,
} from '@/features/medicines/medicineService';
import {
  fetchSuppliersForPharmacy,
  getLocalSuppliers,
  SupplierRecord,
} from '@/features/suppliers/supplierService';

function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export default function InventoryUpdateScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ medId?: string; batchId?: string }>();
  const [darkAccent, setDarkAccent] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const [catalogMeds, setCatalogMeds] = useState<MedicineWithStock[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);

  // Selected catalog / supplier identifiers (optional — backend also accepts names)
  const [selectedMedId, setSelectedMedId] = useState<string | undefined>(undefined);
  const [selectedMedServerId, setSelectedMedServerId] = useState<number | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | null>(null);

  // Form fields matching wireframe + POST /api/inventory/update
  const [medicineName, setMedicineName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayIsoDate());
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [sellingDiscount, setSellingDiscount] = useState('0');
  const [shelfLocation, setShelfLocation] = useState('');

  // Optional invoice & manufacturing metadata
  const [showOptional, setShowOptional] = useState(false);
  const [manufacturingDate, setManufacturingDate] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [medDropdownDismissed, setMedDropdownDismissed] = useState(false);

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

    // Medicine search strictly uses local SQLite cache (no API calls)
    getSqliteMedicineCacheForInput(pharmacyId).then((list) => {
      if (!active) return;
      setCatalogMeds(list);
      if (params.medId || params.batchId) {
        const preselected = list.find(
          (m) =>
            (params.batchId && m.batchId === params.batchId) ||
            (params.medId && m.id === params.medId)
        );
        if (preselected) {
          setSelectedMedId(preselected.id);
          setSelectedMedServerId(preselected.serverId ?? null);
          setMedicineName(preselected.brandName);
          setMedDropdownDismissed(true);
          setShelfLocation(resolveShelfForMedicine(preselected));
          if (preselected.sellingPrice > 0) {
            setSellingPrice(String(preselected.sellingPrice));
          }
          if (preselected.purchasePrice && preselected.purchasePrice > 0) {
            setPurchasePrice(String(preselected.purchasePrice));
          }
          if (preselected.batchNumber) {
            setBatchNumber(preselected.batchNumber);
          }
          if (preselected.expiryDate) {
            setExpiryDate(preselected.expiryDate);
          }
        }
      }
    });

    getLocalSuppliers(pharmacyId || undefined).then((list) => {
      if (active) setSuppliers(list);
    });

    fetchSuppliersForPharmacy()
      .then((res) => {
        if (active && res.suppliers.length > 0) {
          setSuppliers(res.suppliers);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [session?.pharmacyId, params.medId, params.batchId]);

  const medicineTrie = useMemo(() => new MedicineTrie(catalogMeds), [catalogMeds]);

  const medicineSuggestions = useMemo(() => {
    const q = medicineName.trim();
    if (!q) return [];
    return medicineTrie.search(q).slice(0, 5);
  }, [medicineTrie, medicineName]);

  const supplierSuggestions = useMemo(() => {
    const q = supplierName.trim().toLowerCase();
    if (!q) return suppliers.slice(0, 5);
    return suppliers
      .filter(
        (s) =>
          s.companyName.toLowerCase().includes(q) ||
          s.supplierName.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [suppliers, supplierName]);

  const displayName = session?.fullName || 'Account';
  const roleLabel = session?.designation || session?.role || 'Staff';
  const screenBg = darkAccent ? '#0f172a' : '#ebfdf6';
  const pillBg = darkAccent ? '#1e293b' : '#f5faf7';
  const pillBorder = darkAccent ? '#334155' : '#cbd5e1';
  const labelColor = darkAccent ? '#e2e8f0' : '#0f172a';
  const subLabelColor = darkAccent ? '#94a3b8' : '#475569';

  const resolveShelfForMedicine = (med?: MedicineWithStock): string => {
    const raw = med?.shelfLocation?.trim() || '';
    return raw && raw !== 'Not assigned' ? raw : '';
  };

  const handleMedicineNameChange = (text: string) => {
    setMedicineName(text);
    setMedDropdownDismissed(false);

    const clean = text.trim().toLowerCase();
    if (!clean) {
      setSelectedMedId(undefined);
      setSelectedMedServerId(null);
      setShelfLocation('');
      return;
    }

    const exactMatch = catalogMeds.find(
      (m) => m.brandName.trim().toLowerCase() === clean
    );
    if (exactMatch) {
      setSelectedMedId(exactMatch.id);
      setSelectedMedServerId(exactMatch.serverId ?? null);
      setShelfLocation(resolveShelfForMedicine(exactMatch));
      if (!sellingPrice && exactMatch.sellingPrice > 0) {
        setSellingPrice(String(exactMatch.sellingPrice));
      }
      if (!purchasePrice && exactMatch.purchasePrice && exactMatch.purchasePrice > 0) {
        setPurchasePrice(String(exactMatch.purchasePrice));
      }
    } else {
      setSelectedMedId(undefined);
      setSelectedMedServerId(null);
      setShelfLocation('');
    }
  };

  const handleSelectMedicine = (med: MedicineWithStock) => {
    setSelectedMedId(med.id);
    setSelectedMedServerId(med.serverId ?? null);
    setMedicineName(med.brandName);
    setMedDropdownDismissed(true);
    setShelfLocation(resolveShelfForMedicine(med));
    if (!sellingPrice && med.sellingPrice > 0) {
      setSellingPrice(String(med.sellingPrice));
    }
    if (!purchasePrice && med.purchasePrice && med.purchasePrice > 0) {
      setPurchasePrice(String(med.purchasePrice));
    }
  };

  const handleSelectSupplier = (sup: SupplierRecord) => {
    setSelectedSupplierId(sup.supplierId);
    setSupplierName(sup.companyName || sup.supplierName);
  };

  const resetForm = () => {
    setSelectedMedId(undefined);
    setSelectedMedServerId(null);
    setSelectedSupplierId(null);
    setMedicineName('');
    setQuantity('');
    setBatchNumber('');
    setSupplierName('');
    setExpiryDate('');
    setPurchaseDate(getTodayIsoDate());
    setPurchasePrice('');
    setSellingPrice('');
    setSellingDiscount('0');
    setShelfLocation('');
    setMedDropdownDismissed(false);
    setManufacturingDate('');
    setInvoiceNumber('');
    setNotes('');
    getSqliteMedicineCacheForInput(session?.pharmacyId || '')
      .then((list) => setCatalogMeds(list))
      .catch(() => {});
  };

  const handleAddStock = async () => {
    setErrorMsg(null);

    const parsedQty = Number(quantity);
    const parsedPurchasePrice = Number(purchasePrice);
    const parsedSellingPrice = Number(sellingPrice);
    const parsedDiscount = Number(sellingDiscount || 0);

    if (!medicineName.trim()) {
      setErrorMsg('Medicine name is required.');
      return;
    }
    if (!quantity.trim() || !Number.isInteger(parsedQty) || parsedQty <= 0) {
      setErrorMsg('Quantity must be a positive whole number.');
      return;
    }
    if (!batchNumber.trim()) {
      setErrorMsg('Batch number is required.');
      return;
    }
    if (!supplierName.trim()) {
      setErrorMsg('Supplier name is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
      setErrorMsg('Expiry date must be in YYYY-MM-DD format.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate.trim())) {
      setErrorMsg('Purchase date must be in YYYY-MM-DD format.');
      return;
    }
    if (
      purchasePrice.trim() === '' ||
      Number.isNaN(parsedPurchasePrice) ||
      parsedPurchasePrice < 0
    ) {
      setErrorMsg('Purchase price must be a valid non-negative number.');
      return;
    }
    if (
      sellingPrice.trim() === '' ||
      Number.isNaN(parsedSellingPrice) ||
      parsedSellingPrice < 0
    ) {
      setErrorMsg('Selling price must be a valid non-negative number.');
      return;
    }
    if (Number.isNaN(parsedDiscount) || parsedDiscount < 0) {
      setErrorMsg('Selling discount must be 0 or greater.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await updateInventoryStock({
        pharmacyId: session?.pharmacyId,
        workerId: session?.workerId,
        medId: selectedMedId,
        medServerId: selectedMedServerId,
        medicineName,
        supplierId: selectedSupplierId,
        supplierName,
        batchNumber,
        quantity: parsedQty,
        expiryDate,
        manufacturingDate: manufacturingDate.trim() || undefined,
        purchaseDate,
        purchasePrice: parsedPurchasePrice,
        sellingPrice: parsedSellingPrice,
        sellingDiscount: parsedDiscount,
        shelfLocation: shelfLocation.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      Alert.alert(
        res.synced ? 'Inventory Updated' : 'Saved Offline',
        res.message,
        [
          {
            text: 'Add Another',
            onPress: resetForm,
          },
          {
            text: 'Back to Dashboard',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update inventory stock.');
    } finally {
      setSubmitting(false);
    }
  };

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
          contentContainerStyle={{ paddingBottom: 28 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Screen Title */}
          <View className="items-center mt-2 mb-4">
            <Text
              style={{ color: labelColor }}
              className="text-xl font-bold italic tracking-tight"
            >
              Inventory stock update
            </Text>
            <Text style={{ color: subLabelColor }} className="text-[11px] mt-0.5">
              {isOnline
                ? 'Online • Updates sync immediately to server & SQLite'
                : 'Offline • Saves locally and syncs when internet returns'}
            </Text>
          </View>

          {errorMsg && (
            <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-3">
              <Text className="text-xs font-semibold text-red-700">⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Main Form Card */}
          <View
            style={{ borderColor: '#86efac', borderWidth: 1.2 }}
            className="bg-white rounded-2xl p-4 mb-4"
          >
            {/* Medicine Name + SQLite Cache Search */}
            <View className="mb-3">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Medicine name *
              </Text>
              <TextInput
                value={medicineName}
                onChangeText={handleMedicineNameChange}
                placeholder="Search or enter medicine name"
                placeholderTextColor="#94a3b8"
                className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
              />
              {medicineSuggestions.length > 0 && !medDropdownDismissed && (
                <View className="mt-1.5 bg-slate-50 border border-emerald-200 rounded-xl overflow-hidden">
                  {medicineSuggestions.map((med, idx) => {
                    const medShelf = resolveShelfForMedicine(med);
                    return (
                      <Pressable
                        key={`${med.id}-${med.batchId}`}
                        onPress={() => handleSelectMedicine(med)}
                        className={`px-3.5 py-2.5 flex-row items-center justify-between ${
                          idx < medicineSuggestions.length - 1 ? 'border-b border-slate-200' : ''
                        }`}
                      >
                        <View className="flex-1 mr-2">
                          <Text className="text-xs font-bold text-slate-900">
                            {med.brandName} {med.strength ? `(${med.strength})` : ''}
                          </Text>
                          <Text className="text-[11px] text-slate-500">
                            {med.genericName} • {med.dosageForm}
                          </Text>
                        </View>
                        {medShelf ? (
                          <View className="bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            <Text className="text-[10px] font-semibold text-emerald-700">
                              {medShelf}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Quantity & Batch Number */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Quantity *
                </Text>
                <TextInput
                  value={quantity}
                  onChangeText={setQuantity}
                  placeholder="e.g. 50"
                  placeholderTextColor="#94a3b8"
                  keyboardType="numeric"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Batch Number *
                </Text>
                <TextInput
                  value={batchNumber}
                  onChangeText={setBatchNumber}
                  placeholder="e.g. BEX-2026-01"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="characters"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            {/* Supplier Name + Quick-pick */}
            <View className="mb-3">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Supplier name *
              </Text>
              <TextInput
                value={supplierName}
                onChangeText={(text) => {
                  setSupplierName(text);
                  setSelectedSupplierId(null);
                }}
                placeholder="Enter or pick supplier"
                placeholderTextColor="#94a3b8"
                className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
              />
              {supplierSuggestions.length > 0 && !selectedSupplierId && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  className="mt-2"
                >
                  {supplierSuggestions.map((sup) => (
                    <Pressable
                      key={sup.id}
                      onPress={() => handleSelectSupplier(sup)}
                      className="bg-slate-100 border border-slate-200 px-3 py-1 rounded-full mr-2"
                    >
                      <Text className="text-[11px] font-semibold text-slate-700">
                        {sup.companyName || sup.supplierName}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>

            {/* Expiry Date & Purchase Date */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Expiry date *
                </Text>
                <TextInput
                  value={expiryDate}
                  onChangeText={setExpiryDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Purchase date *
                </Text>
                <TextInput
                  value={purchaseDate}
                  onChangeText={setPurchaseDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            {/* Purchasing Price & Selling Price */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Purchasing price *
                </Text>
                <TextInput
                  value={purchasePrice}
                  onChangeText={setPurchasePrice}
                  placeholder="0.00"
                  placeholderTextColor="#94a3b8"
                  keyboardType="decimal-pad"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Selling price *
                </Text>
                <TextInput
                  value={sellingPrice}
                  onChangeText={setSellingPrice}
                  placeholder="0.00"
                  placeholderTextColor="#94a3b8"
                  keyboardType="decimal-pad"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            {/* Selling Discount & Shelf Location */}
            <View className="flex-row mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Selling Discount
                </Text>
                <TextInput
                  value={sellingDiscount}
                  onChangeText={setSellingDiscount}
                  placeholder="0"
                  placeholderTextColor="#94a3b8"
                  keyboardType="decimal-pad"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Shelf number
                </Text>
                <TextInput
                  value={shelfLocation}
                  onChangeText={setShelfLocation}
                  placeholder="3rd col, 4 row, s2"
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>
            </View>

            <Text className="text-[11px] font-medium text-rose-600 mb-3">
              Place the medicine shelf number (e.g. 3rd col, 4 row, s2)
            </Text>

            {/* Toggle Optional Fields */}
            <Pressable
              onPress={() => setShowOptional((prev) => !prev)}
              className="flex-row items-center justify-between py-2 border-t border-slate-100"
            >
              <Text className="text-xs font-semibold text-emerald-700">
                {showOptional ? 'Hide optional batch & invoice fields' : 'More options (MFG date, invoice, notes)'}
              </Text>
              <Ionicons
                name={showOptional ? 'chevron-up' : 'chevron-down'}
                size={16}
                color="#047857"
              />
            </Pressable>

            {showOptional && (
              <View className="pt-2">
                <View className="flex-row mb-3">
                  <View className="flex-1 mr-2">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Manufacturing Date
                    </Text>
                    <TextInput
                      value={manufacturingDate}
                      onChangeText={setManufacturingDate}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor="#94a3b8"
                      className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Invoice Number
                    </Text>
                    <TextInput
                      value={invoiceNumber}
                      onChangeText={setInvoiceNumber}
                      placeholder="INV-2026-001"
                      placeholderTextColor="#94a3b8"
                      className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                </View>

                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Notes
                </Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Restocked by staff"
                  placeholderTextColor="#94a3b8"
                  className="bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                />
              </View>
            )}
          </View>

          {/* ADD Submit Button matching wireframe */}
          <Pressable
            onPress={handleAddStock}
            disabled={submitting}
            style={{
              backgroundColor: '#0f172a',
              opacity: submitting ? 0.7 : 1,
            }}
            className="py-3.5 rounded-xl items-center justify-center self-center px-14"
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-white text-sm font-bold tracking-wider">ADD</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

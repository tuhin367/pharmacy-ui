import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { MedicineWithStock } from '@/features/dashboard/types';
import { MedicineTrie } from '@/features/medicines/medicineTrie';
import { getLocalMedicines } from '@/features/medicines/medicineService';
import {
  BillCartItem,
  generateBillOfflineFirst,
} from '@/features/bills/billService';

export default function GenerateBillScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ medId?: string; batchId?: string }>();

  const [darkAccent, setDarkAccent] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const [inventory, setInventory] = useState<MedicineWithStock[]>([]);
  const [medicineName, setMedicineName] = useState('');
  const [selectedMed, setSelectedMed] = useState<MedicineWithStock | null>(null);
  const [dropdownDismissed, setDropdownDismissed] = useState(false);
  const [quantity, setQuantity] = useState('');

  const [cartItems, setCartItems] = useState<BillCartItem[]>([]);
  const [discountText, setDiscountText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'bKash / MFS' | 'Card'>('Cash');
  const [customerName, setCustomerName] = useState('');

  // Edit modal for `•••` button
  const [editingItem, setEditingItem] = useState<BillCartItem | null>(null);
  const [editQtyText, setEditQtyText] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLocalInventory = useCallback(async () => {
    const list = await getLocalMedicines({
      role: session?.role || 'staff',
      pharmacyId: session?.pharmacyId || '',
    });
    setInventory(list);
    return list;
  }, [session?.role, session?.pharmacyId]);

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
    loadLocalInventory().then((list) => {
      if (!active) return;
      if (params.medId || params.batchId) {
        const preselected = list.find(
          (m) =>
            (params.batchId && m.batchId === params.batchId) ||
            (params.medId && m.id === params.medId)
        );
        if (preselected) {
          setSelectedMed(preselected);
          setMedicineName(preselected.brandName);
          setDropdownDismissed(true);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [loadLocalInventory, params.medId, params.batchId]);

  const medicineTrie = useMemo(() => new MedicineTrie(inventory), [inventory]);

  const suggestions = useMemo(() => {
    const q = medicineName.trim();
    if (!q) return [];
    return medicineTrie.search(q).slice(0, 6);
  }, [medicineTrie, medicineName]);

  const shelfDisplay = useMemo(() => {
    const raw = selectedMed?.shelfLocation?.trim() || '';
    return raw && raw !== 'Not assigned' ? raw : '';
  }, [selectedMed]);

  const handleMedicineNameChange = (text: string) => {
    setMedicineName(text);
    setDropdownDismissed(false);
    setErrorMsg(null);

    const clean = text.trim().toLowerCase();
    if (!clean) {
      setSelectedMed(null);
      return;
    }

    const exact = inventory.find((m) => m.brandName.trim().toLowerCase() === clean);
    setSelectedMed(exact || null);
  };

  const handleSelectMedicine = (med: MedicineWithStock) => {
    setSelectedMed(med);
    setMedicineName(med.brandName);
    setDropdownDismissed(true);
    setErrorMsg(null);
  };

  const handleAddToBill = () => {
    setErrorMsg(null);
    const targetMed =
      selectedMed ||
      inventory.find(
        (m) => m.brandName.trim().toLowerCase() === medicineName.trim().toLowerCase()
      );

    if (!targetMed) {
      setErrorMsg('Please select a valid medicine from your local inventory.');
      return;
    }

    const qty = Number(quantity);
    if (!quantity.trim() || !Number.isInteger(qty) || qty <= 0) {
      setErrorMsg('Quantity must be a positive whole number.');
      return;
    }

    const existingInCart = cartItems.find((item) => item.batchId === targetMed.batchId);
    const combinedQty = (existingInCart?.quantity || 0) + qty;
    if (targetMed.quantityAvailable > 0 && combinedQty > targetMed.quantityAvailable) {
      setErrorMsg(
        `Only ${targetMed.quantityAvailable} units of ${targetMed.brandName} available in stock.`
      );
      return;
    }
    if (targetMed.quantityAvailable <= 0) {
      setErrorMsg(`${targetMed.brandName} is currently out of stock.`);
      return;
    }

    if (existingInCart) {
      setCartItems((prev) =>
        prev.map((item) =>
          item.batchId === targetMed.batchId
            ? { ...item, quantity: combinedQty }
            : item
        )
      );
    } else {
      setCartItems((prev) => [
        ...prev,
        {
          medId: targetMed.id,
          medServerId: targetMed.serverId,
          batchId: targetMed.batchId,
          batchServerId: targetMed.batchServerId,
          brandName: targetMed.brandName,
          batchNumber: targetMed.batchNumber,
          shelfLocation:
            targetMed.shelfLocation && targetMed.shelfLocation !== 'Not assigned'
              ? targetMed.shelfLocation
              : undefined,
          quantity: qty,
          unitSellingPrice: targetMed.sellingPrice,
          availableStock: targetMed.quantityAvailable,
        },
      ]);
    }

    setMedicineName('');
    setSelectedMed(null);
    setQuantity('');
    setDropdownDismissed(false);
  };

  const openEditModal = (item: BillCartItem) => {
    setEditingItem(item);
    setEditQtyText(String(item.quantity));
  };

  const handleSaveEditedItem = () => {
    if (!editingItem) return;
    const newQty = Number(editQtyText);
    if (!Number.isInteger(newQty) || newQty <= 0) {
      Alert.alert('Invalid Quantity', 'Quantity must be a positive whole number.');
      return;
    }
    if (editingItem.availableStock > 0 && newQty > editingItem.availableStock) {
      Alert.alert(
        'Insufficient Stock',
        `Only ${editingItem.availableStock} units available in stock.`
      );
      return;
    }
    setCartItems((prev) =>
      prev.map((item) =>
        item.batchId === editingItem.batchId ? { ...item, quantity: newQty } : item
      )
    );
    setEditingItem(null);
  };

  const handleRemoveEditedItem = () => {
    if (!editingItem) return;
    setCartItems((prev) => prev.filter((item) => item.batchId !== editingItem.batchId));
    setEditingItem(null);
  };

  const subtotal = useMemo(
    () =>
      cartItems.reduce((sum, item) => sum + item.unitSellingPrice * item.quantity, 0),
    [cartItems]
  );

  const parsedDiscount = useMemo(() => {
    const n = Number(discountText || 0);
    return Number.isNaN(n) || n < 0 ? 0 : n;
  }, [discountText]);

  const finalTotal = useMemo(
    () => Math.max(0, subtotal - parsedDiscount),
    [subtotal, parsedDiscount]
  );

  const handleGenerateBill = async () => {
    setErrorMsg(null);
    if (cartItems.length === 0) {
      setErrorMsg('Please add at least one medicine to the bill first.');
      return;
    }
    if (parsedDiscount > subtotal) {
      setErrorMsg('Discount cannot exceed the subtotal.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await generateBillOfflineFirst({
        pharmacyId: session?.pharmacyId,
        workerId: session?.workerId,
        customerName: customerName.trim() || undefined,
        items: cartItems,
        discount: parsedDiscount,
        paymentMethod,
      });

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      setCartItems([]);
      setDiscountText('');
      setCustomerName('');
      await loadLocalInventory();

      Alert.alert(
        res.synced ? 'Bill Generated' : 'Bill Saved Offline',
        `${res.message}\nTotal: ৳${(res.totalAmount ?? finalTotal).toFixed(2)}`,
        [
          { text: 'New Bill' },
          { text: 'Back to Dashboard', onPress: () => router.back() },
        ]
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayName = session?.fullName || 'Account';
  const roleLabel = session?.designation || session?.role || 'Staff';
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
        {/* Top Header Row */}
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
          contentContainerStyle={{ paddingBottom: 28, paddingTop: 6 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {errorMsg && (
            <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-3">
              <Text className="text-xs font-semibold text-red-700">⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Billing Card Container matching wireframe */}
          <View
            style={{
              backgroundColor: '#dcfce7',
              borderColor: '#4ade80',
              borderWidth: 1.2,
            }}
            className="rounded-2xl overflow-hidden"
          >
            {/* Top Input Section */}
            <View className="p-4">
              <Text className="text-lg font-bold italic text-slate-900 text-center mb-3">
                Billing
              </Text>

              {/* Medicine Name (SQLite Cache Trie Search) */}
              <View className="mb-2">
                <Text className="text-xs font-semibold text-slate-800 mb-1">
                  Medicine name :
                </Text>
                <TextInput
                  value={medicineName}
                  onChangeText={handleMedicineNameChange}
                  placeholder="Search medicine from inventory..."
                  placeholderTextColor="#64748b"
                  className="bg-slate-200/90 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />

                {suggestions.length > 0 && !dropdownDismissed && (
                  <View className="mt-1.5 bg-white border border-emerald-300 rounded-xl overflow-hidden">
                    {suggestions.map((med, idx) => (
                      <Pressable
                        key={`${med.id}-${med.batchId}`}
                        onPress={() => handleSelectMedicine(med)}
                        className={`px-3.5 py-2.5 flex-row items-center justify-between ${
                          idx < suggestions.length - 1 ? 'border-b border-slate-100' : ''
                        }`}
                      >
                        <View className="flex-1 mr-2">
                          <Text className="text-xs font-bold text-slate-900">
                            {med.brandName} {med.strength ? `(${med.strength})` : ''}
                          </Text>
                          <Text className="text-[11px] text-slate-500">
                            Stock: {med.quantityAvailable} • ৳{med.sellingPrice.toFixed(2)}
                            {med.shelfLocation && med.shelfLocation !== 'Not assigned'
                              ? ` • ${med.shelfLocation}`
                              : ''}
                          </Text>
                        </View>
                        <Ionicons name="add-circle-outline" size={18} color="#00a86b" />
                      </Pressable>
                    ))}
                  </View>
                )}

                {shelfDisplay ? (
                  <Text className="text-[11px] font-semibold text-rose-600 mt-1">
                    Shelf location: {shelfDisplay}
                  </Text>
                ) : null}
              </View>

              {/* Quantity */}
              <View className="mb-3">
                <View className="flex-row justify-between items-center mb-1">
                  <Text className="text-xs font-semibold text-slate-800">
                    Quantity :
                  </Text>
                  {selectedMed && (
                    <Text className="text-[11px] font-semibold text-emerald-800">
                      Available: {selectedMed.quantityAvailable} • ৳
                      {selectedMed.sellingPrice.toFixed(2)}/unit
                    </Text>
                  )}
                </View>
                <TextInput
                  value={quantity}
                  onChangeText={setQuantity}
                  placeholder="Enter quantity"
                  placeholderTextColor="#64748b"
                  keyboardType="numeric"
                  className="bg-slate-200/90 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900"
                />
              </View>

              {/* ADD Button */}
              <Pressable
                onPress={handleAddToBill}
                style={{ backgroundColor: '#0f172a' }}
                className="py-2.5 px-10 rounded-xl self-center items-center justify-center"
              >
                <Text className="text-white text-xs font-bold tracking-wider">ADD</Text>
              </Pressable>
            </View>

            {/* Green Table Header Bar matching wireframe */}
            <View
              style={{ backgroundColor: '#16a34a' }}
              className="px-3 py-2.5 flex-row items-center"
            >
              <Text className="flex-[2] text-[11px] font-bold text-slate-950">
                Medicine name
              </Text>
              <Text className="w-16 text-[11px] font-bold text-slate-950 text-center">
                Quantity
              </Text>
              <Text className="flex-[1.3] text-[11px] font-bold text-slate-950 text-right">
                Selling Price
              </Text>
              <Text className="w-11 text-[11px] font-bold text-slate-950 text-center">
                edit
              </Text>
            </View>

            {/* Cart Rows */}
            <View className="px-2.5 py-2 bg-emerald-100/70">
              {cartItems.length === 0 ? (
                <Text className="text-xs text-slate-600 text-center py-4">
                  No medicines added yet. Search and tap ADD above.
                </Text>
              ) : (
                cartItems.map((item) => (
                  <View
                    key={item.batchId}
                    style={{ borderColor: '#4ade80', borderWidth: 1 }}
                    className="bg-emerald-50 rounded-2xl px-3 py-2.5 mb-2 flex-row items-center"
                  >
                    <View className="flex-[2] pr-2">
                      <Text className="text-xs font-bold text-slate-900" numberOfLines={1}>
                        {item.brandName}
                      </Text>
                      <Text className="text-[10px] text-slate-500" numberOfLines={1}>
                        ৳{item.unitSellingPrice.toFixed(2)} each
                      </Text>
                    </View>
                    <Text className="w-16 text-xs font-bold text-slate-800 text-center">
                      {item.quantity}
                    </Text>
                    <Text className="flex-[1.3] text-xs font-bold text-slate-900 text-right">
                      ৳{(item.unitSellingPrice * item.quantity).toFixed(2)}
                    </Text>
                    <Pressable
                      hitSlop={8}
                      onPress={() => openEditModal(item)}
                      className="w-11 items-center justify-center"
                    >
                      <Ionicons name="ellipsis-horizontal" size={18} color="#0f172a" />
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            {/* Discount, Payment & Total Summary Section */}
            <View className="bg-slate-200/90 px-4 py-4">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-xs font-semibold text-slate-800 w-24">
                  Discount (৳)
                </Text>
                <TextInput
                  value={discountText}
                  onChangeText={setDiscountText}
                  placeholder="0"
                  placeholderTextColor="#94a3b8"
                  keyboardType="decimal-pad"
                  className="flex-1 bg-white border border-rose-200 rounded-xl px-3 py-2 text-sm text-slate-900"
                />
              </View>

              {/* Compact Payment Method & Optional Customer */}
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-xs font-semibold text-slate-800 w-24">
                  Payment
                </Text>
                <View className="flex-1 flex-row">
                  {(['Cash', 'bKash / MFS', 'Card'] as const).map((pm) => (
                    <Pressable
                      key={pm}
                      onPress={() => setPaymentMethod(pm)}
                      style={{
                        backgroundColor: paymentMethod === pm ? '#15803d' : '#ffffff',
                      }}
                      className="px-2.5 py-1.5 rounded-lg mr-1.5 border border-slate-300"
                    >
                      <Text
                        style={{ color: paymentMethod === pm ? '#ffffff' : '#334155' }}
                        className="text-[11px] font-bold"
                      >
                        {pm}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-xs font-semibold text-slate-800 w-24">
                  Customer
                </Text>
                <TextInput
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Walk-in customer (optional)"
                  placeholderTextColor="#94a3b8"
                  className="flex-1 bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-900"
                />
              </View>

              <Text className="text-2xl font-extrabold text-slate-950 text-center my-2">
                Total : ৳{finalTotal.toFixed(2)}
              </Text>

              <Pressable
                onPress={handleGenerateBill}
                disabled={submitting || cartItems.length === 0}
                style={{
                  backgroundColor: '#15803d',
                  opacity: submitting || cartItems.length === 0 ? 0.6 : 1,
                }}
                className="py-3 px-10 rounded-xl self-center items-center justify-center mt-1"
              >
                {submitting ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-white text-sm font-bold">Generate Bill</Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Edit Cart Item Modal */}
      <Modal visible={Boolean(editingItem)} transparent animationType="fade">
        <View
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          className="flex-1 justify-center px-6"
        >
          <View className="bg-white rounded-2xl p-5">
            <Text className="text-base font-bold text-slate-900 mb-1">
              Edit Item: {editingItem?.brandName}
            </Text>
            <Text className="text-xs text-slate-500 mb-3">
              Unit Price: ৳{editingItem?.unitSellingPrice.toFixed(2)} • Available:{' '}
              {editingItem?.availableStock}
            </Text>

            <Text className="text-xs font-semibold text-slate-700 mb-1">
              Quantity
            </Text>
            <TextInput
              value={editQtyText}
              onChangeText={setEditQtyText}
              keyboardType="numeric"
              className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 mb-4"
            />

            <View className="flex-row justify-between">
              <Pressable
                onPress={handleRemoveEditedItem}
                className="bg-red-50 border border-red-200 px-4 py-2.5 rounded-xl"
              >
                <Text className="text-xs font-bold text-red-700">Remove</Text>
              </Pressable>

              <View className="flex-row">
                <Pressable
                  onPress={() => setEditingItem(null)}
                  className="bg-slate-100 px-4 py-2.5 rounded-xl mr-2"
                >
                  <Text className="text-xs font-bold text-slate-700">Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveEditedItem}
                  style={{ backgroundColor: '#15803d' }}
                  className="px-5 py-2.5 rounded-xl"
                >
                  <Text className="text-xs font-bold text-white">Save</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

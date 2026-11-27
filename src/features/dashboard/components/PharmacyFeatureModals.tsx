import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DashboardActionKey,
  MedicineWithStock,
  StaffMemberItem,
} from '../types';

interface PharmacyFeatureModalsProps {
  activeModal: DashboardActionKey | 'notifications' | null;
  onClose: () => void;
  isOwner?: boolean;
  storeId?: string;
  medicineList: MedicineWithStock[];
  recentBills: any[];
  staffList: StaffMemberItem[];
  categories: any[];
  pharmacies: any[];
  preselectedMed?: MedicineWithStock | null;
  onCreateBill: (
    med: MedicineWithStock,
    qty: number,
    paymentMethod: string,
    customerName?: string
  ) => Promise<{ billNumber: string; totalAmount: number }>;
  onAddMedicine: (input: {
    brandName: string;
    genericName: string;
    strength: string;
    dosageForm: string;
    batchNumber: string;
    expiryDate: string;
    sellingPrice: number;
    quantity: number;
  }) => Promise<void>;
  onUpdateDesignation: (
    workerId: string,
    designation: 'Staff' | 'Manager'
  ) => Promise<{ syncedToServer: boolean }>;
}

export function PharmacyFeatureModals({
  activeModal,
  onClose,
  isOwner = false,
  storeId = 'STORE-DEMO-01',
  medicineList,
  recentBills,
  staffList,
  categories,
  pharmacies,
  preselectedMed,
  onCreateBill,
  onAddMedicine,
  onUpdateDesignation,
}: PharmacyFeatureModalsProps) {
  // Bill state
  const [selectedMedId, setSelectedMedId] = useState<string>('');
  const [qty, setQty] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customerName, setCustomerName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Manual Entry state
  const [brandName, setBrandName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [strength, setStrength] = useState('500 mg');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('2028-12-31');
  const [sellingPrice, setSellingPrice] = useState('15');
  const [quantity, setQuantity] = useState('50');

  // Attendance state
  const [checkedIn, setCheckedIn] = useState(true);
  const [checkInTime, setCheckInTime] = useState('09:00 AM');

  // Staff updating state
  const [updatingStaffId, setUpdatingStaffId] = useState<string | null>(null);

  if (!activeModal) return null;

  const chosenMed =
    preselectedMed ||
    medicineList.find((m) => m.id === selectedMedId) ||
    medicineList[0];

  const handleBillSubmit = async () => {
    if (!chosenMed) return;
    const n = Math.max(1, parseInt(qty, 10) || 1);
    try {
      setSubmitting(true);
      const res = await onCreateBill(chosenMed, n, paymentMethod, customerName.trim() || undefined);
      Alert.alert(
        'Bill Generated',
        `Invoice ${res.billNumber} created (৳${res.totalAmount.toFixed(2)}). Saved to local SQLite and queued for sync.`
      );
      setQty('1');
      setCustomerName('');
      onClose();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to generate bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMedSubmit = async () => {
    if (!brandName.trim()) {
      Alert.alert('Validation', 'Please enter a medicine brand name.');
      return;
    }
    try {
      setSubmitting(true);
      await onAddMedicine({
        brandName,
        genericName,
        strength,
        dosageForm,
        batchNumber,
        expiryDate,
        sellingPrice: parseFloat(sellingPrice) || 10,
        quantity: parseInt(quantity, 10) || 10,
      });
      Alert.alert('Success', `${brandName} added to local inventory and queued for sync.`);
      setBrandName('');
      setGenericName('');
      setBatchNumber('');
      onClose();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save medicine.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDesignationToggle = async (worker: StaffMemberItem) => {
    const isCurrentlyManager = worker.designation.toLowerCase().includes('manager');
    const nextDesignation: 'Staff' | 'Manager' = isCurrentlyManager ? 'Staff' : 'Manager';
    try {
      setUpdatingStaffId(worker.id);
      const res = await onUpdateDesignation(worker.id, nextDesignation);
      Alert.alert(
        'Designation Updated',
        `${worker.fullName} is now assigned as ${nextDesignation}.${
          res.syncedToServer
            ? ' Synced with server.'
            : ' Saved locally and queued for backend sync.'
        }`
      );
    } catch (e: any) {
      Alert.alert('Update Failed', e.message || 'Could not update designation.');
    } finally {
      setUpdatingStaffId(null);
    }
  };

  const totalRevenue = recentBills.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);
  const lowStockMeds = medicineList.filter((m) => m.quantityAvailable < 20);

  return (
    <Modal visible={Boolean(activeModal)} animationType="slide" transparent>
      <View
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
        className="flex-1 justify-end"
      >
        <View className="bg-white rounded-t-3xl p-5 max-h-[85%]">
          {/* Modal Header */}
          <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-4">
            <Text className="text-base font-bold text-slate-900">
              {activeModal === 'staff' && 'Staff & Manager Roles'}
              {(activeModal === 'bill_manual' || activeModal === 'bill_scan') &&
                (activeModal === 'bill_scan' ? 'Generate Bill (Scan / Quick)' : 'Generate Bill (Manual)')}
              {(activeModal === 'entry_manual' || activeModal === 'entry_scan') &&
                (activeModal === 'entry_scan' ? 'Entry by Scan (OCR)' : 'Add Medicine Manually')}
              {activeModal === 'attendance' && 'Daily Attendance'}
              {activeModal === 'shelf_location' && 'Shelf & Rack Locations'}
              {activeModal === 'suppliers' && 'Supplier List'}
              {activeModal === 'report' && 'Store Performance Report'}
              {activeModal === 'categories' && 'Medicine Categories'}
              {(activeModal === 'search_shop' || activeModal === 'map') && 'Nearby Pharmacy Map & Shops'}
              {activeModal === 'notifications' && 'Store Alerts & Notifications'}
            </Text>
            <Pressable hitSlop={10} onPress={onClose}>
              <Ionicons name="close-circle" size={26} color="#64748b" />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* 1. STAFF MANAGEMENT (Owner updates Staff -> Manager) */}
            {activeModal === 'staff' && (
              <View>
                <View className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 mb-4">
                  <Text className="text-xs font-semibold text-emerald-900">
                    Store ID: {storeId}
                  </Text>
                  <Text className="text-[11px] text-emerald-700 mt-0.5">
                    {isOwner
                      ? 'As Owner, you can promote Staff members to Manager or revert Managers back to Staff.'
                      : 'View store team members and their active designations.'}
                  </Text>
                </View>

                {staffList.map((member) => {
                  const isManager = member.designation.toLowerCase().includes('manager');
                  const busy = updatingStaffId === member.id;

                  return (
                    <View
                      key={member.id}
                      className="border border-slate-200 rounded-xl p-3.5 mb-2.5 flex-row justify-between items-center"
                    >
                      <View className="flex-1 mr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {member.fullName}
                        </Text>
                        <Text className="text-xs text-slate-500 mt-0.5">
                          {member.phone} • Joined {member.joiningDate}
                        </Text>
                        <View className="mt-1.5 self-start px-2.5 py-0.5 rounded-full bg-slate-100">
                          <Text
                            style={{ color: isManager ? '#0284c7' : '#059669' }}
                            className="text-[11px] font-bold"
                          >
                            {member.designation}
                          </Text>
                        </View>
                      </View>

                      {isOwner && !member.designation.toLowerCase().includes('owner') && (
                        <Pressable
                          onPress={() => handleDesignationToggle(member)}
                          disabled={busy}
                          style={{
                            backgroundColor: isManager ? '#f1f5f9' : '#00a86b',
                          }}
                          className="px-3 py-2 rounded-lg"
                        >
                          {busy ? (
                            <ActivityIndicator size="small" color={isManager ? '#334155' : '#ffffff'} />
                          ) : (
                            <Text
                              style={{ color: isManager ? '#334155' : '#ffffff' }}
                              className="text-[11px] font-bold"
                            >
                              {isManager ? 'Set Staff' : 'Make Manager'}
                            </Text>
                          )}
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* 2. GENERATE BILL (Manual / Scan) */}
            {(activeModal === 'bill_manual' || activeModal === 'bill_scan') && (
              <View>
                {activeModal === 'bill_scan' && (
                  <View className="bg-slate-900 rounded-xl p-4 mb-4 items-center">
                    <Ionicons name="barcode-outline" size={38} color="#34d399" />
                    <Text className="text-white text-xs font-semibold mt-1">
                      Scanner Ready — Select detected item below
                    </Text>
                  </View>
                )}

                <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                  Select Medicine
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
                  {medicineList.map((m) => {
                    const selected = chosenMed?.id === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() => setSelectedMedId(m.id)}
                        style={{
                          backgroundColor: selected ? '#00a86b' : '#f1f5f9',
                        }}
                        className="px-3.5 py-2 rounded-xl mr-2"
                      >
                        <Text
                          style={{ color: selected ? '#ffffff' : '#1e293b' }}
                          className="text-xs font-bold"
                        >
                          {m.brandName} (৳{m.sellingPrice})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Quantity
                </Text>
                <TextInput
                  value={qty}
                  onChangeText={setQty}
                  keyboardType="numeric"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 mb-3"
                />

                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Customer Name (Optional)
                </Text>
                <TextInput
                  value={customerName}
                  onChangeText={setCustomerName}
                  placeholder="Walk-in customer"
                  placeholderTextColor="#94a3b8"
                  className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 mb-3"
                />

                <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                  Payment Method
                </Text>
                <View className="flex-row mb-4">
                  {['Cash', 'bKash / MFS', 'Card'].map((pm) => (
                    <Pressable
                      key={pm}
                      onPress={() => setPaymentMethod(pm)}
                      style={{
                        backgroundColor: paymentMethod === pm ? '#00a86b' : '#f1f5f9',
                      }}
                      className="px-3.5 py-2 rounded-xl mr-2"
                    >
                      <Text
                        style={{ color: paymentMethod === pm ? '#ffffff' : '#334155' }}
                        className="text-xs font-bold"
                      >
                        {pm}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {chosenMed && (
                  <View className="bg-emerald-50 rounded-xl p-3 mb-4 flex-row justify-between items-center">
                    <Text className="text-xs font-semibold text-emerald-900">
                      Total Payable
                    </Text>
                    <Text className="text-base font-bold text-emerald-700">
                      ৳{(chosenMed.sellingPrice * (parseInt(qty, 10) || 1)).toFixed(2)}
                    </Text>
                  </View>
                )}

                <Pressable
                  onPress={handleBillSubmit}
                  disabled={submitting}
                  style={{ backgroundColor: '#00a86b' }}
                  className="py-3.5 rounded-xl items-center"
                >
                  {submitting ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text className="text-white text-sm font-bold">
                      Confirm & Generate Bill
                    </Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* 3. ENTRY MANUAL / SCAN */}
            {(activeModal === 'entry_manual' || activeModal === 'entry_scan') && (
              <View>
                {activeModal === 'entry_scan' && (
                  <Pressable
                    onPress={() => {
                      setBrandName('Azithrocin 500');
                      setGenericName('Azithromycin');
                      setStrength('500 mg');
                      setBatchNumber('AZ-2026-88');
                      setSellingPrice('35');
                      setQuantity('40');
                    }}
                    className="bg-slate-900 rounded-xl p-4 mb-4 items-center"
                  >
                    <Ionicons name="scan-outline" size={34} color="#34d399" />
                    <Text className="text-white text-xs font-bold mt-1.5">
                      Tap to Auto-Fill from Sample OCR Strip
                    </Text>
                  </Pressable>
                )}

                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Brand Name *
                </Text>
                <TextInput
                  value={brandName}
                  onChangeText={setBrandName}
                  placeholder="e.g. Napa Extra"
                  placeholderTextColor="#94a3b8"
                  className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 mb-2.5"
                />

                <Text className="text-xs font-semibold text-slate-700 mb-1">
                  Generic Name
                </Text>
                <TextInput
                  value={genericName}
                  onChangeText={setGenericName}
                  placeholder="e.g. Paracetamol"
                  placeholderTextColor="#94a3b8"
                  className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 mb-2.5"
                />

                <View className="flex-row mb-2.5">
                  <View className="flex-1 mr-2">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Selling Price (৳)
                    </Text>
                    <TextInput
                      value={sellingPrice}
                      onChangeText={setSellingPrice}
                      keyboardType="numeric"
                      className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Quantity
                    </Text>
                    <TextInput
                      value={quantity}
                      onChangeText={setQuantity}
                      keyboardType="numeric"
                      className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                </View>

                <View className="flex-row mb-4">
                  <View className="flex-1 mr-2">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Batch Number
                    </Text>
                    <TextInput
                      value={batchNumber}
                      onChangeText={setBatchNumber}
                      placeholder="BAT-102"
                      placeholderTextColor="#94a3b8"
                      className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-xs font-semibold text-slate-700 mb-1">
                      Expiry (YYYY-MM-DD)
                    </Text>
                    <TextInput
                      value={expiryDate}
                      onChangeText={setExpiryDate}
                      className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900"
                    />
                  </View>
                </View>

                <Pressable
                  onPress={handleAddMedSubmit}
                  disabled={submitting}
                  style={{ backgroundColor: '#00a86b' }}
                  className="py-3.5 rounded-xl items-center"
                >
                  {submitting ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text className="text-white text-sm font-bold">
                      Save to Inventory
                    </Text>
                  )}
                </Pressable>
              </View>
            )}

            {/* 4. DAILY ATTENDANCE */}
            {activeModal === 'attendance' && (
              <View className="items-center py-4">
                <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 w-full items-center mb-4">
                  <Text className="text-sm font-bold text-emerald-900">
                    {checkedIn ? 'Checked In • Active Shift' : 'Shift Checked Out'}
                  </Text>
                  <Text className="text-xs text-emerald-700 mt-1">
                    Last timestamp: {checkInTime}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    const next = !checkedIn;
                    setCheckedIn(next);
                    setCheckInTime(
                      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    );
                  }}
                  style={{ backgroundColor: checkedIn ? '#ef4444' : '#00a86b' }}
                  className="w-full py-3.5 rounded-xl items-center"
                >
                  <Text className="text-white text-sm font-bold">
                    {checkedIn ? 'Check Out of Shift' : 'Check In for Today'}
                  </Text>
                </Pressable>
              </View>
            )}

            {/* 5. SHELF LOCATION */}
            {activeModal === 'shelf_location' && (
              <View>
                {medicineList.map((m) => (
                  <View
                    key={m.id}
                    className="border border-slate-200 rounded-xl p-3.5 mb-2.5 flex-row justify-between items-center"
                  >
                    <View>
                      <Text className="text-sm font-bold text-slate-900">
                        {m.brandName} ({m.strength})
                      </Text>
                      <Text className="text-xs text-slate-500">{m.genericName}</Text>
                    </View>
                    <View className="bg-emerald-50 px-2.5 py-1 rounded-lg">
                      <Text className="text-[11px] font-bold text-emerald-700">
                        {m.shelfLocation}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* 6. SUPPLIERS */}
            {activeModal === 'suppliers' && (
              <View>
                {[
                  { name: 'Square Pharmaceuticals Depot', phone: '01711-000111', area: 'Dhanmondi' },
                  { name: 'Beximco Pharma Distributor', phone: '01811-222333', area: 'Motijheel' },
                  { name: 'Incepta Med Supply', phone: '01911-444555', area: 'Mirpur' },
                ].map((sup, idx) => (
                  <View
                    key={idx}
                    className="border border-slate-200 rounded-xl p-3.5 mb-2.5"
                  >
                    <Text className="text-sm font-bold text-slate-900">{sup.name}</Text>
                    <Text className="text-xs text-slate-500 mt-0.5">
                      📞 {sup.phone} • {sup.area}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* 7. REPORT */}
            {activeModal === 'report' && (
              <View>
                <View className="flex-row mb-3">
                  <View className="flex-1 bg-emerald-50 border border-emerald-200 rounded-xl p-4 mr-2">
                    <Text className="text-xs text-emerald-700">Total Revenue</Text>
                    <Text className="text-lg font-bold text-emerald-900 mt-1">
                      ৳{totalRevenue.toFixed(2)}
                    </Text>
                  </View>
                  <View className="flex-1 bg-sky-50 border border-sky-200 rounded-xl p-4">
                    <Text className="text-xs text-sky-700">Total Invoices</Text>
                    <Text className="text-lg font-bold text-sky-900 mt-1">
                      {recentBills.length}
                    </Text>
                  </View>
                </View>
                <View className="flex-row">
                  <View className="flex-1 bg-amber-50 border border-amber-200 rounded-xl p-4 mr-2">
                    <Text className="text-xs text-amber-700">Total SKUs</Text>
                    <Text className="text-lg font-bold text-amber-900 mt-1">
                      {medicineList.length}
                    </Text>
                  </View>
                  <View className="flex-1 bg-red-50 border border-red-200 rounded-xl p-4">
                    <Text className="text-xs text-red-700">Low Stock (&lt;20)</Text>
                    <Text className="text-lg font-bold text-red-900 mt-1">
                      {lowStockMeds.length}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* 8. CATEGORIES */}
            {activeModal === 'categories' && (
              <View>
                {(categories.length > 0
                  ? categories
                  : [
                      { id: '1', categoryName: 'Analgesics & Antipyretics', description: 'Pain & fever relief' },
                      { id: '2', categoryName: 'Antibiotics', description: 'Bacterial infection treatments' },
                      { id: '3', categoryName: 'Gastric & Antacids', description: 'Acidity & ulcer care' },
                    ]
                ).map((cat: any) => (
                  <View
                    key={cat.id}
                    className="border border-amber-200 bg-amber-50/40 rounded-xl p-3.5 mb-2.5"
                  >
                    <Text className="text-sm font-bold text-slate-900">
                      {cat.categoryName}
                    </Text>
                    {cat.description && (
                      <Text className="text-xs text-slate-600 mt-0.5">
                        {cat.description}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            )}

            {/* 9. MAP & SHOPS */}
            {(activeModal === 'search_shop' || activeModal === 'map') && (
              <View>
                {(pharmacies.length > 0
                  ? pharmacies
                  : [
                      { id: 'p1', pharmacyName: 'City Care Pharmacy', address: 'Dhanmondi Road 5, Dhaka', phone: '01700000000' },
                      { id: 'p2', pharmacyName: 'Insa Pharmacy', address: '24 Dhanmondi, Dhaka', phone: '01531888487' },
                    ]
                ).map((p: any) => (
                  <View
                    key={p.id}
                    className="border border-slate-200 rounded-xl p-3.5 mb-2.5 flex-row items-center"
                  >
                    <Ionicons name="location" size={22} color="#00a86b" />
                    <View className="ml-3 flex-1">
                      <Text className="text-sm font-bold text-slate-900">
                        {p.pharmacyName}
                      </Text>
                      <Text className="text-xs text-slate-500 mt-0.5">
                        {p.address} • {p.phone}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* 10. NOTIFICATIONS */}
            {activeModal === 'notifications' && (
              <View>
                {lowStockMeds.length === 0 ? (
                  <Text className="text-sm text-slate-500 text-center py-6">
                    All medicine stock levels look healthy!
                  </Text>
                ) : (
                  lowStockMeds.map((m) => (
                    <View
                      key={m.id}
                      className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 mb-2.5"
                    >
                      <Text className="text-xs font-bold text-amber-900">
                        Low Stock Alert: {m.brandName}
                      </Text>
                      <Text className="text-xs text-amber-700 mt-0.5">
                        Only {m.quantityAvailable} units remaining in {m.shelfLocation}.
                      </Text>
                    </View>
                  ))
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

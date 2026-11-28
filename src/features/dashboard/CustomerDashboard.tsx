import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useAuth } from '@/core/auth/authContext';
import { DASHBOARD_IMAGES } from './dashboardAssets';
import { usePharmacyData } from './hooks/usePharmacyData';
import { DashboardShell } from './components/DashboardShell';
import { DashboardTile } from './components/DashboardTile';
import { PharmacyFeatureModals } from './components/PharmacyFeatureModals';
import {
  DashboardActionKey,
  DashboardTab,
  DashboardTileItem,
  MedicineWithStock,
} from './types';

const CUSTOMER_TOP_TILES: DashboardTileItem[] = [
  { key: 'search_medicine', label: 'Search Medicine', iconName: 'search-outline', iconColor: '#b45309' },
  { key: 'map', label: 'Map', iconName: 'map-outline', iconColor: '#b45309' },
  { key: 'order_list', label: 'Order list', iconName: 'cart', iconColor: '#b45309' },
];

const CATEGORIES_TILE: DashboardTileItem = {
  key: 'categories',
  label: 'Medicine Categories',
  image: DASHBOARD_IMAGES.medicineCategories,
};

export function CustomerDashboard() {
  const { session } = useAuth();
  const storeId = session?.pharmacyId || '';

  const {
    medicineList,
    medicineSourceLabel,
    recentBills,
    staffList,
    categories,
    pharmacies,
    refreshData,
    clearCachedData,
    createPosBill,
    addManualMedicine,
    updateWorkerDesignation,
  } = usePharmacyData(storeId, 'CUSTOMER', 'customer');

  const [activeTab, setActiveTab] = useState<DashboardTab>('home');
  const [activeModal, setActiveModal] = useState<
    DashboardActionKey | 'notifications' | null
  >(null);
  const [preselectedMed, setPreselectedMed] =
    useState<MedicineWithStock | null>(null);

  const handleTilePress = (key: DashboardActionKey) => {
    setPreselectedMed(null);
    if (key === 'search_medicine') {
      setActiveTab('search');
      return;
    }
    if (key === 'order_list') {
      setActiveTab('cart');
      return;
    }
    setActiveModal(key);
  };

  return (
    <>
      <DashboardShell
        themeVariant="cream"
        showBell={false}
        bannerVariant="customer_capsules"
        activeTab={activeTab}
        onTabChange={setActiveTab}
        medicineList={medicineList}
        medicineSourceLabel={medicineSourceLabel}
        onRefreshMedicines={refreshData}
        onClearCache={clearCachedData}
        recentBills={recentBills}
        onQuickBill={(med) => {
          setPreselectedMed(med);
          setActiveModal('bill_manual');
        }}
      >
        {/* Row 1: 3 Square Tiles (Search Medicine, Map, Order list) */}
        <View className="flex-row justify-between mb-3.5">
          {CUSTOMER_TOP_TILES.map((tile) => (
            <View key={tile.key} style={{ width: '31.5%' }}>
              <DashboardTile
                item={tile}
                themeVariant="cream"
                onPress={() => handleTilePress(tile.key)}
              />
            </View>
          ))}
        </View>

        {/* Row 2: Wide Medicine Categories Card */}
        <View style={{ width: '65.5%' }} className="mb-3.5">
          <DashboardTile
            item={CATEGORIES_TILE}
            themeVariant="cream"
            wide
            onPress={() => handleTilePress('categories')}
          />
        </View>

        {/* Row 3: Featured Available Medicines / Quick Order Preview Card */}
        <View
          style={{
            backgroundColor: '#fffaf3',
            borderColor: '#e6d3be',
            borderWidth: 1.2,
            minHeight: 165,
          }}
          className="rounded-2xl p-4"
        >
          <View className="flex-row justify-between items-center mb-2.5">
            <Text className="text-xs font-bold text-amber-900 uppercase tracking-wider">
              Available Medicines Near You
            </Text>
            <Pressable onPress={() => setActiveTab('search')}>
              <Text className="text-xs font-bold text-amber-700">See All</Text>
            </Pressable>
          </View>

          {medicineList.length === 0 ? (
            <Text className="text-xs text-slate-500 py-4 text-center">
              No medicines available in local inventory yet.
            </Text>
          ) : (
            medicineList.slice(0, 3).map((med) => (
              <Pressable
                key={`${med.id}-${med.batchId}`}
                onPress={() => {
                  setPreselectedMed(med);
                  setActiveModal('bill_manual');
                }}
                className="py-2 border-b border-amber-100 flex-row justify-between items-center"
              >
                <View className="flex-1 mr-2">
                  <Text className="text-xs font-bold text-slate-800">
                    {med.brandName} ({med.strength})
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {med.genericName} • {med.dosageForm}
                    {med.pharmacyName ? ` • ${med.pharmacyName}` : ''}
                  </Text>
                </View>
                <Text className="text-xs font-bold text-amber-700">
                  ৳{med.sellingPrice.toFixed(2)}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      </DashboardShell>

      <PharmacyFeatureModals
        activeModal={activeModal}
        onClose={() => {
          setActiveModal(null);
          setPreselectedMed(null);
        }}
        isOwner={false}
        storeId={storeId}
        medicineList={medicineList}
        recentBills={recentBills}
        staffList={staffList}
        categories={categories}
        pharmacies={pharmacies}
        preselectedMed={preselectedMed}
        onCreateBill={createPosBill}
        onAddMedicine={addManualMedicine}
        onUpdateDesignation={updateWorkerDesignation}
      />
    </>
  );
}

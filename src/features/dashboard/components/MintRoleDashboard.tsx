import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '@/core/auth/authContext';
import { usePharmacyData } from '../hooks/usePharmacyData';
import { DashboardShell } from './DashboardShell';
import { DashboardTile } from './DashboardTile';
import { PharmacyFeatureModals } from './PharmacyFeatureModals';
import {
  DashboardActionKey,
  DashboardRole,
  DashboardTab,
  DashboardTileItem,
  MedicineWithStock,
} from '../types';

interface MintRoleDashboardProps {
  roleLabel: 'Owner' | 'Manager' | 'Staff';
  isOwner?: boolean;
  tiles: DashboardTileItem[];
}

export function MintRoleDashboard({
  roleLabel,
  isOwner = false,
  tiles,
}: MintRoleDashboardProps) {
  const { session } = useAuth();
  const storeId = session?.pharmacyId || '';
  const workerId = session?.workerId || '';
  const normalizedRole = roleLabel.toLowerCase() as DashboardRole;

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
  } = usePharmacyData(storeId, workerId, normalizedRole);

  useFocusEffect(
    useCallback(() => {
      refreshData();
    }, [refreshData])
  );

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
    if (key === 'suppliers') {
      router.push('/suppliers' as any);
      return;
    }
    if (key === 'entry_manual') {
      router.push('/inventory/update' as any);
      return;
    }
    if (key === 'bill_manual') {
      router.push('/bills/generate' as any);
      return;
    }
    if (key === 'shelf_location') {
      router.push('/shelves' as any);
      return;
    }
    if (key === 'staff') {
      router.push('/staff' as any);
      return;
    }
    if (key === 'report') {
      router.push('/reports' as any);
      return;
    }
    if (key === 'search_shop') {
      router.push('/shops' as any);
      return;
    }
    setActiveModal(key);
  };

  // Chunk tiles into rows of 3 for balanced mobile grid
  const rows: DashboardTileItem[][] = [];
  for (let i = 0; i < tiles.length; i += 3) {
    rows.push(tiles.slice(i, i + 3));
  }

  return (
    <>
      <DashboardShell
        themeVariant="mint"
        roleLabel={roleLabel}
        showBell
        bannerVariant="aim_to_sell"
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onBellPress={() => setActiveModal('notifications')}
        medicineList={medicineList}
        medicineSourceLabel={medicineSourceLabel}
        onRefreshMedicines={refreshData}
        onClearCache={clearCachedData}
        recentBills={recentBills}
        onQuickBill={(med) => {
          router.push({
            pathname: '/bills/generate',
            params: { medId: med.id, batchId: med.batchId },
          } as any);
        }}
      >
        <View>
          {rows.map((row, rowIndex) => (
            <View
              key={rowIndex}
              className="flex-row justify-between mb-3"
            >
              {row.map((tile) => (
                <View key={tile.key} style={{ width: '31.5%' }}>
                  <DashboardTile
                    item={tile}
                    themeVariant="mint"
                    onPress={() => handleTilePress(tile.key)}
                  />
                </View>
              ))}
              {row.length < 3 &&
                Array.from({ length: 3 - row.length }).map((_, idx) => (
                  <View key={`empty-${idx}`} style={{ width: '31.5%' }} />
                ))}
            </View>
          ))}
        </View>
      </DashboardShell>

      <PharmacyFeatureModals
        activeModal={activeModal}
        onClose={() => {
          setActiveModal(null);
          setPreselectedMed(null);
        }}
        isOwner={isOwner}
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

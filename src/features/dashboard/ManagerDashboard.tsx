import React from 'react';
import { DASHBOARD_IMAGES } from './dashboardAssets';
import { DashboardTileItem } from './types';
import { MintRoleDashboard } from './components/MintRoleDashboard';

const MANAGER_TILES: DashboardTileItem[] = [
  { key: 'search_medicine', label: 'Search Medicine', iconName: 'search-outline', iconColor: '#16a34a' },
  { key: 'entry_scan', label: 'Entry by Scan', image: DASHBOARD_IMAGES.entryByScan },
  { key: 'entry_manual', label: 'Enter Manually', image: DASHBOARD_IMAGES.enterManually },
  { key: 'bill_scan', label: 'Generate bill\n(scan)', image: DASHBOARD_IMAGES.generateBillScan },
  { key: 'bill_manual', label: 'Generate bill\n(Manual)', image: DASHBOARD_IMAGES.generateBillManual },
  { key: 'order_list', label: 'Order list', iconName: 'cart', iconColor: '#16a34a' },
  { key: 'search_shop', label: 'Search Medicine Shop', image: DASHBOARD_IMAGES.searchMedicineShop },
  { key: 'map', label: 'Map', iconName: 'map-outline', iconColor: '#16a34a' },
  { key: 'attendance', label: 'Daily attendance', image: DASHBOARD_IMAGES.dailyAttendance },
  { key: 'suppliers', label: 'Supplier list', iconName: 'storefront-outline', iconColor: '#059669' },
  { key: 'shelf_location', label: 'Shelf location', iconName: 'albums-outline', iconColor: '#059669' },
  { key: 'report', label: 'Report', iconName: 'bar-chart-outline', iconColor: '#059669' },
];

export function ManagerDashboard() {
  return <MintRoleDashboard roleLabel="Manager" tiles={MANAGER_TILES} />;
}

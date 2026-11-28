import { ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type DashboardRole = 'owner' | 'manager' | 'staff' | 'customer';

export type DashboardTab = 'home' | 'search' | 'cart' | 'settings';

export type DashboardThemeVariant = 'mint' | 'cream';

export type DashboardActionKey =
  | 'search_medicine'
  | 'entry_scan'
  | 'entry_manual'
  | 'bill_scan'
  | 'bill_manual'
  | 'order_list'
  | 'search_shop'
  | 'map'
  | 'attendance'
  | 'staff'
  | 'suppliers'
  | 'shelf_location'
  | 'report'
  | 'categories';

export interface DashboardTileItem {
  key: DashboardActionKey;
  label: string;
  image?: ImageSourcePropType;
  iconName?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
}

export interface MedicineWithStock {
  id: string;
  serverId?: number | null;
  batchId: string;
  batchServerId?: number | null;
  pharmacyId?: string;
  pharmacyName?: string;
  brandName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  barcode: string | null;
  unitType: string;
  batchNumber: string;
  expiryDate: string;
  sellingPrice: number;
  sellingDiscount?: number;
  purchasePrice?: number;
  quantityAvailable: number;
  shelfLocation: string;
  categoryName: string;
}

export interface StaffMemberItem {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  designation: string;
  employmentStatus: string;
  joiningDate: string;
}

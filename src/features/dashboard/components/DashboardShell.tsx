import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Image,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { syncEngine, SyncState } from '@/core/sync/syncEngine';
import { DASHBOARD_IMAGES } from '../dashboardAssets';
import { MedicineSearchView } from '@/features/medicines/components/MedicineSearchView';
import {
  DashboardTab,
  DashboardThemeVariant,
  MedicineWithStock,
} from '../types';

interface DashboardShellProps {
  themeVariant: DashboardThemeVariant;
  roleLabel?: string;
  showBell?: boolean;
  bannerVariant: 'aim_to_sell' | 'customer_capsules';
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  onBellPress?: () => void;
  medicineList: MedicineWithStock[];
  medicineSourceLabel?: string;
  onRefreshMedicines?: () => Promise<void> | void;
  onClearCache?: () => Promise<void> | void;
  recentBills: any[];
  onQuickBill?: (med: MedicineWithStock) => void;
  children: React.ReactNode;
}

export function DashboardShell({
  themeVariant,
  roleLabel,
  showBell = true,
  bannerVariant,
  activeTab,
  onTabChange,
  onBellPress,
  medicineList,
  medicineSourceLabel,
  onRefreshMedicines,
  onClearCache,
  recentBills,
  onQuickBill,
  children,
}: DashboardShellProps) {
  const { session, logout } = useAuth();
  const [darkAccent, setDarkAccent] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>(syncEngine.getState());
  const [syncMessage, setSyncMessage] = useState<string | undefined>(
    syncEngine.getLastMessage()
  );
  const [apiUrlInput, setApiUrlInput] = useState<string>(syncEngine.getApiUrl());
  const [editingApiUrl, setEditingApiUrl] = useState(false);

  React.useEffect(() => {
    return syncEngine.subscribe((s, msg) => {
      setSyncState(s);
      setSyncMessage(msg);
      setApiUrlInput(syncEngine.getApiUrl());
    });
  }, []);

  const isCream = themeVariant === 'cream';
  const primaryColor = isCream ? '#f29339' : '#00a86b';
  const screenBg = darkAccent
    ? '#0f172a'
    : isCream
      ? '#fff8f0'
      : '#ebfdf6';
  const headerPillBg = darkAccent
    ? '#1e293b'
    : isCream
      ? '#fffaf3'
      : '#f5faf7';
  const headerPillBorder = darkAccent
    ? '#334155'
    : isCream
      ? '#e5d3c0'
      : '#cbd5e1';
  const navBg = darkAccent ? '#1e293b' : isCream ? '#ffffff' : '#def5eb';
  const navBorder = darkAccent ? '#334155' : isCream ? '#f1e4d6' : '#bce8d5';
  const textPrimary = darkAccent ? '#f8fafc' : '#0f172a';
  const textSecondary = darkAccent ? '#cbd5e1' : '#475569';

  const displayName = session?.fullName || 'Account';

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: screenBg }}
    >
      {/* Top Header Row */}
      <View className="px-4 pt-2 pb-3 flex-row items-center">
        <View
          style={{
            backgroundColor: headerPillBg,
            borderColor: headerPillBorder,
            borderWidth: 1,
          }}
          className="flex-1 rounded-full px-2.5 py-2 flex-row items-center"
        >
          {/* Avatar Circle */}
          <Pressable
            onPress={() => onTabChange('settings')}
            style={{ backgroundColor: primaryColor }}
            className="w-11 h-11 rounded-full items-center justify-center mr-3"
          >
            <Text className="text-white font-bold text-base">
              {displayName.charAt(0).toUpperCase()}
            </Text>
          </Pressable>

          {/* User Name & Role */}
          <View className="flex-1 mr-2">
            <Text
              style={{ color: textPrimary }}
              className="text-sm font-bold"
              numberOfLines={1}
            >
              {displayName}
            </Text>
            {roleLabel ? (
              <Text
                style={{ color: textSecondary }}
                className="text-xs font-medium"
                numberOfLines={1}
              >
                {roleLabel}
              </Text>
            ) : null}
          </View>

          {/* Sun / Theme Toggle */}
          <Pressable
            hitSlop={8}
            onPress={() => setDarkAccent((prev) => !prev)}
            className="p-2"
          >
            <Ionicons
              name={darkAccent ? 'moon-outline' : 'sunny-outline'}
              size={22}
              color={primaryColor}
            />
          </Pressable>
        </View>

        {/* Circular Green Notification Bell (Staff, Owner, Manager) */}
        {showBell && (
          <Pressable
            onPress={onBellPress}
            style={{ backgroundColor: primaryColor }}
            className="w-11 h-11 rounded-full items-center justify-center ml-2.5"
          >
            <Ionicons name="notifications" size={21} color="#ffffff" />
          </Pressable>
        )}
      </View>

      {/* Main Content Area */}
      {activeTab === 'search' ? (
        <View className="flex-1">
          <MedicineSearchView
            medicineList={medicineList}
            themeVariant={themeVariant}
            darkAccent={darkAccent}
            showPharmacyName={isCream}
            sourceLabel={medicineSourceLabel}
            onQuickBill={onQuickBill}
            onRefresh={onRefreshMedicines}
          />
        </View>
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
        >
          {activeTab === 'home' && (
            <View className="px-4">
              {/* Hero Banner */}
              {bannerVariant === 'aim_to_sell' ? (
                <View
                  style={{ height: 170 }}
                  className="rounded-2xl overflow-hidden mb-5 bg-slate-900 justify-center items-center"
                >
                  <Image
                    source={DASHBOARD_IMAGES.aimToSellBanner}
                    style={{ width: '100%', height: '100%', position: 'absolute' }}
                    resizeMode="cover"
                  />
                  <View
                    style={{
                      backgroundColor: 'rgba(15, 23, 42, 0.25)',
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                    }}
                  />
                  <Text className="text-white text-2xl font-extrabold italic tracking-tight text-center px-4">
                    Aim to Sell More
                  </Text>
                </View>
              ) : (
                <View
                  style={{ height: 184 }}
                  className="rounded-2xl overflow-hidden mb-5 bg-amber-300"
                >
                  <Image
                    source={DASHBOARD_IMAGES.customerCapsulesBanner}
                    style={{ width: '100%', height: '100%', position: 'absolute' }}
                    resizeMode="cover"
                  />
                  <View className="p-5">
                    <Text className="text-white text-2xl font-extrabold italic">
                      Sync Pharma
                    </Text>
                    <Text className="text-slate-900 text-xs font-medium mt-1 max-w-[60%]">
                      All kind of medicine available near you
                    </Text>
                  </View>
                </View>
              )}

              {/* Role-Specific Grid */}
              {children}
            </View>
          )}

          {activeTab === 'cart' && (
          <View className="px-4 pt-1">
            <Text
              style={{ color: textPrimary }}
              className="text-lg font-bold mb-3"
            >
              Order & Billing History
            </Text>
            {recentBills.length === 0 ? (
              <View className="bg-white rounded-2xl p-6 items-center border border-slate-200">
                <Ionicons name="cart-outline" size={36} color="#94a3b8" />
                <Text className="text-sm font-semibold text-slate-700 mt-2">
                  No orders or bills yet
                </Text>
                <Text className="text-xs text-slate-500 mt-1 text-center">
                  Create a bill or place an order to see it listed here.
                </Text>
              </View>
            ) : (
              recentBills.map((b) => (
                <View
                  key={b.id}
                  style={{
                    borderColor: isCream ? '#e6d3be' : '#86efac',
                    borderWidth: 1,
                  }}
                  className="bg-white rounded-2xl p-4 mb-3 flex-row justify-between items-center"
                >
                  <View>
                    <Text className="text-sm font-bold text-slate-900">
                      {b.billNumber}
                    </Text>
                    <Text className="text-xs text-slate-500 mt-0.5">
                      {b.paymentMethod} • {b.billStatus}
                    </Text>
                    <Text className="text-[11px] text-slate-400 mt-0.5">
                      Sync: {b.syncStatus}
                    </Text>
                  </View>
                  <Text
                    style={{ color: primaryColor }}
                    className="text-base font-bold"
                  >
                    ৳{Number(b.totalAmount || 0).toFixed(2)}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'settings' && (
          <View className="px-4 pt-1">
            <Text
              style={{ color: textPrimary }}
              className="text-lg font-bold mb-3"
            >
              Account & Store Settings
            </Text>

            <View className="bg-white rounded-2xl p-5 border border-slate-200 mb-4">
              <Text className="text-xs font-bold text-slate-400 uppercase mb-3">
                Profile Details
              </Text>
              <View className="py-1.5 flex-row justify-between">
                <Text className="text-xs text-slate-500">Full Name</Text>
                <Text className="text-xs font-bold text-slate-900">
                  {session?.fullName || 'N/A'}
                </Text>
              </View>
              <View className="py-1.5 flex-row justify-between">
                <Text className="text-xs text-slate-500">Role / Designation</Text>
                <Text
                  style={{ color: primaryColor }}
                  className="text-xs font-bold"
                >
                  {roleLabel || session?.designation || 'Customer'}
                </Text>
              </View>
              <View className="py-1.5 flex-row justify-between">
                <Text className="text-xs text-slate-500">Phone</Text>
                <Text className="text-xs font-semibold text-slate-800">
                  {session?.phone || 'N/A'}
                </Text>
              </View>
              {session?.pharmacyName && (
                <View className="py-1.5 flex-row justify-between">
                  <Text className="text-xs text-slate-500">Pharmacy</Text>
                  <Text className="text-xs font-semibold text-slate-800">
                    {session.pharmacyName}
                  </Text>
                </View>
              )}
              {session?.pharmacyId && (
                <View className="py-1.5 flex-row justify-between">
                  <Text className="text-xs text-slate-500">Store ID</Text>
                  <Text className="text-xs font-mono font-bold text-slate-900">
                    {session.pharmacyId}
                  </Text>
                </View>
              )}
            </View>

            {/* Sync Engine Card */}
            <View className="bg-white rounded-2xl p-5 border border-slate-200 mb-4">
              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-xs font-bold text-slate-700">
                  MySQL Sync Engine Status
                </Text>
                <Text
                  style={{ color: primaryColor }}
                  className="text-xs font-bold"
                >
                  {syncState}
                </Text>
              </View>

              <Text className="text-[11px] text-slate-500 mb-2" numberOfLines={2}>
                Server: {syncEngine.getApiUrl()}
              </Text>

              {syncMessage ? (
                <Text
                  style={{
                    color: syncState === 'ERROR' ? '#dc2626' : '#64748b',
                  }}
                  className="text-[11px] mb-3"
                >
                  {syncMessage}
                </Text>
              ) : null}

              {editingApiUrl ? (
                <View className="mb-3">
                  <TextInput
                    value={apiUrlInput}
                    onChangeText={setApiUrlInput}
                    placeholder="http://192.168.0.105:4000/api"
                    placeholderTextColor="#94a3b8"
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 mb-2"
                  />
                  <View className="flex-row gap-2">
                    <Pressable
                      onPress={async () => {
                        const updated = await syncEngine.setCustomApiUrl(apiUrlInput);
                        setApiUrlInput(updated);
                        setEditingApiUrl(false);
                        syncEngine.run();
                      }}
                      style={{ backgroundColor: primaryColor }}
                      className="flex-1 py-2 rounded-lg items-center"
                    >
                      <Text className="text-white text-xs font-bold">Save & Sync</Text>
                    </Pressable>
                    <Pressable
                      onPress={async () => {
                        const reset = await syncEngine.setCustomApiUrl(null);
                        setApiUrlInput(reset);
                        setEditingApiUrl(false);
                      }}
                      className="bg-slate-100 px-3 py-2 rounded-lg items-center"
                    >
                      <Text className="text-slate-700 text-xs font-bold">Auto</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => setEditingApiUrl(true)}
                  className="mb-3 self-start"
                >
                  <Text style={{ color: primaryColor }} className="text-[11px] font-bold">
                    Change Server URL
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => syncEngine.run()}
                disabled={syncState === 'SYNCING'}
                style={{ backgroundColor: primaryColor }}
                className="py-3 rounded-xl items-center justify-center"
              >
                {syncState === 'SYNCING' ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-white text-xs font-bold">
                    Sync Data Now
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Clear Local Cache */}
            {onClearCache && (
              <Pressable
                onPress={() => {
                  Alert.alert(
                    'Clear Local Cache',
                    'Remove locally cached synced data from this device? Pending offline changes will be kept.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Clear Cache',
                        style: 'destructive',
                        onPress: async () => {
                          await onClearCache();
                          Alert.alert('Cache Cleared', 'Local cached data has been removed.');
                        },
                      },
                    ]
                  );
                }}
                className="bg-amber-50 border border-amber-200 py-3.5 rounded-xl items-center justify-center mb-3"
              >
                <Text className="text-amber-800 text-sm font-bold">
                  Clear Cached Data
                </Text>
              </Pressable>
            )}

            {/* Sign Out */}
            <Pressable
              onPress={logout}
              className="bg-red-50 border border-red-200 py-3.5 rounded-xl items-center justify-center"
            >
              <Text className="text-red-700 text-sm font-bold">Sign Out</Text>
            </Pressable>
          </View>
        )}
        </ScrollView>
      )}

      {/* Bottom 4-Icon Navigation Bar */}
      <View
        style={{
          backgroundColor: navBg,
          borderTopColor: navBorder,
          borderTopWidth: 1,
        }}
        className="flex-row items-center justify-around py-2.5 px-2"
      >
        {(
          [
            { key: 'home', icon: 'home-outline', activeIcon: 'home' },
            { key: 'search', icon: 'search-outline', activeIcon: 'search' },
            { key: 'cart', icon: 'cart-outline', activeIcon: 'cart' },
            { key: 'settings', icon: 'settings-outline', activeIcon: 'settings' },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              hitSlop={10}
              onPress={() => onTabChange(tab.key)}
              className="px-4 py-1 items-center justify-center"
            >
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={26}
                color={isActive ? primaryColor : '#64748b'}
              />
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

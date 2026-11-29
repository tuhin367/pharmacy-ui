import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { ReportType } from '@/features/reports/reportService';

interface ReportMenuItem {
  type: ReportType;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentBg: string;
  accentColor: string;
}

const REPORT_LIST: ReportMenuItem[] = [
  {
    type: 'monthly-sales',
    title: '1. Monthly Sales',
    subtitle: 'Revenue, discounts, payment breakdown, and invoice history by date range',
    icon: 'cash-outline',
    accentBg: '#d1fae5',
    accentColor: '#047857',
  },
  {
    type: 'stock',
    title: '2. Stock Report',
    subtitle: 'Available quantities, stock valuation, low-stock and out-of-stock batches',
    icon: 'cube-outline',
    accentBg: '#e0f2fe',
    accentColor: '#0369a1',
  },
  {
    type: 'demanding',
    title: '3. Demanding Medicine',
    subtitle: 'Top demanded medicines comparing current vs previous month sales',
    icon: 'trending-up-outline',
    accentBg: '#fef3c7',
    accentColor: '#b45309',
  },
  {
    type: 'expiry',
    title: '4. Expire Products',
    subtitle: 'Expired and near-expiry medicine batches within selected dates',
    icon: 'alert-circle-outline',
    accentBg: '#fee2e2',
    accentColor: '#b91c1c',
  },
];

export default function ReportsListScreen() {
  const { session } = useAuth();
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    NetInfo.fetch().then((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    const unsub = NetInfo.addEventListener((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    return () => unsub();
  }, []);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#ebfdf6' }}>
      {/* Top Bar */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 mr-2">
          <Pressable
            hitSlop={8}
            onPress={() => router.back()}
            style={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderWidth: 1 }}
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
          >
            <Ionicons name="arrow-back" size={20} color="#0f172a" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-bold text-slate-900">Reports</Text>
            <View className="flex-row items-center">
              <Text className="text-xs text-slate-600 mr-2" numberOfLines={1}>
                {session?.pharmacyName || 'Pharmacy Analytics'}
              </Text>
              <View
                style={{ backgroundColor: isOnline ? '#d1fae5' : '#fef3c7' }}
                className="px-2 py-0.5 rounded-full"
              >
                <Text
                  style={{ color: isOnline ? '#065f46' : '#92400e' }}
                  className="text-[10px] font-bold"
                >
                  {isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      <ScrollView className="flex-1 px-4" contentContainerStyle={{ paddingBottom: 28 }}>
        <View className="bg-emerald-900 rounded-2xl p-4 mb-4">
          <Text className="text-xs font-semibold text-emerald-200 uppercase tracking-wider">
            Store Reports
          </Text>
          <Text className="text-base font-bold text-white mt-1">
            Select a report to filter by Start & End Date
          </Text>
          <Text className="text-[11px] text-emerald-100 mt-1">
            Works online with server analytics and offline from local SQLite records.
          </Text>
        </View>

        {REPORT_LIST.map((item) => (
          <Pressable
            key={item.type}
            onPress={() => router.push(`/reports/${item.type}` as any)}
            style={({ pressed }) => ({
              borderColor: '#86efac',
              borderWidth: 1.2,
              opacity: pressed ? 0.85 : 1,
            })}
            className="bg-white rounded-2xl p-4 mb-3 flex-row items-center"
          >
            <View
              style={{ backgroundColor: item.accentBg }}
              className="w-12 h-12 rounded-2xl items-center justify-center mr-3.5"
            >
              <Ionicons name={item.icon} size={24} color={item.accentColor} />
            </View>

            <View className="flex-1 mr-2">
              <Text className="text-sm font-bold text-slate-900">{item.title}</Text>
              <Text className="text-xs text-slate-500 mt-0.5 leading-snug">
                {item.subtitle}
              </Text>
            </View>

            <Ionicons name="chevron-forward" size={20} color="#64748b" />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

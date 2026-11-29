import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import {
  DemandingMedicineReportData,
  ExpiryReportData,
  formatIsoDate,
  getDefaultReportDateRange,
  getDemandingMedicineReport,
  getExpiryReport,
  getMonthlySalesReport,
  getStockReport,
  MonthlySalesReportData,
  ReportPreset,
  ReportType,
  StockReportData,
} from '@/features/reports/reportService';

const REPORT_TITLES: Record<ReportType, string> = {
  'monthly-sales': 'Monthly Sales Report',
  stock: 'Stock Report',
  demanding: 'Demanding Medicine Report',
  expiry: 'Expire Products Report',
};

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export default function ReportDetailScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ type?: string }>();
  const rawType = String(params.type || 'monthly-sales');
  const reportType: ReportType =
    rawType === 'stock' || rawType === 'demanding' || rawType === 'expiry'
      ? rawType
      : 'monthly-sales';

  const defaults = getDefaultReportDateRange(reportType);
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [endDate, setEndDate] = useState(defaults.endDate);
  const [activePreset, setActivePreset] = useState<ReportPreset | undefined>(defaults.preset);
  const [dateError, setDateError] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState(true);
  const [loading, setLoading] = useState(true);

  const [salesData, setSalesData] = useState<MonthlySalesReportData | null>(null);
  const [stockData, setStockData] = useState<StockReportData | null>(null);
  const [demandingData, setDemandingData] = useState<DemandingMedicineReportData | null>(null);
  const [expiryData, setExpiryData] = useState<ExpiryReportData | null>(null);

  const pharmacyId = session?.pharmacyId || '';

  useEffect(() => {
    NetInfo.fetch().then((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    const unsub = NetInfo.addEventListener((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    return () => unsub();
  }, []);

  const loadReport = useCallback(
    async (sDate: string, eDate: string, preset?: ReportPreset) => {
      const cleanStart = sDate.trim();
      const cleanEnd = eDate.trim();

      if (!isValidIsoDate(cleanStart) || !isValidIsoDate(cleanEnd)) {
        setDateError('Please enter both Start and End dates in YYYY-MM-DD format.');
        return;
      }
      if (cleanStart > cleanEnd) {
        setDateError('Start date cannot be after End date.');
        return;
      }

      setDateError(null);
      try {
        setLoading(true);
        if (reportType === 'monthly-sales') {
          const data = await getMonthlySalesReport(pharmacyId, cleanStart, cleanEnd, preset);
          setSalesData(data);
        } else if (reportType === 'stock') {
          const data = await getStockReport(pharmacyId, cleanStart, cleanEnd, preset);
          setStockData(data);
        } else if (reportType === 'demanding') {
          const data = await getDemandingMedicineReport(
            pharmacyId,
            cleanStart,
            cleanEnd,
            preset
          );
          setDemandingData(data);
        } else {
          const data = await getExpiryReport(pharmacyId, cleanStart, cleanEnd, preset);
          setExpiryData(data);
        }
      } finally {
        setLoading(false);
      }
    },
    [pharmacyId, reportType]
  );

  useEffect(() => {
    loadReport(defaults.startDate, defaults.endDate, defaults.preset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, pharmacyId]);

  const applyPreset = (preset: ReportPreset) => {
    const now = new Date();
    let s = defaults.startDate;
    let e = defaults.endDate;

    if (preset === 'this_month') {
      s = formatIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
      e = formatIsoDate(now);
    } else if (preset === 'last_month') {
      s = formatIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      e = formatIsoDate(new Date(now.getFullYear(), now.getMonth(), 0));
    } else if (preset === 'last_90_days') {
      const d = new Date(now);
      d.setDate(d.getDate() - 90);
      s = formatIsoDate(d);
      e = formatIsoDate(now);
    } else if (preset === 'next_90_days') {
      const end = new Date(now);
      end.setDate(end.getDate() + 90);
      s = formatIsoDate(now);
      e = formatIsoDate(end);
    } else if (preset === 'all_time' || preset === 'all_batches') {
      s = '2020-01-01';
      e = '2035-12-31';
    }

    setStartDate(s);
    setEndDate(e);
    setActivePreset(preset);
    loadReport(s, e, preset);
  };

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
            <Text className="text-base font-bold text-slate-900" numberOfLines={1}>
              {REPORT_TITLES[reportType]}
            </Text>
            <Text className="text-[11px] text-slate-600" numberOfLines={1}>
              {startDate} to {endDate}
            </Text>
          </View>
        </View>

        <View
          style={{ backgroundColor: isOnline ? '#d1fae5' : '#fef3c7' }}
          className="px-2.5 py-1 rounded-full"
        >
          <Text
            style={{ color: isOnline ? '#065f46' : '#92400e' }}
            className="text-[10px] font-bold"
          >
            {isOnline ? 'Online' : 'Offline'}
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Date Range Selection Card */}
        <View
          style={{ borderColor: '#86efac', borderWidth: 1.2 }}
          className="bg-white rounded-2xl p-4 mb-4"
        >
          <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2.5">
            Select Date Range
          </Text>

          <View className="flex-row mb-2.5">
            <View className="flex-1 mr-2">
              <Text className="text-[11px] font-semibold text-slate-600 mb-1">
                Start Date
              </Text>
              <TextInput
                value={startDate}
                onChangeText={(val) => {
                  setStartDate(val);
                  setActivePreset(undefined);
                }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#94a3b8"
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900"
              />
            </View>
            <View className="flex-1">
              <Text className="text-[11px] font-semibold text-slate-600 mb-1">
                End Date
              </Text>
              <TextInput
                value={endDate}
                onChangeText={(val) => {
                  setEndDate(val);
                  setActivePreset(undefined);
                }}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#94a3b8"
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900"
              />
            </View>
          </View>

          {/* Quick Date Presets */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
            {(reportType === 'expiry'
              ? ([
                  { key: 'next_90_days', label: 'Next 90 Days' },
                  { key: 'this_month', label: 'This Month' },
                  { key: 'last_month', label: 'Last Month' },
                  { key: 'all_batches', label: 'All Batches' },
                ] as const)
              : ([
                  { key: 'this_month', label: 'This Month' },
                  { key: 'last_month', label: 'Last Month' },
                  { key: 'last_90_days', label: 'Last 90 Days' },
                  { key: 'all_time', label: 'All Time' },
                ] as const)
            ).map((chip) => {
              const selected = activePreset === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  onPress={() => applyPreset(chip.key)}
                  style={{
                    backgroundColor: selected ? '#00a86b' : '#ecfdf5',
                    borderColor: selected ? '#00a86b' : '#a7f3d0',
                    borderWidth: 1,
                  }}
                  className="px-3 py-1 rounded-full mr-2"
                >
                  <Text
                    style={{ color: selected ? '#ffffff' : '#065f46' }}
                    className="text-[11px] font-semibold"
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {dateError && (
            <Text className="text-xs font-semibold text-red-600 mb-2">
              ⚠️ {dateError}
            </Text>
          )}

          <Pressable
            onPress={() => loadReport(startDate, endDate, activePreset)}
            style={{ backgroundColor: '#00a86b' }}
            className="py-2.5 rounded-xl items-center justify-center flex-row"
          >
            <Ionicons name="bar-chart-outline" size={16} color="#ffffff" />
            <Text className="text-white text-xs font-bold ml-1.5">Show Report</Text>
          </Pressable>
        </View>

        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator size="large" color="#00a86b" />
            <Text className="text-xs text-slate-500 mt-2">Generating report...</Text>
          </View>
        ) : (
          <>
            {/* 1. MONTHLY SALES REPORT */}
            {reportType === 'monthly-sales' && salesData && (
              <View>
                <View className="flex-row mb-2.5">
                  <View className="flex-1 bg-emerald-900 rounded-2xl p-4 mr-2">
                    <Text className="text-[11px] text-emerald-200">Total Sales</Text>
                    <Text className="text-xl font-extrabold text-white mt-1">
                      ৳{salesData.totalRevenue.toFixed(2)}
                    </Text>
                  </View>
                  <View className="flex-1 bg-white border border-emerald-200 rounded-2xl p-4">
                    <Text className="text-[11px] text-slate-500">Total Invoices</Text>
                    <Text className="text-xl font-extrabold text-slate-900 mt-1">
                      {salesData.totalBills}
                    </Text>
                  </View>
                </View>

                <View className="flex-row mb-4">
                  <View className="flex-1 bg-white border border-slate-200 rounded-2xl p-3.5 mr-2">
                    <Text className="text-[11px] text-slate-500">Avg. Bill Value</Text>
                    <Text className="text-base font-bold text-slate-900 mt-0.5">
                      ৳{salesData.averageBillValue.toFixed(2)}
                    </Text>
                  </View>
                  <View className="flex-1 bg-white border border-slate-200 rounded-2xl p-3.5">
                    <Text className="text-[11px] text-slate-500">Total Discount</Text>
                    <Text className="text-base font-bold text-rose-600 mt-0.5">
                      ৳{salesData.totalDiscount.toFixed(2)}
                    </Text>
                  </View>
                </View>

                {salesData.paymentBreakdown.length > 0 && (
                  <View className="bg-white border border-slate-200 rounded-2xl p-3.5 mb-4">
                    <Text className="text-xs font-bold text-slate-700 mb-2">
                      Payment Method Breakdown
                    </Text>
                    {salesData.paymentBreakdown.map((pm) => (
                      <View
                        key={pm.method}
                        className="py-1.5 border-b border-slate-100 flex-row justify-between"
                      >
                        <Text className="text-xs text-slate-600">
                          {pm.method} ({pm.count} bills)
                        </Text>
                        <Text className="text-xs font-bold text-emerald-700">
                          ৳{pm.amount.toFixed(2)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
                  Invoices ({salesData.bills.length})
                </Text>

                {salesData.bills.length === 0 ? (
                  <View className="bg-white border border-slate-200 rounded-2xl p-6 items-center">
                    <Text className="text-xs text-slate-500">
                      No sales invoices found in this date range.
                    </Text>
                  </View>
                ) : (
                  salesData.bills.map((b) => (
                    <View
                      key={b.id}
                      style={{ borderColor: '#86efac', borderWidth: 1 }}
                      className="bg-white rounded-2xl p-3.5 mb-2.5 flex-row justify-between items-center"
                    >
                      <View className="flex-1 mr-2">
                        <Text className="text-xs font-bold text-slate-900">
                          {b.billNumber}
                        </Text>
                        <Text className="text-[11px] text-slate-500 mt-0.5">
                          {formatIsoDate(new Date(b.billDate))} • {b.paymentMethod} •{' '}
                          {b.itemCount} items
                        </Text>
                      </View>
                      <View className="items-end">
                        <Text className="text-sm font-extrabold text-emerald-700">
                          ৳{b.totalAmount.toFixed(2)}
                        </Text>
                        {b.discount > 0 && (
                          <Text className="text-[10px] text-rose-600">
                            Disc: ৳{b.discount.toFixed(2)}
                          </Text>
                        )}
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            {/* 2. STOCK REPORT */}
            {reportType === 'stock' && stockData && (
              <View>
                <View className="flex-row mb-2.5">
                  <View className="flex-1 bg-sky-900 rounded-2xl p-4 mr-2">
                    <Text className="text-[11px] text-sky-200">Total Retail Value</Text>
                    <Text className="text-lg font-extrabold text-white mt-1">
                      ৳{stockData.totalRetailValue.toFixed(2)}
                    </Text>
                  </View>
                  <View className="flex-1 bg-white border border-sky-200 rounded-2xl p-4">
                    <Text className="text-[11px] text-slate-500">Total Units / SKUs</Text>
                    <Text className="text-lg font-extrabold text-slate-900 mt-1">
                      {stockData.totalUnits} ({stockData.totalSkus})
                    </Text>
                  </View>
                </View>

                <View className="flex-row mb-4">
                  <View className="flex-1 bg-yellow-50 border border-yellow-300 rounded-2xl p-3 mr-2">
                    <Text className="text-[11px] text-yellow-800">Low Stock (≤5)</Text>
                    <Text className="text-base font-bold text-yellow-900 mt-0.5">
                      {stockData.lowStockCount}
                    </Text>
                  </View>
                  <View className="flex-1 bg-red-50 border border-red-300 rounded-2xl p-3">
                    <Text className="text-[11px] text-red-700">Out of Stock (0)</Text>
                    <Text className="text-base font-bold text-red-900 mt-0.5">
                      {stockData.outOfStockCount}
                    </Text>
                  </View>
                </View>

                <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
                  Stock Batches ({stockData.items.length})
                </Text>

                {stockData.items.length === 0 ? (
                  <View className="bg-white border border-slate-200 rounded-2xl p-6 items-center">
                    <Text className="text-xs text-slate-500">
                      No stock records updated in this date range.
                    </Text>
                  </View>
                ) : (
                  stockData.items.map((item) => {
                    const isOut = item.quantityAvailable <= 0;
                    const isLow = item.quantityAvailable > 0 && item.quantityAvailable <= 5;
                    const bg = isOut ? '#fecaca' : isLow ? '#fef08a' : '#ffffff';
                    const border = isOut ? '#ef4444' : isLow ? '#eab308' : '#86efac';

                    return (
                      <View
                        key={item.batchId}
                        style={{ backgroundColor: bg, borderColor: border, borderWidth: 1.2 }}
                        className="rounded-2xl p-3.5 mb-2.5 flex-row justify-between items-center"
                      >
                        <View className="flex-1 mr-2">
                          <Text className="text-xs font-bold text-slate-900">
                            {item.brandName} {item.strength ? `(${item.strength})` : ''}
                          </Text>
                          <Text className="text-[11px] text-slate-700 mt-0.5">
                            Batch {item.batchNumber || '-'} • Exp {item.expiryDate || '-'}
                          </Text>
                          <Text className="text-[10px] text-slate-600 mt-0.5">
                            Updated {item.updatedDate} • ৳{item.sellingPrice.toFixed(2)}/unit
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text className="text-sm font-extrabold text-slate-900">
                            Qty: {item.quantityAvailable}
                          </Text>
                          <Text className="text-[11px] font-semibold text-slate-700">
                            ৳{item.retailValue.toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {/* 3. DEMANDING MEDICINE REPORT (Current vs Previous Month) */}
            {reportType === 'demanding' && demandingData && (
              <View>
                <View className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 mb-3">
                  <Text className="text-xs font-bold text-amber-900">
                    Comparing Current ({demandingData.startDate} → {demandingData.endDate}) vs
                    Previous ({demandingData.prevStartDate} → {demandingData.prevEndDate})
                  </Text>
                </View>

                <View className="flex-row mb-4">
                  <View className="flex-1 bg-emerald-900 rounded-2xl p-4 mr-2">
                    <Text className="text-[11px] text-emerald-200">Current Sold Units</Text>
                    <Text className="text-xl font-extrabold text-white mt-1">
                      {demandingData.totalCurrentUnits}
                    </Text>
                  </View>
                  <View className="flex-1 bg-white border border-slate-200 rounded-2xl p-4">
                    <Text className="text-[11px] text-slate-500">Previous Sold Units</Text>
                    <Text className="text-xl font-extrabold text-slate-900 mt-1">
                      {demandingData.totalPreviousUnits}
                    </Text>
                  </View>
                </View>

                <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
                  Top Demanded Medicines ({demandingData.items.length})
                </Text>

                {demandingData.items.length === 0 ? (
                  <View className="bg-white border border-slate-200 rounded-2xl p-6 items-center">
                    <Text className="text-xs text-slate-500">
                      No medicine sales recorded for current or previous period.
                    </Text>
                  </View>
                ) : (
                  demandingData.items.map((item, idx) => {
                    const isGrowing =
                      item.trendBadge === 'New Demand' ||
                      item.trendBadge === 'Rising' ||
                      (item.growthPercent === null
                        ? item.currentQty > 0
                        : item.growthPercent >= 0);
                    const badgeLabel =
                      item.growthPercent === null
                        ? item.trendBadge || 'New Demand'
                        : `${item.trendBadge || (item.growthPercent >= 0 ? 'Rising' : 'Declining')} (${
                            item.growthPercent >= 0 ? '+' : ''
                          }${item.growthPercent}%)`;

                    return (
                      <View
                        key={item.medId}
                        style={{ borderColor: '#86efac', borderWidth: 1.2 }}
                        className="bg-white rounded-2xl p-3.5 mb-2.5"
                      >
                        <View className="flex-row justify-between items-start">
                          <View className="flex-1 mr-2">
                            <Text className="text-xs font-bold text-slate-900">
                              #{idx + 1} {item.brandName}{' '}
                              {item.strength ? `(${item.strength})` : ''}
                            </Text>
                            <Text className="text-[11px] text-slate-500 mt-0.5">
                              {item.genericName} • Stock left: {item.remainingStock}
                            </Text>
                          </View>

                          <View
                            style={{
                              backgroundColor: isGrowing ? '#dcfce7' : '#fee2e2',
                            }}
                            className="px-2.5 py-0.5 rounded-full"
                          >
                            <Text
                              style={{ color: isGrowing ? '#15803d' : '#b91c1c' }}
                              className="text-[10px] font-bold"
                            >
                              {badgeLabel}
                            </Text>
                          </View>
                        </View>

                        <View className="flex-row mt-2.5 pt-2 border-t border-slate-100 justify-between">
                          <Text className="text-[11px] font-semibold text-emerald-700">
                            Current: {item.currentQty} (৳{item.currentRevenue.toFixed(0)})
                          </Text>
                          <Text className="text-[11px] font-medium text-slate-500">
                            Previous: {item.previousQty} (৳{item.previousRevenue.toFixed(0)})
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {/* 4. EXPIRE PRODUCTS REPORT */}
            {reportType === 'expiry' && expiryData && (
              <View>
                <View className="flex-row mb-2.5">
                  <View className="flex-1 bg-red-600 rounded-2xl p-4 mr-2">
                    <Text className="text-[11px] text-red-100">Already Expired</Text>
                    <Text className="text-xl font-extrabold text-white mt-1">
                      {expiryData.expiredCount}
                    </Text>
                  </View>
                  <View className="flex-1 bg-amber-100 border border-amber-300 rounded-2xl p-4">
                    <Text className="text-[11px] text-amber-800">Expiring ≤30d</Text>
                    <Text className="text-xl font-extrabold text-amber-950 mt-1">
                      {expiryData.expiringSoonCount}
                    </Text>
                  </View>
                </View>

                <View className="bg-white border border-slate-200 rounded-2xl p-3.5 mb-4 flex-row justify-between items-center">
                  <Text className="text-xs font-semibold text-slate-600">
                    At-Risk Stock Cost ({expiryData.totalBatches} batches)
                  </Text>
                  <Text className="text-sm font-extrabold text-red-700">
                    ৳{expiryData.atRiskValue.toFixed(2)}
                  </Text>
                </View>

                <Text className="text-xs font-bold text-emerald-900 uppercase tracking-wider mb-2">
                  Expiring Batches ({expiryData.items.length})
                </Text>

                {expiryData.items.length === 0 ? (
                  <View className="bg-white border border-slate-200 rounded-2xl p-6 items-center">
                    <Text className="text-xs text-slate-500">
                      No products expiring within {expiryData.startDate} to {expiryData.endDate}.
                    </Text>
                  </View>
                ) : (
                  expiryData.items.map((item) => {
                    const isExpired = item.status === 'Expired';
                    const isSoon = item.status === 'Expiring Soon';
                    const bg = isExpired ? '#fecaca' : isSoon ? '#fef08a' : '#ffffff';
                    const border = isExpired ? '#ef4444' : isSoon ? '#eab308' : '#86efac';

                    return (
                      <View
                        key={item.batchId}
                        style={{ backgroundColor: bg, borderColor: border, borderWidth: 1.2 }}
                        className="rounded-2xl p-3.5 mb-2.5 flex-row justify-between items-center"
                      >
                        <View className="flex-1 mr-2">
                          <Text className="text-xs font-bold text-slate-900">
                            {item.brandName} {item.strength ? `(${item.strength})` : ''}
                          </Text>
                          <Text className="text-[11px] text-slate-700 mt-0.5">
                            Batch {item.batchNumber || '-'} • Qty: {item.quantityAvailable}
                          </Text>
                          <Text className="text-[10px] font-semibold text-slate-700 mt-0.5">
                            Exp: {item.expiryDate} (
                            {item.daysRemaining < 0
                              ? `${Math.abs(item.daysRemaining)}d ago`
                              : `${item.daysRemaining}d left`}
                            )
                          </Text>
                        </View>

                        <View className="items-end">
                          <View
                            style={{
                              backgroundColor: isExpired
                                ? '#dc2626'
                                : isSoon
                                  ? '#ca8a04'
                                  : '#16a34a',
                            }}
                            className="px-2.5 py-0.5 rounded-full mb-1"
                          >
                            <Text className="text-[10px] font-bold text-white">
                              {item.status}
                            </Text>
                          </View>
                          <Text className="text-[11px] font-bold text-slate-800">
                            ৳{item.atRiskValue.toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

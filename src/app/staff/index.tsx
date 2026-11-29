import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { pharmacyWorker } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';
import { useAuth } from '@/core/auth/authContext';
import { syncEngine } from '@/core/sync/syncEngine';
import {
  deleteStaffMember,
  fetchStaffDetails,
  fetchStaffForPharmacy,
  getMonthKey,
  getTodayDateString,
  markStaffAttendance,
  normalizeDateString,
  StaffDetailRecord,
  StaffRecord,
} from '@/features/staff/staffService';

type StaffViewMode = 'list' | 'attendance';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const base = new Date(`${normalizeDateString(isoDate)}T00:00:00`);
  base.setDate(base.getDate() + deltaDays);
  return base.toISOString().split('T')[0];
}

export default function StaffManagementScreen() {
  const { session } = useAuth();
  const [mode, setMode] = useState<StaffViewMode>('list');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [dateInputText, setDateInputText] = useState<string>(getTodayDateString());
  const [searchQuery, setSearchQuery] = useState('');

  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [monthlyAttendancePct, setMonthlyAttendancePct] = useState<number>(0);
  const [monthlySales, setMonthlySales] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [markingKey, setMarkingKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [selectedStaffDetail, setSelectedStaffDetail] = useState<StaffDetailRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [updatingRole, setUpdatingRole] = useState(false);

  const pharmacyId = session?.pharmacyId || '';
  const isOwner =
    (session?.role || '').toLowerCase().includes('owner') ||
    (session?.designation || '').toLowerCase().includes('owner');

  const loadStaff = useCallback(
    async (isRefresh = false, targetDate = selectedDate) => {
      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
        const res = await fetchStaffForPharmacy({
          pharmacyId,
          date: targetDate,
          includeOwner: false,
        });
        setStaff(res.staff);
        setMonthlyAttendancePct(res.monthlyAttendancePercentage);
        setMonthlySales(res.monthlySales);
        setIsOnline(!res.isOffline);

        if (res.isOffline) {
          setStatusNotice('Offline mode — showing locally cached staff & attendance');
        } else if (!res.fromServer && res.errorMessage) {
          setStatusNotice(`Local cache (${res.errorMessage})`);
        } else {
          setStatusNotice(null);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pharmacyId, selectedDate]
  );

  useFocusEffect(
    useCallback(() => {
      loadStaff(false, selectedDate);
    }, [loadStaff, selectedDate])
  );

  useEffect(() => {
    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        loadStaff(true, selectedDate);
      }
    });

    const unsubSync = syncEngine.subscribe((syncState) => {
      if (syncState === 'SUCCESS') {
        loadStaff(true, selectedDate);
      }
    });

    return () => {
      unsubNet();
      unsubSync();
    };
  }, [loadStaff, selectedDate]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter(
      (s) =>
        s.staffName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q)
    );
  }, [staff, searchQuery]);

  const applyNewDate = (rawDate: string) => {
    const normalized = normalizeDateString(rawDate);
    setSelectedDate(normalized);
    setDateInputText(normalized);
    loadStaff(true, normalized);
  };

  const handleMarkAttendance = async (
    member: StaffRecord,
    status: 'Attend' | 'Absent'
  ) => {
    try {
      setMarkingKey(`${member.id}-${status}`);
      const res = await markStaffAttendance({
        member,
        status,
        date: selectedDate,
      });
      if (!res.success) {
        Alert.alert('Attendance Error', res.message);
        return;
      }
      await loadStaff(true, selectedDate);
    } finally {
      setMarkingKey(null);
    }
  };

  const handleDeleteStaff = (member: StaffRecord) => {
    Alert.alert(
      'Delete Staff Member',
      `Remove "${member.staffName}" from currently working pharmacy staff?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingId(member.id);
              const res = await deleteStaffMember(member);
              if (!res.success) {
                Alert.alert('Delete Failed', res.message);
                return;
              }
              await loadStaff(true, selectedDate);
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  };

  const handleOpenDetails = async (member: StaffRecord) => {
    setSelectedStaffDetail({
      ...member,
      attendanceHistory: [],
    });
    try {
      setLoadingDetail(true);
      const detail = await fetchStaffDetails(member, getMonthKey(selectedDate));
      setSelectedStaffDetail(detail);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleDesignation = async (member: StaffDetailRecord) => {
    const isManager = member.designation.toLowerCase().includes('manager');
    const nextDesignation: 'Staff' | 'Manager' = isManager ? 'Staff' : 'Manager';
    const now = Date.now();
    try {
      setUpdatingRole(true);
      await db
        .update(pharmacyWorker)
        .set({
          designation: nextDesignation,
          updatedAt: now,
          syncStatus: 'PENDING',
        })
        .where(eq(pharmacyWorker.id, member.id));

      let synced = false;
      try {
        await apiClient.patch(
          `/api/workers/${member.workerId ?? member.id}/designation`,
          { designation: nextDesignation.toLowerCase() }
        );
        await db
          .update(pharmacyWorker)
          .set({ syncStatus: 'SYNCED' })
          .where(eq(pharmacyWorker.id, member.id));
        synced = true;
      } catch {
        // Keep PENDING locally
      }

      setSelectedStaffDetail((prev) =>
        prev ? { ...prev, designation: nextDesignation } : null
      );
      await loadStaff(true, selectedDate);
      Alert.alert(
        'Designation Updated',
        `${member.staffName} is now ${nextDesignation}.${synced ? ' Synced with server.' : ' Saved locally.'}`
      );
    } finally {
      setUpdatingRole(false);
    }
  };

  const activeMonthLabel = getMonthKey(selectedDate);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#ebfdf6' }}>
      {/* Top Bar with Mark Attendance Button */}
      <View className="px-4 pt-2 pb-3 flex-row items-center justify-between">
        <View className="flex-row items-center flex-1 mr-2">
          <Pressable
            hitSlop={8}
            onPress={() => router.back()}
            style={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderWidth: 1 }}
            className="w-10 h-10 rounded-full items-center justify-center mr-2.5"
          >
            <Ionicons name="arrow-back" size={20} color="#0f172a" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-bold text-slate-900" numberOfLines={1}>
              {mode === 'attendance' ? 'Mark Attendance' : 'Pharmacy Staff'}
            </Text>
            <View className="flex-row items-center">
              <Text className="text-xs text-slate-600 mr-2" numberOfLines={1}>
                {staff.length} active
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

        {/* Top Mark Attendance / Staff List Toggle Button */}
        <Pressable
          onPress={() => setMode((prev) => (prev === 'list' ? 'attendance' : 'list'))}
          style={{
            backgroundColor: mode === 'attendance' ? '#0f172a' : '#00a86b',
          }}
          className="px-3.5 py-2.5 rounded-xl flex-row items-center"
        >
          <Ionicons
            name={mode === 'attendance' ? 'people-outline' : 'calendar-outline'}
            size={16}
            color="#ffffff"
          />
          <Text className="text-white text-xs font-bold ml-1.5">
            {mode === 'attendance' ? 'Staff List' : 'Mark Attendance'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadStaff(true, selectedDate)}
            tintColor="#00a86b"
          />
        }
      >
        {/* Top Dark-Green Summary Card: Monthly Sales & Monthly Attendance */}
        <View
          style={{ backgroundColor: '#14532d' }}
          className="rounded-2xl p-4 mb-4 flex-row items-center justify-between"
        >
          <View className="flex-1 pr-3 border-r border-emerald-700/70">
            <Text className="text-[11px] font-semibold text-emerald-200">
              Monthly Sales ({activeMonthLabel})
            </Text>
            <Text className="text-2xl font-extrabold text-white mt-1">
              ৳{monthlySales.toFixed(2)}
            </Text>
          </View>

          <View className="flex-1 pl-3 flex-row items-center justify-between">
            <View>
              <Text className="text-[11px] font-semibold text-emerald-200">
                Monthly Attendance
              </Text>
              <Text className="text-2xl font-extrabold text-white mt-1">
                {monthlyAttendancePct}%
              </Text>
            </View>
            <Ionicons name="medkit-outline" size={26} color="#86efac" />
          </View>
        </View>

        {statusNotice && (
          <View className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 mb-3">
            <Text className="text-[11px] font-medium text-slate-600">
              {statusNotice}
            </Text>
          </View>
        )}

        {/* Mode Switch Tabs */}
        <View className="flex-row bg-white border border-emerald-200 rounded-xl p-1 mb-3">
          <Pressable
            onPress={() => setMode('list')}
            style={{
              backgroundColor: mode === 'list' ? '#00a86b' : 'transparent',
            }}
            className="flex-1 py-2 rounded-lg items-center"
          >
            <Text
              style={{ color: mode === 'list' ? '#ffffff' : '#334155' }}
              className="text-xs font-bold"
            >
              All Working Staff ({staff.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('attendance')}
            style={{
              backgroundColor: mode === 'attendance' ? '#00a86b' : 'transparent',
            }}
            className="flex-1 py-2 rounded-lg items-center"
          >
            <Text
              style={{ color: mode === 'attendance' ? '#ffffff' : '#334155' }}
              className="text-xs font-bold"
            >
              Mark Attendance
            </Text>
          </Pressable>
        </View>

        {mode === 'attendance' ? (
          /* ================= MARK ATTENDANCE VIEW (Matching Wireframe) ================= */
          <View>
            {/* Select Date Form */}
            <View className="mb-3">
              <Text className="text-xs font-bold text-emerald-800 mb-1">Date</Text>
              <View
                style={{ borderColor: '#16a34a', borderWidth: 1.5 }}
                className="bg-white rounded-xl px-3 py-2 flex-row items-center"
              >
                <Pressable
                  hitSlop={8}
                  onPress={() => applyNewDate(shiftIsoDate(selectedDate, -1))}
                  className="p-1.5 bg-emerald-50 rounded-lg mr-2"
                >
                  <Ionicons name="chevron-back" size={16} color="#047857" />
                </Pressable>

                <TextInput
                  value={dateInputText}
                  onChangeText={setDateInputText}
                  onBlur={() => applyNewDate(dateInputText)}
                  onSubmitEditing={() => applyNewDate(dateInputText)}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#94a3b8"
                  className="flex-1 text-sm font-semibold text-slate-900"
                />

                <Pressable
                  hitSlop={8}
                  onPress={() => applyNewDate(shiftIsoDate(selectedDate, 1))}
                  className="p-1.5 bg-emerald-50 rounded-lg mr-2"
                >
                  <Ionicons name="chevron-forward" size={16} color="#047857" />
                </Pressable>

                <Pressable
                  onPress={() => applyNewDate(getTodayDateString())}
                  className="bg-slate-100 border border-slate-300 px-2.5 py-1.5 rounded-lg flex-row items-center"
                >
                  <Ionicons name="calendar-outline" size={15} color="#0f172a" />
                  <Text className="text-[11px] font-bold text-slate-800 ml-1">
                    Today
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Green Table Header Bar */}
            <View
              style={{ backgroundColor: '#16a34a' }}
              className="rounded-xl px-3.5 py-2.5 mb-2.5 flex-row items-center"
            >
              <Text className="flex-[1.6] text-xs font-bold text-slate-950">
                Staff name
              </Text>
              <Text className="w-16 text-xs font-bold text-slate-950 text-center">
                Attend
              </Text>
              <Text className="w-16 text-xs font-bold text-slate-950 text-center">
                Absent
              </Text>
              <Text className="w-14 text-xs font-bold text-slate-950 text-center">
                Details
              </Text>
            </View>

            {loading ? (
              <View className="py-12 items-center">
                <ActivityIndicator size="large" color="#00a86b" />
              </View>
            ) : filteredStaff.length === 0 ? (
              <View
                style={{ borderColor: '#86efac', borderWidth: 1 }}
                className="bg-white rounded-2xl p-6 items-center"
              >
                <Ionicons name="people-outline" size={38} color="#00a86b" />
                <Text className="text-sm font-bold text-slate-900 mt-2">
                  No Working Staff Found
                </Text>
                <Text className="text-xs text-slate-500 text-center mt-1">
                  Active staff members in this pharmacy will appear here for attendance.
                </Text>
              </View>
            ) : (
              filteredStaff.map((member) => {
                const isAttended = member.attendanceStatus === 'Attend';
                const isAbsent = member.attendanceStatus === 'Absent';
                const rowBg = isAttended
                  ? '#dcfce7'
                  : isAbsent
                    ? '#fecaca'
                    : '#ffffff';
                const rowBorder = isAttended
                  ? '#4ade80'
                  : isAbsent
                    ? '#ef4444'
                    : '#86efac';

                const attendBusy = markingKey === `${member.id}-Attend`;
                const absentBusy = markingKey === `${member.id}-Absent`;

                return (
                  <View
                    key={member.id}
                    style={{
                      backgroundColor: rowBg,
                      borderColor: rowBorder,
                      borderWidth: 1.2,
                    }}
                    className="rounded-2xl px-3.5 py-3 mb-2.5 flex-row items-center"
                  >
                    <View className="flex-[1.6] pr-2">
                      <Text className="text-xs font-bold text-slate-900" numberOfLines={1}>
                        {member.staffName}
                      </Text>
                      <Text className="text-[10px] text-slate-600 mt-0.5" numberOfLines={1}>
                        {member.designation}
                      </Text>
                    </View>

                    {/* Attend Button */}
                    <Pressable
                      hitSlop={8}
                      disabled={attendBusy || absentBusy}
                      onPress={() => handleMarkAttendance(member, 'Attend')}
                      className="w-16 items-center justify-center"
                    >
                      {attendBusy ? (
                        <ActivityIndicator size="small" color="#16a34a" />
                      ) : (
                        <Ionicons
                          name={isAttended ? 'checkmark-circle' : 'checkmark-circle-outline'}
                          size={24}
                          color={isAttended ? '#15803d' : '#475569'}
                        />
                      )}
                    </Pressable>

                    {/* Absent Button */}
                    <Pressable
                      hitSlop={8}
                      disabled={attendBusy || absentBusy}
                      onPress={() => handleMarkAttendance(member, 'Absent')}
                      className="w-16 items-center justify-center"
                    >
                      {absentBusy ? (
                        <ActivityIndicator size="small" color="#dc2626" />
                      ) : (
                        <Ionicons
                          name={isAbsent ? 'close-circle' : 'close-circle-outline'}
                          size={24}
                          color={isAbsent ? '#dc2626' : '#0f172a'}
                        />
                      )}
                    </Pressable>

                    {/* Details (i) Button */}
                    <Pressable
                      hitSlop={8}
                      onPress={() => handleOpenDetails(member)}
                      className="w-14 items-center justify-center"
                    >
                      <Ionicons
                        name="information-circle-outline"
                        size={24}
                        color="#16a34a"
                      />
                    </Pressable>
                  </View>
                );
              })
            )}
          </View>
        ) : (
          /* ================= STAFF LIST VIEW (With Delete Button) ================= */
          <View>
            {/* Search Input */}
            <View
              style={{ borderColor: '#86efac', borderWidth: 1.2 }}
              className="bg-white rounded-xl px-3.5 py-2.5 flex-row items-center mb-3"
            >
              <Ionicons name="search-outline" size={18} color="#64748b" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search staff name, phone, designation..."
                placeholderTextColor="#94a3b8"
                className="flex-1 ml-2.5 text-sm text-slate-900"
              />
              {searchQuery.length > 0 && (
                <Pressable hitSlop={8} onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color="#94a3b8" />
                </Pressable>
              )}
            </View>

            {loading ? (
              <View className="py-14 items-center">
                <ActivityIndicator size="large" color="#00a86b" />
                <Text className="text-xs text-slate-500 mt-2">
                  Loading pharmacy staff...
                </Text>
              </View>
            ) : filteredStaff.length === 0 ? (
              <View
                style={{ borderColor: '#86efac', borderWidth: 1 }}
                className="bg-white rounded-2xl p-6 items-center"
              >
                <Ionicons name="people-outline" size={42} color="#00a86b" />
                <Text className="text-base font-bold text-slate-900 mt-3">
                  {searchQuery ? 'No Matching Staff' : 'No Working Staff Found'}
                </Text>
                <Text className="text-xs text-slate-500 text-center mt-1">
                  {searchQuery
                    ? `No staff member matches "${searchQuery}".`
                    : 'Staff registered to this store will appear here.'}
                </Text>
              </View>
            ) : (
              filteredStaff.map((member) => {
                const isOwnerRow = member.designation.toLowerCase().includes('owner');
                const isManager = member.designation.toLowerCase().includes('manager');
                const busyDeleting = deletingId === member.id;

                return (
                  <View
                    key={member.id}
                    style={{ borderColor: '#86efac', borderWidth: 1.2 }}
                    className="bg-white rounded-2xl p-4 mb-3"
                  >
                    <View className="flex-row justify-between items-start">
                      <View className="flex-1 mr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {member.staffName}
                        </Text>
                        <Text className="text-xs text-slate-500 mt-0.5">
                          {member.phone || 'No phone'} • Joined {member.joiningDate}
                        </Text>
                      </View>

                      <View className="flex-row items-center gap-2">
                        <Pressable
                          hitSlop={8}
                          onPress={() => handleOpenDetails(member)}
                          className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200"
                        >
                          <Ionicons
                            name="information-circle-outline"
                            size={18}
                            color="#047857"
                          />
                        </Pressable>

                        {!isOwnerRow && (
                          <Pressable
                            hitSlop={8}
                            disabled={busyDeleting}
                            onPress={() => handleDeleteStaff(member)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 flex-row items-center"
                          >
                            {busyDeleting ? (
                              <ActivityIndicator size="small" color="#dc2626" />
                            ) : (
                              <>
                                <Ionicons name="trash-outline" size={14} color="#dc2626" />
                                <Text className="text-[11px] font-bold text-red-700 ml-1">
                                  Delete
                                </Text>
                              </>
                            )}
                          </Pressable>
                        )}
                      </View>
                    </View>

                    <View className="flex-row flex-wrap items-center mt-2.5 gap-1.5">
                      <View
                        style={{
                          backgroundColor: isManager ? '#e0f2fe' : '#ecfdf5',
                        }}
                        className="px-2.5 py-0.5 rounded-full"
                      >
                        <Text
                          style={{ color: isManager ? '#0369a1' : '#047857' }}
                          className="text-[10px] font-bold"
                        >
                          {member.designation}
                        </Text>
                      </View>

                      {member.attendanceStatus && (
                        <View
                          style={{
                            backgroundColor:
                              member.attendanceStatus === 'Attend' ? '#dcfce7' : '#fee2e2',
                          }}
                          className="px-2.5 py-0.5 rounded-full"
                        >
                          <Text
                            style={{
                              color:
                                member.attendanceStatus === 'Attend' ? '#15803d' : '#b91c1c',
                            }}
                            className="text-[10px] font-bold"
                          >
                            {selectedDate}: {member.attendanceStatus}
                          </Text>
                        </View>
                      )}

                      {member.monthlyStats && (
                        <View className="bg-slate-100 px-2.5 py-0.5 rounded-full">
                          <Text className="text-[10px] font-semibold text-slate-700">
                            Month: {member.monthlyStats.percentage}% (
                            {member.monthlyStats.attendedDays}/{member.monthlyStats.totalDays})
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Staff Details Modal (for (i) icon) */}
      <Modal visible={Boolean(selectedStaffDetail)} transparent animationType="slide">
        <View
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
          className="flex-1 justify-end"
        >
          <View className="bg-white rounded-t-3xl p-5 max-h-[82%]">
            <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-3">
              <Text className="text-base font-bold text-slate-900">
                Staff Details
              </Text>
              <Pressable hitSlop={8} onPress={() => setSelectedStaffDetail(null)}>
                <Ionicons name="close-circle" size={26} color="#64748b" />
              </Pressable>
            </View>

            {loadingDetail && (
              <View className="py-2 flex-row items-center">
                <ActivityIndicator size="small" color="#00a86b" />
                <Text className="text-xs text-slate-500 ml-2">
                  Loading attendance history...
                </Text>
              </View>
            )}

            {selectedStaffDetail && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {[
                  { label: 'Name', value: selectedStaffDetail.staffName },
                  { label: 'Designation', value: selectedStaffDetail.designation },
                  { label: 'Phone', value: selectedStaffDetail.phone || 'N/A' },
                  { label: 'Email', value: selectedStaffDetail.email || 'N/A' },
                  { label: 'Joining Date', value: selectedStaffDetail.joiningDate },
                  {
                    label: `Monthly Attendance (${activeMonthLabel})`,
                    value: selectedStaffDetail.monthlyStats
                      ? `${selectedStaffDetail.monthlyStats.percentage}% (${selectedStaffDetail.monthlyStats.attendedDays} Attend / ${selectedStaffDetail.monthlyStats.absentDays} Absent)`
                      : 'N/A',
                  },
                ].map((row) => (
                  <View
                    key={row.label}
                    className="py-2 border-b border-slate-100 flex-row justify-between items-center"
                  >
                    <Text className="text-xs text-slate-500">{row.label}</Text>
                    <Text className="text-xs font-bold text-slate-900 max-w-[60%] text-right">
                      {row.value}
                    </Text>
                  </View>
                ))}

                {isOwner && !selectedStaffDetail.designation.toLowerCase().includes('owner') && (
                  <Pressable
                    onPress={() => handleToggleDesignation(selectedStaffDetail)}
                    disabled={updatingRole}
                    style={{ backgroundColor: '#00a86b' }}
                    className="mt-3 py-2.5 rounded-xl items-center"
                  >
                    {updatingRole ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text className="text-white text-xs font-bold">
                        {selectedStaffDetail.designation.toLowerCase().includes('manager')
                          ? 'Change Designation to Staff'
                          : 'Promote to Manager'}
                      </Text>
                    )}
                  </Pressable>
                )}

                <Text className="text-xs font-bold text-slate-700 mt-4 mb-2">
                  Attendance History
                </Text>
                {selectedStaffDetail.attendanceHistory.length === 0 ? (
                  <Text className="text-xs text-slate-400 py-2">
                    No attendance records found for this staff member yet.
                  </Text>
                ) : (
                  selectedStaffDetail.attendanceHistory.map((h, idx) => (
                    <View
                      key={`${h.date}-${idx}`}
                      className="py-2 border-b border-slate-100 flex-row justify-between items-center"
                    >
                      <Text className="text-xs font-medium text-slate-700">
                        {h.date}
                      </Text>
                      <View
                        style={{
                          backgroundColor:
                            h.status === 'Attend' ? '#dcfce7' : '#fee2e2',
                        }}
                        className="px-2.5 py-0.5 rounded-full"
                      >
                        <Text
                          style={{
                            color: h.status === 'Attend' ? '#15803d' : '#b91c1c',
                          }}
                          className="text-[10px] font-bold"
                        >
                          {h.status}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

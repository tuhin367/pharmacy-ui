import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { bill, pharmacyWorker, syncMeta, syncQueue, user } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';

export type AttendanceStatus = 'Attend' | 'Absent' | null;

export interface StaffMonthlyStats {
  attendedDays: number;
  absentDays: number;
  totalDays: number;
  percentage: number;
  monthlySales?: number;
}

export interface AttendanceHistoryItem {
  date: string;
  status: 'Attend' | 'Absent' | string;
  notes?: string;
}

export interface StaffRecord {
  id: string;
  workerId: number | null;
  userId: string;
  pharmacyId: string;
  staffName: string;
  phone: string;
  email: string;
  designation: string;
  employmentStatus: string;
  joiningDate: string;
  attendanceStatus: AttendanceStatus;
  monthlyStats?: StaffMonthlyStats;
  syncStatus: 'SYNCED' | 'PENDING' | 'FAILED';
  updatedAt: number;
}

export interface StaffDetailRecord extends StaffRecord {
  attendanceHistory: AttendanceHistoryItem[];
}

export interface FetchStaffResult {
  staff: StaffRecord[];
  monthlyAttendancePercentage: number;
  monthlySales: number;
  fromServer: boolean;
  isOffline: boolean;
  errorMessage?: string;
}

const STAFF_ATTENDANCE_CACHE_KEY = 'staff_attendance_v1';
const STAFF_HISTORY_CACHE_KEY = 'staff_history_v1';

export function getTodayDateString(): string {
  return new Date().toISOString().split('T')[0];
}

export function normalizeDateString(raw: string): string {
  const clean = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  // Support MM/DD/YYYY input
  const mdy = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const [, m, d, y] = mdy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return getTodayDateString();
}

export function getMonthKey(dateStr: string): string {
  const normalized = normalizeDateString(dateStr);
  return normalized.slice(0, 7); // YYYY-MM
}

async function getActivePharmacyId(): Promise<string> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, 'active_session'));
    if (rows[0]?.value) {
      const parsed = JSON.parse(rows[0].value);
      if (parsed.pharmacyId) return String(parsed.pharmacyId);
    }
  } catch {
    // Ignore parse error
  }
  return '';
}

async function loadAttendanceCache(): Promise<Record<string, 'Attend' | 'Absent'>> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, STAFF_ATTENDANCE_CACHE_KEY));
    if (rows[0]?.value) {
      return JSON.parse(rows[0].value);
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

async function saveAttendanceCache(
  map: Record<string, 'Attend' | 'Absent'>
): Promise<void> {
  await db
    .insert(syncMeta)
    .values({
      key: STAFF_ATTENDANCE_CACHE_KEY,
      value: JSON.stringify(map),
    })
    .onConflictDoUpdate({
      target: syncMeta.key,
      set: { value: JSON.stringify(map) },
    });
}

function attendanceKey(pharmacyId: string, date: string, workerKey: string): string {
  return `${pharmacyId}::${normalizeDateString(date)}::${workerKey}`;
}

function normalizeAttendanceStatus(raw: any): AttendanceStatus {
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return null;
  if (val.includes('attend') || val === 'present') return 'Attend';
  if (val.includes('absent')) return 'Absent';
  return null;
}

export async function getMonthlySalesTotal(
  pharmacyId: string,
  monthKey: string
): Promise<number> {
  const allBills = await db.select().from(bill);
  return allBills
    .filter((b) => {
      if (b.deletedAt) return false;
      if (pharmacyId && b.pharmacyId !== pharmacyId) return false;
      if (String(b.billStatus || '').toLowerCase() === 'cancelled') return false;
      const d = new Date(b.billDate);
      const billMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return billMonth === monthKey;
    })
    .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);
}

function computeLocalMonthlyStats(
  attendanceMap: Record<string, 'Attend' | 'Absent'>,
  pharmacyId: string,
  monthKey: string,
  workerKeys: string[]
): {
  perWorker: Map<string, StaffMonthlyStats>;
  overallPercentage: number;
} {
  const perWorker = new Map<string, StaffMonthlyStats>();
  let totalAttended = 0;
  let totalMarked = 0;

  for (const wk of workerKeys) {
    let attended = 0;
    let absent = 0;
    const prefix = `${pharmacyId}::${monthKey}`;

    for (const [key, status] of Object.entries(attendanceMap)) {
      if (key.startsWith(prefix) && key.endsWith(`::${wk}`)) {
        if (status === 'Attend') attended += 1;
        else if (status === 'Absent') absent += 1;
      }
    }

    const total = attended + absent;
    const pct = total > 0 ? Math.round((attended / total) * 100) : 0;
    perWorker.set(wk, {
      attendedDays: attended,
      absentDays: absent,
      totalDays: total,
      percentage: pct,
    });
    totalAttended += attended;
    totalMarked += total;
  }

  const overallPercentage =
    totalMarked > 0 ? Math.round((totalAttended / totalMarked) * 100) : 0;
  return { perWorker, overallPercentage };
}

export async function getLocalStaffForPharmacy(
  pharmacyId?: string,
  date: string = getTodayDateString()
): Promise<{
  staff: StaffRecord[];
  monthlyAttendancePercentage: number;
  monthlySales: number;
}> {
  const activePharmacyId = pharmacyId ?? (await getActivePharmacyId());
  const normalizedDate = normalizeDateString(date);
  const monthKey = getMonthKey(normalizedDate);

  const [allWorkers, allUsers, attendanceMap, monthlySales] = await Promise.all([
    db.select().from(pharmacyWorker),
    db.select().from(user),
    loadAttendanceCache(),
    getMonthlySalesTotal(activePharmacyId, monthKey),
  ]);

  const activeWorkers = allWorkers.filter((w) => {
    if (w.deletedAt) return false;
    if (String(w.employmentStatus || '').toLowerCase() === 'inactive') return false;
    if (activePharmacyId && w.pharmacyId !== activePharmacyId) return false;
    return true;
  });

  const workerKeys = activeWorkers.map((w) =>
    w.serverId != null ? String(w.serverId) : w.id
  );
  const { perWorker, overallPercentage } = computeLocalMonthlyStats(
    attendanceMap,
    activePharmacyId,
    monthKey,
    workerKeys
  );

  const staff: StaffRecord[] = activeWorkers.map((w) => {
    const u = allUsers.find((usr) => usr.id === w.userId);
    const workerKey = w.serverId != null ? String(w.serverId) : w.id;
    const status =
      attendanceMap[attendanceKey(activePharmacyId, normalizedDate, workerKey)] ??
      attendanceMap[attendanceKey(activePharmacyId, normalizedDate, w.id)] ??
      null;

    return {
      id: w.id,
      workerId: w.serverId ?? null,
      userId: w.userId,
      pharmacyId: w.pharmacyId,
      staffName: u?.fullName || 'Staff Member',
      phone: u?.phone || '',
      email: u?.email || '',
      designation: w.designation,
      employmentStatus: w.employmentStatus,
      joiningDate: w.joiningDate,
      attendanceStatus: status,
      monthlyStats: perWorker.get(workerKey),
      syncStatus: w.syncStatus,
      updatedAt: w.updatedAt,
    };
  });

  return {
    staff,
    monthlyAttendancePercentage: overallPercentage,
    monthlySales,
  };
}

function mapApiStaffRow(
  raw: any,
  pharmacyId: string
): {
  localId: string;
  workerId: number | null;
  userId: string;
  staffName: string;
  phone: string;
  email: string;
  designation: string;
  employmentStatus: string;
  joiningDate: string;
  attendanceStatus: AttendanceStatus;
  monthlyStats?: StaffMonthlyStats;
} {
  const numericWorkerId =
    raw?.worker_id != null
      ? Number(raw.worker_id)
      : raw?.id != null && !Number.isNaN(Number(raw.id))
        ? Number(raw.id)
        : null;

  const localId =
    numericWorkerId != null ? `worker-${numericWorkerId}` : String(raw?.id || Crypto.randomUUID());
  const userId = String(
    raw?.user_id ?? raw?.userId ?? `user-${numericWorkerId ?? localId}`
  );
  const rawStats = raw?.monthly_stats ?? raw?.monthlyStats;
  const monthlyStats: StaffMonthlyStats | undefined = rawStats
    ? {
        attendedDays: Number(rawStats.attended_days ?? rawStats.attendedDays ?? rawStats.attend ?? 0),
        absentDays: Number(rawStats.absent_days ?? rawStats.absentDays ?? rawStats.absent ?? 0),
        totalDays: Number(rawStats.total_days ?? rawStats.totalDays ?? 0),
        percentage: Number(rawStats.percentage ?? rawStats.attendance_percentage ?? 0),
        monthlySales:
          rawStats.monthly_sales != null || rawStats.sales != null
            ? Number(rawStats.monthly_sales ?? rawStats.sales)
            : undefined,
      }
    : undefined;

  return {
    localId,
    workerId: numericWorkerId,
    userId,
    staffName: String(
      raw?.staff_name ?? raw?.full_name ?? raw?.fullName ?? raw?.name ?? 'Staff'
    ),
    phone: String(raw?.phone ?? ''),
    email: String(raw?.email ?? ''),
    designation: String(raw?.designation ?? 'Staff'),
    employmentStatus: String(raw?.employment_status ?? raw?.employmentStatus ?? 'active'),
    joiningDate: String(
      raw?.joining_date ?? raw?.joiningDate ?? getTodayDateString()
    ),
    attendanceStatus: normalizeAttendanceStatus(
      raw?.attendance_status ?? raw?.attendanceStatus ?? raw?.status
    ),
    monthlyStats,
  };
}

/**
 * Fetches pharmacy staff, monthly attendance %, and monthly sales:
 * - Online: syncs pending staff actions first, then queries `GET /api/staff`.
 * - Offline / Fallback: reads local SQLite `pharmacyWorker`, `user`, `bill`, and attendance cache.
 */
export async function fetchStaffForPharmacy(options: {
  pharmacyId?: string;
  date?: string;
  search?: string;
  includeOwner?: boolean;
} = {}): Promise<FetchStaffResult> {
  const activePharmacyId = options.pharmacyId ?? (await getActivePharmacyId());
  const normalizedDate = normalizeDateString(options.date || getTodayDateString());
  const monthKey = getMonthKey(normalizedDate);

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && activePharmacyId) {
    try {
      await syncPendingStaffActions();

      const res = await apiClient.get('/api/staff', {
        params: {
          date: normalizedDate,
          month: monthKey,
          include_owner: options.includeOwner ?? false,
          ...(options.search?.trim() ? { search: options.search.trim() } : {}),
        },
        timeout: 5000,
      });

      const data = res.data ?? {};
      const rawStaffList = Array.isArray(data)
        ? data
        : Array.isArray(data.staff)
          ? data.staff
          : Array.isArray(data.workers)
            ? data.workers
            : Array.isArray(data.data)
              ? data.data
              : null;

      if (rawStaffList) {
        const now = Date.now();
        const attendanceMap = await loadAttendanceCache();
        const existingWorkers = await db.select().from(pharmacyWorker);
        const mappedList: StaffRecord[] = [];

        for (const rawRow of rawStaffList) {
          const mapped = mapApiStaffRow(rawRow, activePharmacyId);
          const existingLocal = existingWorkers.find(
            (w) =>
              w.id === mapped.localId ||
              (mapped.workerId != null && w.serverId === mapped.workerId) ||
              w.userId === mapped.userId
          );

          // Protect locally deleted / pending workers
          if (existingLocal?.syncStatus === 'PENDING' && existingLocal.deletedAt) {
            continue;
          }

          const effectiveWorkerId = existingLocal?.id ?? mapped.localId;
          const effectiveUserId = existingLocal?.userId ?? mapped.userId;

          await db
            .insert(user)
            .values({
              id: effectiveUserId,
              serverId: !Number.isNaN(Number(mapped.userId)) ? Number(mapped.userId) : null,
              fullName: mapped.staffName,
              email: mapped.email || null,
              phone: mapped.phone,
              accountStatus: 'active',
              createdAt: now,
              updatedAt: now,
              syncStatus: 'SYNCED',
            })
            .onConflictDoUpdate({
              target: user.id,
              set: {
                fullName: mapped.staffName,
                email: mapped.email || null,
                phone: mapped.phone,
                updatedAt: now,
                syncStatus: 'SYNCED',
              },
            });

          await db
            .insert(pharmacyWorker)
            .values({
              id: effectiveWorkerId,
              serverId: mapped.workerId,
              userId: effectiveUserId,
              pharmacyId: activePharmacyId,
              designation: mapped.designation,
              joiningDate: mapped.joiningDate,
              employmentStatus: mapped.employmentStatus,
              updatedAt: now,
              syncStatus: 'SYNCED',
            })
            .onConflictDoUpdate({
              target: pharmacyWorker.id,
              set: {
                serverId: mapped.workerId,
                designation: mapped.designation,
                employmentStatus: mapped.employmentStatus,
                updatedAt: now,
                syncStatus: 'SYNCED',
              },
            });

          const workerKey = mapped.workerId != null ? String(mapped.workerId) : effectiveWorkerId;
          if (mapped.attendanceStatus) {
            attendanceMap[attendanceKey(activePharmacyId, normalizedDate, workerKey)] =
              mapped.attendanceStatus;
          }

          mappedList.push({
            id: effectiveWorkerId,
            workerId: mapped.workerId,
            userId: effectiveUserId,
            pharmacyId: activePharmacyId,
            staffName: mapped.staffName,
            phone: mapped.phone,
            email: mapped.email,
            designation: mapped.designation,
            employmentStatus: mapped.employmentStatus,
            joiningDate: mapped.joiningDate,
            attendanceStatus: mapped.attendanceStatus,
            monthlyStats: mapped.monthlyStats,
            syncStatus: 'SYNCED',
            updatedAt: now,
          });
        }

        await saveAttendanceCache(attendanceMap);

        const localMonthlySales = await getMonthlySalesTotal(activePharmacyId, monthKey);
        const serverMonthlyPct =
          data.monthly_attendance_percentage ?? data.monthlyAttendancePercentage;
        const serverMonthlySales = data.monthly_sales ?? data.monthlySales;

        const computedLocal = computeLocalMonthlyStats(
          attendanceMap,
          activePharmacyId,
          monthKey,
          mappedList.map((s) => (s.workerId != null ? String(s.workerId) : s.id))
        );

        return {
          staff: mappedList.filter(
            (s) => String(s.employmentStatus).toLowerCase() !== 'inactive'
          ),
          monthlyAttendancePercentage:
            serverMonthlyPct != null ? Number(serverMonthlyPct) : computedLocal.overallPercentage,
          monthlySales:
            serverMonthlySales != null ? Number(serverMonthlySales) : localMonthlySales,
          fromServer: true,
          isOffline: false,
        };
      }
    } catch (err: any) {
      const local = await getLocalStaffForPharmacy(activePharmacyId, normalizedDate);
      return {
        ...local,
        fromServer: false,
        isOffline: Boolean(err?.isNetworkError),
        errorMessage: err.message,
      };
    }
  }

  const local = await getLocalStaffForPharmacy(activePharmacyId, normalizedDate);
  return {
    ...local,
    fromServer: false,
    isOffline: !isOnline,
  };
}

/**
 * Fetches full staff details & attendance history (`GET /api/staff/:workerId`),
 * falling back to local SQLite attendance records when offline.
 */
export async function fetchStaffDetails(
  member: StaffRecord,
  monthKey: string = getMonthKey(getTodayDateString())
): Promise<StaffDetailRecord> {
  const attendanceMap = await loadAttendanceCache();
  const workerKey = member.workerId != null ? String(member.workerId) : member.id;
  const prefix = `${member.pharmacyId}::`;
  const localHistory: AttendanceHistoryItem[] = [];

  for (const [key, status] of Object.entries(attendanceMap)) {
    if (key.startsWith(prefix) && key.endsWith(`::${workerKey}`)) {
      const parts = key.split('::');
      if (parts[1]) {
        localHistory.push({ date: parts[1], status });
      }
    }
  }
  localHistory.sort((a, b) => b.date.localeCompare(a.date));

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && member.workerId != null) {
    try {
      const res = await apiClient.get(`/api/staff/${member.workerId}`, {
        params: { month: monthKey },
        timeout: 4500,
      });
      const data = res.data?.staff ?? res.data?.data ?? res.data;
      const rawHist = Array.isArray(data?.attendance_history)
        ? data.attendance_history
        : Array.isArray(data?.attendanceHistory)
          ? data.attendanceHistory
          : [];

      const mappedHistory: AttendanceHistoryItem[] = rawHist.map((h: any) => ({
        date: String(h.date ?? h.attendance_date ?? ''),
        status: normalizeAttendanceStatus(h.status ?? h.attendance_status) || String(h.status ?? ''),
        notes: h.notes ? String(h.notes) : undefined,
      }));

      if (mappedHistory.length > 0) {
        await db
          .insert(syncMeta)
          .values({
            key: `${STAFF_HISTORY_CACHE_KEY}_${member.id}`,
            value: JSON.stringify(mappedHistory),
          })
          .onConflictDoUpdate({
            target: syncMeta.key,
            set: { value: JSON.stringify(mappedHistory) },
          });
      }

      const rawStats = data?.monthly_stats ?? data?.monthlySummary ?? data?.monthly_summary;
      return {
        ...member,
        staffName: String(data?.staff_name ?? data?.full_name ?? member.staffName),
        phone: String(data?.phone ?? member.phone),
        email: String(data?.email ?? member.email),
        designation: String(data?.designation ?? member.designation),
        monthlyStats: rawStats
          ? {
              attendedDays: Number(rawStats.attended_days ?? rawStats.attendedDays ?? 0),
              absentDays: Number(rawStats.absent_days ?? rawStats.absentDays ?? 0),
              totalDays: Number(rawStats.total_days ?? rawStats.totalDays ?? 0),
              percentage: Number(rawStats.percentage ?? 0),
            }
          : member.monthlyStats,
        attendanceHistory: mappedHistory.length > 0 ? mappedHistory : localHistory,
      };
    } catch {
      // Fall back to local history
    }
  }

  return {
    ...member,
    attendanceHistory: localHistory,
  };
}

async function postAttendanceToServer(
  workerId: number | string,
  status: 'Attend' | 'Absent',
  date: string,
  notes?: string
): Promise<any> {
  const endpoint =
    status === 'Attend'
      ? `/api/staff/${workerId}/attend`
      : `/api/staff/${workerId}/absent`;
  try {
    return await apiClient.post(
      endpoint,
      { date, ...(notes ? { notes } : {}) },
      { timeout: 5000 }
    );
  } catch (err: any) {
    if (err?.status === 404) {
      return await apiClient.post(
        '/api/staff/attendance',
        {
          worker_id: Number.isNaN(Number(workerId)) ? workerId : Number(workerId),
          status,
          date,
          ...(notes ? { notes } : {}),
        },
        { timeout: 5000 }
      );
    }
    throw err;
  }
}

/**
 * Marks a staff member as `Attend` or `Absent` for a given date:
 * - Online: calls `POST /api/staff/:workerId/attend|absent` (with `/api/staff/attendance` fallback).
 * - Offline: updates local SQLite attendance cache immediately & queues into `syncQueue`.
 */
export async function markStaffAttendance(input: {
  member: StaffRecord;
  status: 'Attend' | 'Absent';
  date: string;
  notes?: string;
}): Promise<{ success: boolean; synced: boolean; message: string }> {
  const normalizedDate = normalizeDateString(input.date);
  const workerKey =
    input.member.workerId != null ? String(input.member.workerId) : input.member.id;

  const map = await loadAttendanceCache();
  map[attendanceKey(input.member.pharmacyId, normalizedDate, workerKey)] = input.status;
  await saveAttendanceCache(map);

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && input.member.workerId != null) {
    try {
      const res = await postAttendanceToServer(
        input.member.workerId,
        input.status,
        normalizedDate,
        input.notes
      );
      return {
        success: true,
        synced: true,
        message:
          res.data?.message ||
          `${input.member.staffName} marked as ${input.status} for ${normalizedDate}.`,
      };
    } catch (err: any) {
      if (!err?.isNetworkError) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Failed to mark staff attendance on server.',
        };
      }
    }
  }

  await db.insert(syncQueue).values({
    id: Crypto.randomUUID(),
    entityType: 'STAFF_ATTENDANCE',
    entityId: input.member.id,
    action: 'INSERT',
    payloadJson: JSON.stringify({
      workerId: input.member.workerId ?? input.member.id,
      status: input.status,
      date: normalizedDate,
      notes: input.notes,
    }),
    retryCount: 0,
    createdAt: Date.now(),
  });

  return {
    success: true,
    synced: false,
    message: `${input.member.staffName} marked as ${input.status} locally (queued for sync).`,
  };
}

/**
 * Deletes/deactivates a staff member from the pharmacy:
 * - Online: attempts `DELETE /api/staff/:workerId` (fallback to `PATCH /api/workers/:workerId`).
 * - Offline / Network Error: marks deleted locally and queues `STAFF_DELETE` in `syncQueue`.
 */
export async function deleteStaffMember(member: StaffRecord): Promise<{
  success: boolean;
  synced: boolean;
  message: string;
}> {
  const now = Date.now();
  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && member.workerId != null) {
    try {
      try {
        await apiClient.delete(`/api/staff/${member.workerId}`, { timeout: 5000 });
      } catch (err: any) {
        if (err?.status === 404) {
          await apiClient.patch(
            `/api/workers/${member.workerId}`,
            { employment_status: 'inactive' },
            { timeout: 5000 }
          );
        } else {
          throw err;
        }
      }

      await db
        .update(pharmacyWorker)
        .set({
          employmentStatus: 'inactive',
          deletedAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        })
        .where(eq(pharmacyWorker.id, member.id));

      return {
        success: true,
        synced: true,
        message: `${member.staffName} removed from pharmacy staff.`,
      };
    } catch (err: any) {
      if (!err?.isNetworkError && err?.status !== 404) {
        return {
          success: false,
          synced: false,
          message: err.message || 'Could not delete staff member.',
        };
      }
    }
  }

  await db
    .update(pharmacyWorker)
    .set({
      employmentStatus: 'inactive',
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'PENDING',
    })
    .where(eq(pharmacyWorker.id, member.id));

  if (member.workerId != null) {
    await db.insert(syncQueue).values({
      id: Crypto.randomUUID(),
      entityType: 'STAFF_DELETE',
      entityId: member.id,
      action: 'DELETE',
      payloadJson: JSON.stringify({ workerId: member.workerId }),
      retryCount: 0,
      createdAt: now,
    });
  }

  return {
    success: true,
    synced: false,
    message: `${member.staffName} removed locally (queued for sync).`,
  };
}

/**
 * Syncs queued offline staff attendance and deletions when connectivity returns.
 */
export async function syncPendingStaffActions(): Promise<void> {
  const allQueued = await db.select().from(syncQueue);
  const staffJobs = allQueued.filter(
    (j) => j.entityType === 'STAFF_ATTENDANCE' || j.entityType === 'STAFF_DELETE'
  );

  for (const job of staffJobs) {
    try {
      const parsed = JSON.parse(job.payloadJson);
      if (job.entityType === 'STAFF_ATTENDANCE') {
        await postAttendanceToServer(
          parsed.workerId,
          parsed.status,
          parsed.date,
          parsed.notes
        );
      } else if (job.entityType === 'STAFF_DELETE') {
        try {
          await apiClient.delete(`/api/staff/${parsed.workerId}`, { timeout: 5000 });
        } catch (err: any) {
          if (err?.status === 404) {
            await apiClient.patch(
              `/api/workers/${parsed.workerId}`,
              { employment_status: 'inactive' },
              { timeout: 5000 }
            );
          } else {
            throw err;
          }
        }
        await db
          .update(pharmacyWorker)
          .set({ syncStatus: 'SYNCED', updatedAt: Date.now() })
          .where(eq(pharmacyWorker.id, job.entityId));
      }
      await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
    } catch (err: any) {
      if (err?.isNetworkError) {
        await db
          .update(syncQueue)
          .set({
            retryCount: job.retryCount + 1,
            lastError: err.message || 'Network unavailable',
          })
          .where(eq(syncQueue.id, job.id));
      } else {
        await db.delete(syncQueue).where(eq(syncQueue.id, job.id));
      }
    }
  }
}

import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { pharmacy, syncMeta } from '@/core/db/schema';
import { apiClient } from '@/core/api/apiClient';

export interface PharmacyShopRecord {
  id: string;
  pharmacyId: number | null;
  pharmacyName: string;
  licenseNumber: string;
  phone: string;
  email: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  matchReason?: string;
  status: string;
  isCurrentPharmacy: boolean;
}

export interface PharmacyBrowseResult {
  currentPharmacy: PharmacyShopRecord | null;
  nearbyPharmacies: PharmacyShopRecord[];
  otherPharmacies: PharmacyShopRecord[];
  fromServer: boolean;
  isOffline: boolean;
  errorMessage?: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function hasSharedLocationKeyword(addrA: string, addrB: string): boolean {
  const stopWords = new Set(['road', 'street', 'dhaka', 'bangladesh', 'house', 'block', 'sector']);
  const tokensA = addrA
    .toLowerCase()
    .split(/[\s,./-]+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));
  const cleanB = addrB.toLowerCase();
  return tokensA.some((t) => cleanB.includes(t));
}

async function getSessionPharmacyInfo(): Promise<{
  pharmacyId: string;
  pharmacyName?: string;
}> {
  try {
    const rows = await db
      .select()
      .from(syncMeta)
      .where(eq(syncMeta.key, 'active_session'));
    if (rows[0]?.value) {
      const parsed = JSON.parse(rows[0].value);
      return {
        pharmacyId: parsed.pharmacyId ? String(parsed.pharmacyId) : '',
        pharmacyName: parsed.pharmacyName ? String(parsed.pharmacyName) : undefined,
      };
    }
  } catch {
    // Ignore parse error
  }
  return { pharmacyId: '' };
}

function mapApiPharmacy(
  raw: any,
  currentPharmacyId: string
): PharmacyShopRecord {
  const numericId =
    raw?.pharmacy_id != null
      ? Number(raw.pharmacy_id)
      : raw?.id != null && !Number.isNaN(Number(raw.id))
        ? Number(raw.id)
        : null;
  const id =
    numericId != null
      ? String(numericId)
      : String(raw?.id || Crypto.randomUUID());

  const latRaw = raw?.latitude ?? raw?.lat;
  const lngRaw = raw?.longitude ?? raw?.lng ?? raw?.lon;
  const latitude =
    latRaw != null && !Number.isNaN(Number(latRaw)) ? Number(latRaw) : null;
  const longitude =
    lngRaw != null && !Number.isNaN(Number(lngRaw)) ? Number(lngRaw) : null;

  const distRaw = raw?.distance_km ?? raw?.distanceKm ?? raw?.distance;
  const distanceKm =
    distRaw != null && !Number.isNaN(Number(distRaw))
      ? Number(Number(distRaw).toFixed(2))
      : null;

  const isCurrent =
    Boolean(currentPharmacyId) &&
    (id === currentPharmacyId ||
      (numericId != null && String(numericId) === currentPharmacyId));

  return {
    id,
    pharmacyId: numericId,
    pharmacyName: String(
      raw?.pharmacy_name ?? raw?.pharmacyName ?? raw?.name ?? 'Pharmacy'
    ),
    licenseNumber: String(raw?.license_number ?? raw?.licenseNumber ?? ''),
    phone: String(raw?.phone ?? ''),
    email: String(raw?.email ?? ''),
    address: String(raw?.address ?? ''),
    latitude,
    longitude,
    distanceKm,
    matchReason: raw?.match_reason ?? raw?.matchReason ?? raw?.match_type,
    status: String(raw?.status ?? 'active'),
    isCurrentPharmacy: isCurrent,
  };
}

async function cachePharmaciesToLocal(records: PharmacyShopRecord[]): Promise<void> {
  const now = Date.now();
  for (const rec of records) {
    if (!rec.pharmacyName) continue;
    await db
      .insert(pharmacy)
      .values({
        id: rec.id,
        serverId: rec.pharmacyId,
        pharmacyName: rec.pharmacyName,
        licenseNumber: rec.licenseNumber || null,
        phone: rec.phone,
        email: rec.email || null,
        address: rec.address,
        latitude: rec.latitude,
        longitude: rec.longitude,
        status: rec.status || 'active',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'SYNCED',
      })
      .onConflictDoUpdate({
        target: pharmacy.id,
        set: {
          serverId: rec.pharmacyId,
          pharmacyName: rec.pharmacyName,
          licenseNumber: rec.licenseNumber || null,
          phone: rec.phone,
          email: rec.email || null,
          address: rec.address,
          latitude: rec.latitude,
          longitude: rec.longitude,
          status: rec.status || 'active',
          updatedAt: now,
          syncStatus: 'SYNCED',
        },
      });
  }
}

export async function getLocalPharmacies(
  currentPharmacyId?: string
): Promise<PharmacyBrowseResult> {
  const sessionInfo = await getSessionPharmacyInfo();
  const activeId = currentPharmacyId ?? sessionInfo.pharmacyId;

  const rows = await db.select().from(pharmacy);
  const allRecords: PharmacyShopRecord[] = rows
    .filter((p) => p.status !== 'deleted')
    .map((p) => {
      const isCurrent =
        Boolean(activeId) &&
        (p.id === activeId || (p.serverId != null && String(p.serverId) === activeId));
      return {
        id: p.id,
        pharmacyId: p.serverId ?? (!Number.isNaN(Number(p.id)) ? Number(p.id) : null),
        pharmacyName: p.pharmacyName,
        licenseNumber: p.licenseNumber || '',
        phone: p.phone,
        email: p.email || '',
        address: p.address,
        latitude: p.latitude ?? null,
        longitude: p.longitude ?? null,
        distanceKm: null,
        status: p.status,
        isCurrentPharmacy: isCurrent,
      };
    });

  let currentPharmacy = allRecords.find((r) => r.isCurrentPharmacy) || null;
  if (!currentPharmacy && activeId && sessionInfo.pharmacyName) {
    currentPharmacy = {
      id: activeId,
      pharmacyId: !Number.isNaN(Number(activeId)) ? Number(activeId) : null,
      pharmacyName: sessionInfo.pharmacyName,
      licenseNumber: '',
      phone: '',
      email: '',
      address: '',
      latitude: null,
      longitude: null,
      distanceKm: 0,
      matchReason: 'Current Pharmacy',
      status: 'active',
      isCurrentPharmacy: true,
    };
  }

  const others = allRecords.filter((r) => !r.isCurrentPharmacy).map((r) => {
    let dist: number | null = null;
    let matchReason: string | undefined;

    if (
      currentPharmacy?.latitude != null &&
      currentPharmacy?.longitude != null &&
      r.latitude != null &&
      r.longitude != null
    ) {
      dist = haversineDistanceKm(
        currentPharmacy.latitude,
        currentPharmacy.longitude,
        r.latitude,
        r.longitude
      );
      if (dist <= 15) matchReason = 'Nearby GPS';
    } else if (
      currentPharmacy?.address &&
      r.address &&
      hasSharedLocationKeyword(currentPharmacy.address, r.address)
    ) {
      matchReason = 'Location match';
    }

    return {
      ...r,
      distanceKm: dist,
      matchReason,
    };
  });

  const nearbyPharmacies = others
    .filter((r) => (r.distanceKm != null ? r.distanceKm <= 15 : Boolean(r.matchReason)))
    .sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
      return a.pharmacyName.localeCompare(b.pharmacyName);
    });

  const nearbyIds = new Set(nearbyPharmacies.map((r) => r.id));
  const otherPharmacies = others
    .filter((r) => !nearbyIds.has(r.id))
    .sort((a, b) => {
      if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
      return a.pharmacyName.localeCompare(b.pharmacyName);
    });

  return {
    currentPharmacy,
    nearbyPharmacies,
    otherPharmacies,
    fromServer: false,
    isOffline: true,
  };
}

function extractPharmacyArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.pharmacies)) return data.pharmacies;
  if (Array.isArray(data?.nearby)) return data.nearby;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

/**
 * Fetches nearby pharmacies based on current pharmacy location (`GET /api/pharmacies/nearby`)
 * alongside all other pharmacies (`GET /api/pharmacies`), plus current pharmacy details
 * (`GET /api/pharmacies/{pharmacyId}`). Falls back to local SQLite when offline.
 */
export async function fetchNearbyAndOtherPharmacies(
  currentPharmacyId?: string,
  locationOverride?: string
): Promise<PharmacyBrowseResult> {
  const sessionInfo = await getSessionPharmacyInfo();
  const activeId = currentPharmacyId ?? sessionInfo.pharmacyId;

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (!isOnline) {
    return getLocalPharmacies(activeId);
  }

  try {
    let currentPharmacy: PharmacyShopRecord | null = null;
    if (activeId) {
      try {
        const curRes = await apiClient.get(`/api/pharmacies/${activeId}`, { timeout: 4500 });
        const rawCur = curRes.data?.pharmacy ?? curRes.data?.data ?? curRes.data;
        if (rawCur && (rawCur.pharmacy_name || rawCur.pharmacyName || rawCur.name)) {
          currentPharmacy = mapApiPharmacy(rawCur, activeId);
          currentPharmacy.isCurrentPharmacy = true;
          await cachePharmaciesToLocal([currentPharmacy]);
        }
      } catch {
        // Ignore if current pharmacy detail endpoint fails
      }
    }

    const localBaseline = await getLocalPharmacies(activeId);
    if (!currentPharmacy) {
      currentPharmacy = localBaseline.currentPharmacy;
    }

    const nearbyParams: Record<string, any> = {};
    if (activeId && !Number.isNaN(Number(activeId))) {
      nearbyParams.pharmacy_id = Number(activeId);
    }
    if (currentPharmacy?.latitude != null && currentPharmacy?.longitude != null) {
      nearbyParams.lat = currentPharmacy.latitude;
      nearbyParams.lng = currentPharmacy.longitude;
      nearbyParams.latitude = currentPharmacy.latitude;
      nearbyParams.longitude = currentPharmacy.longitude;
    }
    if (locationOverride?.trim()) {
      nearbyParams.location = locationOverride.trim();
      nearbyParams.address = locationOverride.trim();
    } else if (currentPharmacy?.address) {
      nearbyParams.location = currentPharmacy.address;
    }

    const [nearbyRes, allRes] = await Promise.allSettled([
      apiClient.get('/api/pharmacies/nearby', { params: nearbyParams, timeout: 5000 }),
      apiClient.get('/api/pharmacies', { timeout: 5000 }),
    ]);

    const nearbyRaw =
      nearbyRes.status === 'fulfilled' ? extractPharmacyArray(nearbyRes.value.data) : [];
    const allRaw =
      allRes.status === 'fulfilled' ? extractPharmacyArray(allRes.value.data) : [];

    // Check if /nearby returned current_pharmacy metadata
    if (nearbyRes.status === 'fulfilled') {
      const metaCur =
        nearbyRes.value.data?.current_pharmacy ?? nearbyRes.value.data?.currentPharmacy;
      if (metaCur && !currentPharmacy?.address) {
        currentPharmacy = mapApiPharmacy(metaCur, activeId);
        currentPharmacy.isCurrentPharmacy = true;
      }
    }

    const nearbyMapped = nearbyRaw
      .map((r) => mapApiPharmacy(r, activeId))
      .filter((r) => !r.isCurrentPharmacy);

    const allMapped = allRaw
      .map((r) => mapApiPharmacy(r, activeId))
      .filter((r) => !r.isCurrentPharmacy);

    // Enrich distance locally if server did not populate distance_km
    const enrichDistance = (rec: PharmacyShopRecord): PharmacyShopRecord => {
      if (
        rec.distanceKm == null &&
        currentPharmacy?.latitude != null &&
        currentPharmacy?.longitude != null &&
        rec.latitude != null &&
        rec.longitude != null
      ) {
        return {
          ...rec,
          distanceKm: haversineDistanceKm(
            currentPharmacy.latitude,
            currentPharmacy.longitude,
            rec.latitude,
            rec.longitude
          ),
        };
      }
      return rec;
    };

    const enrichedNearby = nearbyMapped.map((r) => ({
      ...enrichDistance(r),
      matchReason: r.matchReason || 'Nearby',
    }));
    const nearbyIds = new Set(enrichedNearby.map((r) => r.id));

    const otherPharmacies = allMapped
      .filter((r) => !nearbyIds.has(r.id))
      .map(enrichDistance);

    await cachePharmaciesToLocal([
      ...(currentPharmacy ? [currentPharmacy] : []),
      ...enrichedNearby,
      ...otherPharmacies,
    ]);

    if (nearbyRes.status === 'rejected' && allRes.status === 'rejected') {
      const fallback = await getLocalPharmacies(activeId);
      return {
        ...fallback,
        isOffline: false,
        fromServer: false,
        errorMessage: 'Could not reach pharmacy server; showing cached shops.',
      };
    }

    return {
      currentPharmacy,
      nearbyPharmacies: enrichedNearby,
      otherPharmacies,
      fromServer: true,
      isOffline: false,
    };
  } catch (err: any) {
    const local = await getLocalPharmacies(activeId);
    return {
      ...local,
      fromServer: false,
      isOffline: Boolean(err?.isNetworkError),
      errorMessage: err.message,
    };
  }
}

/**
 * Searches pharmacies by shop name (`GET /api/pharmacies/search`),
 * falling back to local SQLite filtering when offline.
 */
export async function searchPharmaciesByName(
  query: string,
  currentPharmacyId?: string
): Promise<{
  results: PharmacyShopRecord[];
  fromServer: boolean;
  isOffline: boolean;
}> {
  const sessionInfo = await getSessionPharmacyInfo();
  const activeId = currentPharmacyId ?? sessionInfo.pharmacyId;
  const clean = query.trim();

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && clean) {
    try {
      const res = await apiClient.get('/api/pharmacies/search', {
        params: {
          q: clean,
          search: clean,
          name: clean,
          query: clean,
        },
        timeout: 4500,
      });
      const raw = extractPharmacyArray(res.data);
      const mapped = raw.map((r) => mapApiPharmacy(r, activeId));
      await cachePharmaciesToLocal(mapped);
      return {
        results: mapped,
        fromServer: true,
        isOffline: false,
      };
    } catch {
      // Fall through to local SQLite search
    }
  }

  const local = await getLocalPharmacies(activeId);
  const combined = [
    ...(local.currentPharmacy ? [local.currentPharmacy] : []),
    ...local.nearbyPharmacies,
    ...local.otherPharmacies,
  ];
  const qLower = clean.toLowerCase();
  const filtered = qLower
    ? combined.filter(
        (p) =>
          p.pharmacyName.toLowerCase().includes(qLower) ||
          p.address.toLowerCase().includes(qLower)
      )
    : combined;

  return {
    results: filtered,
    fromServer: false,
    isOffline: !isOnline,
  };
}

/**
 * Fetches full pharmacy shop details (`GET /api/pharmacies/{pharmacyId}`).
 */
export async function fetchPharmacyDetails(
  shop: PharmacyShopRecord,
  currentPharmacyId?: string
): Promise<PharmacyShopRecord> {
  const sessionInfo = await getSessionPharmacyInfo();
  const activeId = currentPharmacyId ?? sessionInfo.pharmacyId;
  const lookupId = shop.pharmacyId ?? shop.id;

  const netState = await NetInfo.fetch();
  const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

  if (isOnline && lookupId) {
    try {
      const res = await apiClient.get(`/api/pharmacies/${lookupId}`, { timeout: 4500 });
      const raw = res.data?.pharmacy ?? res.data?.data ?? res.data;
      if (raw && (raw.pharmacy_name || raw.pharmacyName || raw.name)) {
        const mapped = mapApiPharmacy(raw, activeId);
        mapped.distanceKm = shop.distanceKm ?? mapped.distanceKm;
        mapped.matchReason = shop.matchReason ?? mapped.matchReason;
        await cachePharmaciesToLocal([mapped]);
        return mapped;
      }
    } catch {
      // Fall back to existing record
    }
  }

  return shop;
}

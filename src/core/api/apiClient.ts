import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { db } from '@/core/db/client';
import { syncMeta } from '@/core/db/schema';
import { eq } from 'drizzle-orm';

let _runtimeApiUrlOverride: string | null = null;
let _runtimeApiLoaded = false;

function isPrivateLanOrLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(
    url.trim()
  );
}

function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return trimmed;
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}

function extractLiveExpoHostIp(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost;

  if (!hostUri || typeof hostUri !== 'string') return null;
  const host = hostUri.split(':')[0]?.trim();
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  return host;
}

/**
 * Resolves the NestJS + MySQL backend API URL based on environment:
 * 1. Runtime override saved in SQLite `custom_api_url` (if configured in Settings)
 * 2. On Web, uses `window.location.hostname` / `localhost:4000/api` when `.env` has a LAN IP
 * 3. In Expo Go / physical device, auto-detects the live Metro bundler host IP so DHCP Wi-Fi changes work automatically
 * 4. Explicit `EXPO_PUBLIC_API_URL` from `.env`
 * 5. Android emulator fallback (`10.0.2.2:4000/api`) or current machine IP
 */
export function resolveApiUrl(): string {
  if (_runtimeApiUrlOverride) {
    return _runtimeApiUrlOverride;
  }

  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (Platform.OS === 'web') {
    if (envUrl && !isPrivateLanOrLocalUrl(envUrl)) {
      return normalizeApiBaseUrl(envUrl);
    }
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return `http://${window.location.hostname}:4000/api`;
    }
    return 'http://localhost:4000/api';
  }

  const liveHost = extractLiveExpoHostIp();
  if (liveHost && (!envUrl || isPrivateLanOrLocalUrl(envUrl))) {
    return `http://${liveHost}:4000/api`;
  }

  if (envUrl) {
    return normalizeApiBaseUrl(envUrl);
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api';
  }

  return 'http://192.168.0.105:4000/api';
}

export async function loadRuntimeApiUrl(): Promise<string> {
  if (!_runtimeApiLoaded) {
    try {
      const rows = await db
        .select()
        .from(syncMeta)
        .where(eq(syncMeta.key, 'custom_api_url'));
      if (rows[0]?.value?.trim()) {
        _runtimeApiUrlOverride = normalizeApiBaseUrl(rows[0].value);
      }
    } catch {
      // Ignore SQLite read error on initial bootstrap
    } finally {
      _runtimeApiLoaded = true;
    }
  }
  const resolved = resolveApiUrl();
  apiClient.defaults.baseURL = resolved;
  return resolved;
}

export async function setRuntimeApiUrl(customUrl: string | null): Promise<string> {
  if (customUrl && customUrl.trim()) {
    const normalized = normalizeApiBaseUrl(customUrl);
    _runtimeApiUrlOverride = normalized;
    _runtimeApiLoaded = true;
    await db
      .insert(syncMeta)
      .values({ key: 'custom_api_url', value: normalized })
      .onConflictDoUpdate({
        target: syncMeta.key,
        set: { value: normalized },
      });
  } else {
    _runtimeApiUrlOverride = null;
    _runtimeApiLoaded = true;
    await db.delete(syncMeta).where(eq(syncMeta.key, 'custom_api_url'));
  }

  const resolved = resolveApiUrl();
  apiClient.defaults.baseURL = resolved;
  return resolved;
}

export function getCurrentApiUrl(): string {
  return resolveApiUrl();
}

export const API_URL = resolveApiUrl();

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Attach dynamic baseURL, JWT access token, and active pharmacy header to every request
apiClient.interceptors.request.use(
  async (config) => {
    const activeBaseUrl = await loadRuntimeApiUrl();
    config.baseURL = activeBaseUrl;

    // Normalize URL so leading '/api/' doesn't cause duplicate path with baseURL
    if (config.url?.startsWith('/api/')) {
      config.url = config.url.replace(/^\/api/, '');
    }

    try {
      const sessionRow = await db
        .select()
        .from(syncMeta)
        .where(eq(syncMeta.key, 'active_session'));

      if (sessionRow.length > 0 && sessionRow[0].value) {
        const parsed = JSON.parse(sessionRow[0].value);
        if (parsed.token) {
          config.headers.Authorization = `Bearer ${parsed.token}`;
        }
        if (parsed.pharmacyId) {
          config.headers['x-pharmacy-id'] = String(parsed.pharmacyId);
        }
      }
    } catch {
      // Ignore SQLite read error on initial bootstrap
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle unified error messages
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const targetUrl = error.config?.baseURL || getCurrentApiUrl();
    let message = 'An unexpected error occurred. Please check your network connection.';
    const data = error.response?.data;
    if (data?.message) {
      if (Array.isArray(data.message)) {
        message = data.message.join(', ');
      } else {
        message = String(data.message);
      }

      // Surface detailed validation fields (e.g. Zod issues/errors or NestJS details)
      if (Array.isArray(data.issues) && data.issues.length > 0) {
        const issueDetails = data.issues
          .map((i: any) => `${Array.isArray(i.path) ? i.path.join('.') : i.path || 'field'}: ${i.message}`)
          .join('; ');
        message = `${message} (${issueDetails})`;
      } else if (data.errors && typeof data.errors === 'object') {
        const errText = JSON.stringify(data.errors);
        if (errText !== '{}') {
          message = `${message} (${errText})`;
        }
      } else if (data.details) {
        const detailsText = typeof data.details === 'string' ? data.details : JSON.stringify(data.details);
        message = `${message} (${detailsText})`;
      }
    } else if (data?.error) {
      message = String(data.error);
      if (data.details) {
        const detailsText = typeof data.details === 'string' ? data.details : JSON.stringify(data.details);
        message = `${message} (${detailsText})`;
      }
    } else if (error.code === 'ECONNABORTED') {
      message = `Request timed out against ${targetUrl}. Please check if your NestJS + MySQL server is running.`;
    } else if (error.message?.includes('Network Error') || error.code === 'ERR_NETWORK') {
      message = `Cannot reach backend at ${targetUrl}. Please ensure your NestJS + MySQL server is running.`;
    } else if (error.message) {
      message = error.message;
    }
    const wrappedError: any = new Error(message);
    wrappedError.status = error.response?.status;
    wrappedError.isNetworkError = !error.response;
    return Promise.reject(wrappedError);
  }
);

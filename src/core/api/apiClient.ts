import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { db } from '@/core/db/client';
import { syncMeta } from '@/core/db/schema';
import { eq } from 'drizzle-orm';

// Resolves backend API URL based on environment:
// 1. Checks EXPO_PUBLIC_API_URL in .env
// 2. On Web, defaults to http://localhost:4000/api
// 3. In physical device/Expo Go, extracts host machine IP (e.g. 192.168.0.x:4000/api)
// 4. On Android emulator, defaults to http://10.0.2.2:4000/api
export function resolveApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:4000/api';
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    return `http://${host}:4000/api`;
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api';
  }

  return 'http://192.168.0.193:4000/api';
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

// Attach JWT access token to every outgoing request if available
apiClient.interceptors.request.use(
  async (config) => {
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
      message = 'Request timed out. Please check if your backend server is running.';
    } else if (error.message?.includes('Network Error') || error.code === 'ERR_NETWORK') {
      message = `Cannot reach backend at ${API_URL}. Please ensure your NestJS server is running.`;
    } else if (error.message) {
      message = error.message;
    }
    const wrappedError: any = new Error(message);
    wrappedError.status = error.response?.status;
    wrappedError.isNetworkError = !error.response;
    return Promise.reject(wrappedError);
  }
);

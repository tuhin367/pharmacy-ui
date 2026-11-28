import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { db } from '@/core/db/client';
import { syncMeta } from '@/core/db/schema';
import { eq } from 'drizzle-orm';
import { apiClient } from '@/core/api/apiClient';
import {
  syncEngine,
  buildAuthSession,
  AuthSession,
  PendingRegistrationPayload,
} from '@/core/sync/syncEngine';
import { clearLocalCacheData } from '@/features/medicines/medicineService';

interface AuthContextType {
  session: AuthSession | null;
  pendingRegistration: PendingRegistrationPayload | null;
  isLoading: boolean;
  login: (
    phoneOrEmail: string,
    password: string
  ) => Promise<{ success: boolean; requireVerification?: boolean; message?: string }>;
  registerOffline: (
    payload: PendingRegistrationPayload
  ) => Promise<{ success: boolean; message?: string }>;
  syncPendingAccount: () => Promise<{
    success: boolean;
    session?: AuthSession;
    isOffline?: boolean;
    message?: string;
  }>;
  clearPendingAccount: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  pendingRegistration: null,
  isLoading: true,
  login: async () => ({ success: false }),
  registerOffline: async () => ({ success: false }),
  syncPendingAccount: async () => ({ success: false }),
  clearPendingAccount: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [pendingRegistration, setPendingRegistration] =
    useState<PendingRegistrationPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore existing session and pending registration from SQLite
  useEffect(() => {
    async function restoreAuth() {
      try {
        const rows = await db.select().from(syncMeta);

        const sessionRow = rows.find((r) => r.key === 'active_session');
        if (sessionRow?.value) {
          try {
            setSession(JSON.parse(sessionRow.value));
          } catch (e) {
            console.error('Failed to parse active_session:', e);
          }
        }

        const pendingRow = rows.find((r) => r.key === 'pending_registration');
        if (pendingRow?.value) {
          try {
            setPendingRegistration(JSON.parse(pendingRow.value));
          } catch (e) {
            console.error('Failed to parse pending_registration:', e);
          }
        }
      } catch (err) {
        console.error('Error restoring session from SQLite:', err);
      } finally {
        setIsLoading(false);
      }
    }

    restoreAuth();
  }, []);

  // Save registration offline
  const registerOffline = async (payload: PendingRegistrationPayload) => {
    try {
      await db
        .insert(syncMeta)
        .values({
          key: 'pending_registration',
          value: JSON.stringify(payload),
        })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: JSON.stringify(payload) },
        });

      setPendingRegistration(payload);
      return { success: true };
    } catch (err: any) {
      console.error('Failed to save offline registration:', err);
      return { success: false, message: err.message || 'Could not save registration locally' };
    }
  };

  // Synchronize pending registration with backend
  const syncPendingAccount = async () => {
    const res = await syncEngine.syncPendingRegistration();
    if (res.success && res.session) {
      setSession(res.session);
      setPendingRegistration(null);
    }
    return res;
  };

  // Clear pending account
  const clearPendingAccount = async () => {
    try {
      await db.delete(syncMeta).where(eq(syncMeta.key, 'pending_registration'));
      setPendingRegistration(null);
    } catch (err) {
      console.error('Error clearing pending registration:', err);
    }
  };

  // Sign In handler
  const login = async (phoneOrEmail: string, password: string) => {
    const cleanIdentifier = phoneOrEmail.trim().toLowerCase();

    // 1. Check if an account is currently pending verification
    if (pendingRegistration) {
      const regPhone = pendingRegistration.data.phone.trim().toLowerCase();
      const regEmail = (pendingRegistration.data.email || '').trim().toLowerCase();

      if (cleanIdentifier === regPhone || (regEmail && cleanIdentifier === regEmail)) {
        return {
          success: false,
          requireVerification: true,
          message: 'Your account undergo verification. Make sure your internet is turn on.',
        };
      }
    }

    // 2. Check network connectivity
    const netState = await NetInfo.fetch();
    const isOnline = netState.isConnected && netState.isInternetReachable !== false;

    if (!isOnline) {
      // If offline, check if matching session already exists locally
      if (session) {
        const sessPhone = session.phone.trim().toLowerCase();
        const sessEmail = (session.email || '').trim().toLowerCase();
        if (cleanIdentifier === sessPhone || (sessEmail && cleanIdentifier === sessEmail)) {
          return { success: true };
        }
      }

      // If there's any pending registration on device, send to verification
      if (pendingRegistration) {
        return {
          success: false,
          requireVerification: true,
          message: 'Your account undergo verification. Make sure your internet is turn on.',
        };
      }

      return {
        success: false,
        message: 'No internet connection. Please connect to internet to sign in.',
      };
    }

    // 3. Online: authenticate directly with backend API: /api/auth/login
    try {
      const res = await apiClient.post('/api/auth/login', {
        identifier: phoneOrEmail.trim(),
        password,
      });

      const resData = res.data;

      // Check if backend responded that the account is undergoing verification
      if (resData.status === 'PENDING_VERIFICATION' || resData.unverified) {
        return {
          success: false,
          requireVerification: true,
          message:
            resData.message ||
            'Your account undergo verification. Make sure your internet is turn on.',
        };
      }

      const sessionData = buildAuthSession(resData, {
        phone: cleanIdentifier,
        email: cleanIdentifier.includes('@') ? cleanIdentifier : undefined,
        role: 'staff',
        designation: 'Staff',
      });

      // Persist session into SQLite syncMeta
      await db
        .insert(syncMeta)
        .values({
          key: 'active_session',
          value: JSON.stringify(sessionData),
        })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: JSON.stringify(sessionData) },
        });

      // Clear any leftover pending registration once authenticated
      await db.delete(syncMeta).where(eq(syncMeta.key, 'pending_registration'));
      setPendingRegistration(null);
      setSession(sessionData);

      return { success: true };
    } catch (err: any) {
      console.log('Login error:', err.message);
      return {
        success: false,
        message: err.message || 'Invalid mobile/email or password.',
      };
    }
  };

  // Sign Out handler
  const logout = async () => {
    try {
      await clearLocalCacheData();
      await db.delete(syncMeta).where(eq(syncMeta.key, 'active_session'));
      setSession(null);
    } catch (err) {
      console.error('Error logging out:', err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        pendingRegistration,
        isLoading,
        login,
        registerOffline,
        syncPendingAccount,
        clearPendingAccount,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

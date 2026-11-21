import React, { createContext, useContext, useState, useEffect } from 'react';
import * as Crypto from 'expo-crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/core/db/client';
import { user, pharmacy, pharmacyWorker, syncMeta } from '@/core/db/schema';

export interface AuthSession {
  userId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  pharmacyId: string;
  pharmacyName: string;
  workerId: string;
  designation: string; // 'Owner' | 'Manager' | 'Pharmacist' | 'Cashier'
  token?: string;
}

export interface RegisterPayload {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  role: 'owner' | 'staff';
  // If owner:
  pharmacyName?: string;
  licenseNumber?: string;
  address?: string;
  // If staff:
  designation?: string;
  pharmacyId?: string;
}

interface AuthContextType {
  session: AuthSession | null;
  isLoading: boolean;
  login: (phoneOrEmail: string, password: string) => Promise<{ success: boolean; message?: string }>;
  register: (payload: RegisterPayload) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  isLoading: true,
  login: async () => ({ success: false }),
  register: async () => ({ success: false }),
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore stored session on startup
  useEffect(() => {
    async function loadSession() {
      try {
        const sessionRow = await db
          .select()
          .from(syncMeta)
          .where(eq(syncMeta.key, 'active_session'));

        if (sessionRow.length > 0 && sessionRow[0].value) {
          const parsed = JSON.parse(sessionRow[0].value) as AuthSession;
          setSession(parsed);
        }
      } catch (err) {
        console.error('[Auth] Failed to restore session:', err);
      } finally {
        setIsLoading(false);
      }
    }

    loadSession();
  }, []);

  const saveSession = async (newSession: AuthSession | null) => {
    setSession(newSession);
    if (newSession) {
      await db
        .insert(syncMeta)
        .values({ key: 'active_session', value: JSON.stringify(newSession) })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: JSON.stringify(newSession) },
        });

      await db
        .insert(syncMeta)
        .values({ key: 'active_pharmacy_id', value: newSession.pharmacyId })
        .onConflictDoUpdate({
          target: syncMeta.key,
          set: { value: newSession.pharmacyId },
        });
    } else {
      await db.delete(syncMeta).where(eq(syncMeta.key, 'active_session'));
    }
  };

  const login = async (phoneOrEmail: string, _password: string): Promise<{ success: boolean; message?: string }> => {
    const trimmed = phoneOrEmail.trim().toLowerCase();
    if (!trimmed) {
      return { success: false, message: 'Please enter your phone or email' };
    }

    try {
      // 1. Look up user locally in SQLite
      const matchedUsers = await db
        .select()
        .from(user)
        .where(eq(user.phone, trimmed));

      let targetUser = matchedUsers[0];

      if (!targetUser) {
        // Fallback: check email
        const allUsers = await db.select().from(user);
        targetUser = allUsers.find((u) => u.email?.toLowerCase() === trimmed) as any;
      }

      if (targetUser) {
        // Find worker profile
        const workerRow = await db
          .select()
          .from(pharmacyWorker)
          .where(eq(pharmacyWorker.userId, targetUser.id));

        const worker = workerRow[0];
        let pharmacyRecord;

        if (worker) {
          const pRow = await db
            .select()
            .from(pharmacy)
            .where(eq(pharmacy.id, worker.pharmacyId));
          pharmacyRecord = pRow[0];
        }

        const newSession: AuthSession = {
          userId: targetUser.id,
          fullName: targetUser.fullName,
          phone: targetUser.phone,
          email: targetUser.email,
          pharmacyId: pharmacyRecord?.id || 'default_pharmacy',
          pharmacyName: pharmacyRecord?.pharmacyName || 'Central Care Pharmacy',
          workerId: worker?.id || Crypto.randomUUID(),
          designation: worker?.designation || 'Pharmacist',
          token: `offline_jwt_${Date.now()}`,
        };

        await saveSession(newSession);
        return { success: true };
      }

      // Default offline demo / first-time fallback
      if (trimmed === 'admin' || trimmed === 'demo' || trimmed === '01700000000') {
        const demoUserId = Crypto.randomUUID();
        const demoPharmacyId = Crypto.randomUUID();
        const demoWorkerId = Crypto.randomUUID();
        const now = Date.now();

        // Seed demo pharmacy & user locally
        await db.insert(pharmacy).values({
          id: demoPharmacyId,
          pharmacyName: 'City Care Pharmacy',
          licenseNumber: 'DRUG-BD-2026-9921',
          phone: '01700000000',
          email: 'admin@citycarepharma.com',
          address: 'House 14, Road 5, Dhanmondi, Dhaka',
          status: 'active',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        });

        await db.insert(user).values({
          id: demoUserId,
          fullName: 'Dr. Rafiqul Islam (Chief Pharmacist)',
          phone: '01700000000',
          email: 'admin@citycarepharma.com',
          accountStatus: 'active',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'SYNCED',
        });

        await db.insert(pharmacyWorker).values({
          id: demoWorkerId,
          userId: demoUserId,
          pharmacyId: demoPharmacyId,
          designation: 'Owner',
          joiningDate: new Date().toISOString().split('T')[0],
          employmentStatus: 'active',
          updatedAt: now,
          syncStatus: 'SYNCED',
        });

        const demoSession: AuthSession = {
          userId: demoUserId,
          fullName: 'Dr. Rafiqul Islam (Chief Pharmacist)',
          phone: '01700000000',
          email: 'admin@citycarepharma.com',
          pharmacyId: demoPharmacyId,
          pharmacyName: 'City Care Pharmacy',
          workerId: demoWorkerId,
          designation: 'Owner',
          token: `demo_jwt_${now}`,
        };

        await saveSession(demoSession);
        return { success: true };
      }

      return {
        success: false,
        message: 'Account not found. Please register or sign in with demo credentials.',
      };
    } catch (err: any) {
      console.error('[Auth] Login error:', err);
      return { success: false, message: err.message || 'Login failed' };
    }
  };

  const register = async (payload: RegisterPayload): Promise<{ success: boolean; message?: string }> => {
    try {
      const now = Date.now();
      const newUserId = Crypto.randomUUID();
      const newWorkerId = Crypto.randomUUID();

      // Check if phone already registered locally
      const existingUser = await db
        .select()
        .from(user)
        .where(eq(user.phone, payload.phone.trim()));

      if (existingUser.length > 0) {
        return { success: false, message: 'This phone number is already registered.' };
      }

      let targetPharmacyId = payload.pharmacyId;
      let targetPharmacyName = 'Central Care Pharmacy';

      if (payload.role === 'owner') {
        targetPharmacyId = Crypto.randomUUID();
        targetPharmacyName = payload.pharmacyName?.trim() || 'My Pharmacy';

        // 1. Create Pharmacy in SQLite
        await db.insert(pharmacy).values({
          id: targetPharmacyId,
          pharmacyName: targetPharmacyName,
          licenseNumber: payload.licenseNumber?.trim() || null,
          phone: payload.phone.trim(),
          email: payload.email?.trim() || null,
          address: payload.address?.trim() || 'Default Address',
          status: 'active',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'PENDING',
        });
      } else {
        // Staff joining existing pharmacy
        if (!targetPharmacyId) {
          // Fallback to first pharmacy in DB if available
          const existingPharma = await db.select().from(pharmacy);
          if (existingPharma.length > 0) {
            targetPharmacyId = existingPharma[0].id;
            targetPharmacyName = existingPharma[0].pharmacyName;
          } else {
            targetPharmacyId = Crypto.randomUUID();
            await db.insert(pharmacy).values({
              id: targetPharmacyId,
              pharmacyName: 'Main Store Pharmacy',
              phone: payload.phone.trim(),
              address: 'Primary Location',
              status: 'active',
              createdAt: now,
              updatedAt: now,
              syncStatus: 'PENDING',
            });
          }
        }
      }

      // 2. Create User in SQLite
      await db.insert(user).values({
        id: newUserId,
        fullName: payload.fullName.trim(),
        phone: payload.phone.trim(),
        email: payload.email?.trim() || null,
        accountStatus: 'active',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'PENDING',
      });

      // 3. Create Pharmacy_Worker in SQLite
      const workerDesignation =
        payload.role === 'owner' ? 'Owner' : payload.designation?.trim() || 'Pharmacist';

      await db.insert(pharmacyWorker).values({
        id: newWorkerId,
        userId: newUserId,
        pharmacyId: targetPharmacyId,
        designation: workerDesignation,
        joiningDate: new Date().toISOString().split('T')[0],
        employmentStatus: 'active',
        updatedAt: now,
        syncStatus: 'PENDING',
      });

      // 4. Set Session
      const newSession: AuthSession = {
        userId: newUserId,
        fullName: payload.fullName.trim(),
        phone: payload.phone.trim(),
        email: payload.email?.trim() || null,
        pharmacyId: targetPharmacyId,
        pharmacyName: targetPharmacyName,
        workerId: newWorkerId,
        designation: workerDesignation,
        token: `local_reg_jwt_${now}`,
      };

      await saveSession(newSession);
      return { success: true };
    } catch (err: any) {
      console.error('[Auth] Registration error:', err);
      return { success: false, message: err.message || 'Registration failed' };
    }
  };

  const logout = async () => {
    await saveSession(null);
  };

  return (
    <AuthContext.Provider value={{ session, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

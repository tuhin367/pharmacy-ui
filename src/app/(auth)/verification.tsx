import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '@/core/auth/authContext';

export default function VerificationScreen() {
  const { pendingRegistration, syncPendingAccount, clearPendingAccount } =
    useAuth();

  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);
  const syncInProgressRef = useRef(false);
  const syncSucceededRef = useRef(false);

  const handleTriggerSync = async () => {
    if (syncInProgressRef.current || syncSucceededRef.current) return;

    try {
      syncInProgressRef.current = true;
      setIsSyncing(true);
      setSyncError(false);
      setSyncMessage('Connecting to server and transmitting account data...');

      const res = await syncPendingAccount();

      if (res.success) {
        syncSucceededRef.current = true;
        setSyncSuccess(true);
        setSyncMessage('Account created and verified on server successfully!');
        // Redirect to main dashboard after brief confirmation
        setTimeout(() => {
          router.replace('/' as any);
        }, 1500);
      } else {
        setSyncError(!res.isOffline);
        if (res.isOffline) {
          setSyncMessage(
            'Device is currently offline. Turn on Wi-Fi or mobile data to verify.'
          );
        } else {
          setSyncMessage(res.message || 'Server returned an error during account creation.');
        }
      }
    } catch (err: any) {
      setSyncError(true);
      setSyncMessage(err.message || 'Verification sync failed. Please retry.');
    } finally {
      syncInProgressRef.current = false;
      setIsSyncing(false);
    }
  };

  // Monitor network connectivity changes
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);

      // Auto-trigger sync when internet is turned on
      if (online && !syncInProgressRef.current && !syncSucceededRef.current) {
        handleTriggerSync();
      }
    });

    // Check initial connectivity
    NetInfo.fetch().then((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online && !syncInProgressRef.current && !syncSucceededRef.current) {
        handleTriggerSync();
      }
    });

    return () => unsubscribe();
  }, []);

  const accountData = pendingRegistration?.data;
  const isOwner = pendingRegistration?.type === 'owner';

  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      className="flex-1 bg-slate-50"
    >
      <View className="px-6 py-10 w-full max-w-md mx-auto">
        {/* Top Branding Pill */}
        <View className="items-center mb-6">
          <View className="w-16 h-16 bg-sky-100 rounded-3xl items-center justify-center mb-3 border border-sky-200">
            <Text className="text-3xl">🛡️</Text>
          </View>
          <Text className="text-2xl font-bold text-slate-900 tracking-tight text-center">
            Sync Pharma
          </Text>
          <Text className="text-xs text-slate-500 text-center mt-0.5">
            Offline-First Pharmacy Management System
          </Text>
        </View>

        {/* ============================================================== */}
        {/* MANDATORY USER NOTICE CARD                                     */}
        {/* ============================================================== */}
        <View className="bg-amber-50 border border-amber-300 rounded-2xl p-4 mb-5">
          <View className="flex-row items-center mb-1.5">
            <Text className="text-amber-800 text-base font-bold mr-2">⚠️</Text>
            <Text className="text-amber-900 font-bold text-sm">
              Account Verification Pending
            </Text>
          </View>
          <Text className="text-amber-900 text-sm font-semibold leading-relaxed">
            "Your account undergo verification. Make sure your internet is turn on."
          </Text>
          <Text className="text-amber-700 text-xs mt-1.5 leading-relaxed">
            Your account was registered securely on this device. Once an internet connection is established, Sync Engine will pass your data to the server to finalize your account.
          </Text>
        </View>

        {/* Network & Sync Engine Status Card */}
        <View className="bg-white rounded-2xl border border-slate-200 p-5 mb-5">
          <View className="flex-row justify-between items-center pb-3 border-b border-slate-100 mb-3">
            <Text className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Network Status
            </Text>
            <View
              className={`px-3 py-1 rounded-full flex-row items-center ${
                isOnline ? 'bg-emerald-100 border border-emerald-300' : 'bg-red-100 border border-red-300'
              }`}
            >
              <View
                className={`w-2 h-2 rounded-full mr-1.5 ${
                  isOnline ? 'bg-emerald-600' : 'bg-red-600'
                }`}
              />
              <Text
                className={`text-[11px] font-bold ${
                  isOnline ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {isOnline ? 'Internet Connected' : 'Offline'}
              </Text>
            </View>
          </View>

          {/* Sync Progress Indicator */}
          <View className="items-center py-2">
            {isSyncing ? (
              <View className="flex-row items-center">
                <ActivityIndicator size="small" color="#0284c7" style={{ marginRight: 8 }} />
                <Text className="text-xs font-semibold text-sky-700">
                  Sync Engine: Transmitting account to backend...
                </Text>
              </View>
            ) : syncSuccess ? (
              <Text className="text-xs font-bold text-emerald-700">
                ✅ Server Account Created Successfully!
              </Text>
            ) : (
              <Text className="text-xs font-medium text-slate-600 text-center">
                {isOnline
                  ? 'Ready to sync with backend server.'
                  : 'Waiting for internet connection. Turn on Wi-Fi or Mobile Data.'}
              </Text>
            )}

            {syncMessage && (
              <Text
                className={`text-xs text-center mt-2 px-2 ${
                  syncError ? 'text-red-600 font-semibold' : 'text-slate-500'
                }`}
              >
                {syncMessage}
              </Text>
            )}
          </View>
        </View>

        {/* Registered Details Summary Card */}
        {accountData && (
          <View className="bg-white rounded-2xl border border-slate-200 p-4 mb-6">
            <Text className="text-[11px] font-bold text-sky-800 uppercase tracking-wider mb-2.5">
              Registration Information
            </Text>

            <View className="py-1 flex-row justify-between">
              <Text className="text-xs text-slate-500">Full Name</Text>
              <Text className="text-xs font-semibold text-slate-800">
                {accountData.fullName}
              </Text>
            </View>

            <View className="py-1 flex-row justify-between">
              <Text className="text-xs text-slate-500">Mobile Number</Text>
              <Text className="text-xs font-semibold text-slate-800">
                {accountData.phone}
              </Text>
            </View>

            <View className="py-1 flex-row justify-between">
              <Text className="text-xs text-slate-500">Account Type</Text>
              <Text className="text-xs font-semibold text-sky-700">
                {isOwner
                  ? 'Pharmacy Owner'
                  : accountData.designation === 'customer'
                  ? 'Customer'
                  : 'Counter Staff'}
              </Text>
            </View>

            {isOwner && accountData.pharmacyName && (
              <View className="py-1 flex-row justify-between">
                <Text className="text-xs text-slate-500">Pharmacy</Text>
                <Text className="text-xs font-semibold text-slate-800">
                  {accountData.pharmacyName}
                </Text>
              </View>
            )}

            {!isOwner && accountData.storeId && (
              <View className="py-1 flex-row justify-between">
                <Text className="text-xs text-slate-500">Store ID</Text>
                <Text className="text-xs font-semibold text-slate-800">
                  {accountData.storeId}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Manual Trigger & Navigation Buttons */}
        <Pressable
          onPress={handleTriggerSync}
          disabled={isSyncing || syncSuccess}
          className={`py-3.5 rounded-xl items-center justify-center bg-[#0284c7] active:bg-sky-700 mb-3 ${
            isSyncing || syncSuccess ? 'opacity-70' : ''
          }`}
        >
          {isSyncing ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text className="text-white font-bold text-sm tracking-wide">
              {syncSuccess ? 'Verified ✓' : 'Check Internet & Sync Now'}
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={() => router.replace('/(auth)/login' as any)}
          disabled={isSyncing}
          className="py-3 rounded-xl items-center justify-center border border-slate-300 bg-white active:bg-slate-50 mb-2"
        >
          <Text className="text-xs font-bold text-slate-700">
            Back to Sign In
          </Text>
        </Pressable>

        {/* Discard Registration Option */}
        <Pressable
          onPress={async () => {
            await clearPendingAccount();
            router.replace('/(auth)/register' as any);
          }}
          disabled={isSyncing}
          className="py-2 items-center"
        >
          <Text className="text-[11px] font-medium text-slate-400 hover:text-red-500">
            Discard & Register with Different Details
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

import '@/global.css';
import { useEffect } from 'react';
import { AppState, Text, View, ActivityIndicator } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { db } from '@/core/db/client';
import migrations from '../../drizzle/migrations';
import { syncEngine } from '@/core/sync/syncEngine';
import { AuthProvider, useAuth } from '@/core/auth/authContext';

function NavigationRoot() {
  const { session, isLoading } = useAuth();
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login' as any);
    } else if (session && inAuthGroup) {
      router.replace('/' as any);
    }
  }, [session, isLoading, segments]);

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerBackTitle: 'Back' }}>
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="index" options={{ title: 'Sync Pharma' }} />
      <Stack.Screen name="explore" options={{ title: 'Explore' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);

  useEffect(() => {
    if (!success) return;

    // Trigger sync on boot, network reconnect, and app foreground
    syncEngine.run();

    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        syncEngine.run();
      }
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncEngine.run();
      }
    });

    return () => {
      unsubscribeNet();
      appSub.remove();
    };
  }, [success]);

  if (error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
        <Text style={{ color: 'red', fontWeight: 'bold', fontSize: 16 }}>Database Migration Error</Text>
        <Text style={{ marginTop: 8, color: '#333' }}>{error.message}</Text>
      </View>
    );
  }

  if (!success) return null;

  return (
    <AuthProvider>
      <NavigationRoot />
    </AuthProvider>
  );
}

import '@/global.css';
import { useEffect, useState } from 'react';
import { AppState, Text, View, ActivityIndicator } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { initDatabase } from '@/core/db/client';
import migrations from '../../drizzle/migrations';
import { syncEngine } from '@/core/sync/syncEngine';
import { AuthProvider, useAuth } from '@/core/auth/authContext';

function NavigationRoot() {
  const { session, pendingRegistration, isLoading } = useAuth();
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (!session && !inAuthGroup) {
      if (pendingRegistration) {
        router.replace('/(auth)/verification' as any);
      } else {
        router.replace('/(auth)/login' as any);
      }
    } else if (session && inAuthGroup) {
      router.replace('/' as any);
    }
  }, [session, pendingRegistration, isLoading, segments]);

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
      <Stack.Screen
        name="index"
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen name="suppliers/index" options={{ headerShown: false }} />
      <Stack.Screen name="suppliers/add" options={{ headerShown: false }} />
      <Stack.Screen name="inventory/update" options={{ headerShown: false }} />
      <Stack.Screen name="bills/generate" options={{ headerShown: false }} />
      <Stack.Screen name="shelves/index" options={{ headerShown: false }} />
      <Stack.Screen name="shelves/manage" options={{ headerShown: false }} />
      <Stack.Screen name="staff/index" options={{ headerShown: false }} />
      <Stack.Screen name="reports/index" options={{ headerShown: false }} />
      <Stack.Screen name="reports/[type]" options={{ headerShown: false }} />
      <Stack.Screen name="shops/index" options={{ headerShown: false }} />
      <Stack.Screen name="explore" options={{ title: 'Explore' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [dbState, setDbState] = useState<{ success: boolean; error: Error | null }>({
    success: false,
    error: null,
  });

  useEffect(() => {
    let mounted = true;

    async function bootstrapDb() {
      try {
        const database = await initDatabase();
        await migrate(database, migrations);
        if (mounted) {
          setDbState({ success: true, error: null });
        }
      } catch (err: any) {
        console.error('Database migration error:', err);
        if (mounted) {
          setDbState({
            success: false,
            error: err instanceof Error ? err : new Error(String(err)),
          });
        }
      }
    }

    bootstrapDb();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!dbState.success) return;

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
  }, [dbState.success]);

  if (dbState.error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
        <Text style={{ color: 'red', fontWeight: 'bold', fontSize: 16 }}>Database Migration Error</Text>
        <Text style={{ marginTop: 8, color: '#333' }}>{dbState.error.message}</Text>
      </View>
    );
  }

  if (!dbState.success) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  return (
    <AuthProvider>
      <NavigationRoot />
    </AuthProvider>
  );
}

import React from 'react';
import { ScrollView, View, Text, Pressable } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ExploreScreen() {
  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <View className="bg-white rounded-2xl border border-slate-200 p-5 mb-4">
          <Text className="text-xl font-bold text-slate-900 mb-2">
            Sync Pharma
          </Text>
          <Text className="text-sm text-slate-600 leading-relaxed">
            Offline-First Pharmacy Management System supporting Pharmacy Owners,
            Managers, Counter Staff, and Customers with SQLite synchronization.
          </Text>
        </View>

        <Pressable
          onPress={() => router.replace('/' as any)}
          style={{ backgroundColor: '#00a86b' }}
          className="py-3.5 rounded-xl items-center"
        >
          <Text className="text-white text-sm font-bold">
            Return to Dashboard
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

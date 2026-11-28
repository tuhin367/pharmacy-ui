import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/core/auth/authContext';
import { createSupplier } from '@/features/suppliers/supplierService';

export default function AddSupplierScreen() {
  const { session } = useAuth();
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    NetInfo.fetch().then((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    const unsub = NetInfo.addEventListener((s) => {
      setIsOnline(Boolean(s.isConnected && s.isInternetReachable !== false));
    });
    return () => unsub();
  }, []);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [drugLicence, setDrugLicence] = useState('');
  const [physicalLocation, setPhysicalLocation] = useState('');
  const [percentage, setPercentage] = useState('20');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isVerified, setIsVerified] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Supplier name is required.');
      return;
    }
    if (!companyName.trim()) {
      setErrorMsg('Company name is required.');
      return;
    }
    if (!drugLicence.trim()) {
      setErrorMsg('Drug licence number is required.');
      return;
    }
    if (!physicalLocation.trim()) {
      setErrorMsg('Physical location is required.');
      return;
    }
    const parsedPct = Number(percentage);
    if (percentage.trim() === '' || Number.isNaN(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setErrorMsg('Percentage must be a valid number between 0 and 100.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Phone number is required.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Email address is required.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await createSupplier({
        name,
        company_name: companyName,
        drug_licence: drugLicence,
        physical_location: physicalLocation,
        percentage: parsedPct,
        is_verified: isVerified,
        phone,
        email,
      });

      if (!res.success) {
        setErrorMsg(res.message || 'Could not add supplier.');
        return;
      }

      Alert.alert(
        res.synced ? 'Supplier Added' : 'Saved Offline',
        res.message || 'Supplier has been added to your pharmacy.',
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#ebfdf6' }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        {/* Top Bar */}
        <View className="px-4 pt-2 pb-3 flex-row items-center">
          <Pressable
            hitSlop={8}
            onPress={() => router.back()}
            style={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderWidth: 1 }}
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
          >
            <Ionicons name="arrow-back" size={20} color="#0f172a" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-bold text-slate-900">
              Add New Supplier
            </Text>
            <Text className="text-xs text-slate-600" numberOfLines={1}>
              {session?.pharmacyName || 'Pharmacy'} • Owner Entry Form
            </Text>
          </View>
        </View>

        <ScrollView
          className="flex-1 px-4"
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          {!isOnline && (
            <View className="bg-amber-50 border border-amber-300 rounded-xl p-3 mb-4 flex-row items-center">
              <Ionicons name="cloud-offline-outline" size={18} color="#b45309" />
              <Text className="text-xs font-semibold text-amber-900 ml-2 flex-1">
                Offline Mode — Supplier will be saved locally and synced automatically when internet returns.
              </Text>
            </View>
          )}

          {errorMsg && (
            <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
              <Text className="text-xs font-semibold text-red-700">
                ⚠️ {errorMsg}
              </Text>
            </View>
          )}

          <View
            style={{ borderColor: '#86efac', borderWidth: 1 }}
            className="bg-white rounded-2xl p-5 mb-5"
          >
            <Text className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-3">
              SUPPLIER DETAILS
            </Text>

            {/* Name */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Supplier Name *
              </Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Syeed"
                placeholderTextColor="#94a3b8"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Company Name */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Company Name *
              </Text>
              <TextInput
                value={companyName}
                onChangeText={setCompanyName}
                placeholder="e.g. Square"
                placeholderTextColor="#94a3b8"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Drug Licence */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Drug Licence *
              </Text>
              <TextInput
                value={drugLicence}
                onChangeText={setDrugLicence}
                placeholder="e.g. DL-SUP-2026"
                placeholderTextColor="#94a3b8"
                autoCapitalize="characters"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Physical Location */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Physical Location *
              </Text>
              <TextInput
                value={physicalLocation}
                onChangeText={setPhysicalLocation}
                placeholder="e.g. 48 Mohakhali C/A, Dhaka"
                placeholderTextColor="#94a3b8"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Percentage */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Commission / Percentage (%) *
              </Text>
              <TextInput
                value={percentage}
                onChangeText={setPercentage}
                placeholder="e.g. 20"
                placeholderTextColor="#94a3b8"
                keyboardType="numeric"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Contact Section */}
            <Text className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider mb-3 mt-2">
              CONTACT INFORMATION
            </Text>

            {/* Phone */}
            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Phone Number *
              </Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 01811000099"
                placeholderTextColor="#94a3b8"
                keyboardType="phone-pad"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Email */}
            <View className="mb-4">
              <Text className="text-xs font-semibold text-slate-700 mb-1">
                Email Address *
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="e.g. syeed@square.com"
                placeholderTextColor="#94a3b8"
                keyboardType="email-address"
                autoCapitalize="none"
                className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
              />
            </View>

            {/* Verified Toggle */}
            <Pressable
              onPress={() => setIsVerified((prev) => !prev)}
              style={{
                borderColor: isVerified ? '#00a86b' : '#cbd5e1',
                backgroundColor: isVerified ? '#ecfdf5' : '#f8fafc',
                borderWidth: 1,
              }}
              className="rounded-xl p-3.5 flex-row items-center justify-between mb-5"
            >
              <View className="flex-1 mr-3">
                <Text className="text-xs font-bold text-slate-800">
                  Mark Supplier as Verified
                </Text>
                <Text className="text-[11px] text-slate-500 mt-0.5">
                  Toggle on if drug licence & identity are already verified.
                </Text>
              </View>
              <View
                style={{
                  backgroundColor: isVerified ? '#00a86b' : '#cbd5e1',
                }}
                className="w-11 h-6 rounded-full justify-center px-1"
              >
                <View
                  style={{
                    alignSelf: isVerified ? 'flex-end' : 'flex-start',
                  }}
                  className="w-4 h-4 rounded-full bg-white"
                />
              </View>
            </Pressable>

            {/* Submit Button */}
            <Pressable
              onPress={handleSubmit}
              disabled={submitting}
              style={{
                backgroundColor: '#00a86b',
                opacity: submitting ? 0.7 : 1,
              }}
              className="py-3.5 rounded-xl items-center justify-center"
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text className="text-white text-sm font-bold">
                  Save Supplier
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/core/auth/authContext';
import { PendingRegistrationPayload } from '@/core/sync/syncEngine';

type TabType = 'OWNER' | 'USER';
type DesignationType = 'staff' | 'customer';

export default function RegisterScreen() {
  const { registerOffline } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('OWNER');

  // Owner specific fields
  const [pharmacyName, setPharmacyName] = useState('');
  const [drugLicense, setDrugLicense] = useState('');
  const [storeAddress, setStoreAddress] = useState('');

  // Common personal fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // User specific fields
  const [designation, setDesignation] = useState<DesignationType>('staff');
  const [storeId, setStoreId] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = async () => {
    setErrorMsg(null);

    // Common validations
    if (!fullName.trim()) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Mobile Phone Number is required.');
      return;
    }
    if (!password) {
      setErrorMsg('Password is required.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    // Role specific validations
    if (activeTab === 'OWNER') {
      if (!pharmacyName.trim()) {
        setErrorMsg('Pharmacy / Store Name is required.');
        return;
      }
      if (!storeAddress.trim()) {
        setErrorMsg('Store Address is required.');
        return;
      }
    } else {
      if (designation === 'staff' && !storeId.trim()) {
        setErrorMsg('Store ID is required for staff account.');
        return;
      }
    }

    try {
      setLoading(true);

      const payload: PendingRegistrationPayload = {
        type: activeTab === 'OWNER' ? 'owner' : 'user',
        data: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          password,
          ...(activeTab === 'OWNER'
            ? {
                pharmacyName: pharmacyName.trim(),
                drugLicense: drugLicense.trim() || undefined,
                address: storeAddress.trim(),
              }
            : {
                designation,
                storeId: designation === 'staff' ? storeId.trim() : undefined,
              }),
        },
        registeredAt: Date.now(),
      };

      // Save registration offline in SQLite
      const res = await registerOffline(payload);

      if (!res.success) {
        setErrorMsg(res.message || 'Failed to save registration locally.');
        return;
      }

      // Navigate to Account Verification page
      router.replace('/(auth)/verification' as any);
    } catch (err: any) {
      setErrorMsg(err.message || 'An error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-slate-50"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="px-5 pt-8 pb-12 w-full max-w-md mx-auto">
          {/* Back to Sign In Link */}
          <Pressable
            hitSlop={8}
            onPress={() => router.replace('/(auth)/login' as any)}
            className="flex-row items-center mb-3"
          >
            <Text className="text-xs font-semibold text-sky-600">
              ← Back to Sign In
            </Text>
          </Pressable>

          {/* Screen Title */}
          <Text className="text-2xl font-bold text-slate-900 tracking-tight mb-4">
            Create an Account
          </Text>

          {/* Segmented Control Tabs */}
          <View className="bg-slate-200 p-1 rounded-xl flex-row mb-5">
            <Pressable
              onPress={() => {
                setActiveTab('OWNER');
                setErrorMsg(null);
              }}
              style={{
                backgroundColor: activeTab === 'OWNER' ? '#ffffff' : 'transparent',
                borderColor: activeTab === 'OWNER' ? '#e2e8f0' : 'transparent',
              }}
              className="flex-1 py-2.5 rounded-lg items-center justify-center border"
            >
              <Text
                style={{ color: activeTab === 'OWNER' ? '#0284c7' : '#475569' }}
                className="text-xs font-bold"
              >
                Pharmacy Owner
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setActiveTab('USER');
                setErrorMsg(null);
              }}
              style={{
                backgroundColor: activeTab === 'USER' ? '#ffffff' : 'transparent',
                borderColor: activeTab === 'USER' ? '#e2e8f0' : 'transparent',
              }}
              className="flex-1 py-2.5 rounded-lg items-center justify-center flex-row border"
            >
              <Text className="text-xs mr-1">👤</Text>
              <Text
                style={{ color: activeTab === 'USER' ? '#0284c7' : '#475569' }}
                className="text-xs font-bold"
              >
                User
              </Text>
            </Pressable>
          </View>

          {/* Error Banner */}
          {errorMsg && (
            <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
              <Text className="text-xs font-medium text-red-700 leading-relaxed">
                ⚠️ {errorMsg}
              </Text>
            </View>
          )}

          {/* Main Form Container Card */}
          <View className="bg-white rounded-2xl border border-slate-200 p-5 mb-6">
            {/* ========================================================== */}
            {/* PHARMACY OWNER TAB CONTENT                                 */}
            {/* ========================================================== */}
            {activeTab === 'OWNER' && (
              <>
                {/* SECTION 1: STORE INFORMATION */}
                <Text className="text-sky-800 text-[11px] font-bold tracking-wider mb-3">
                  STORE INFORMATION
                </Text>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Pharmacy / Store Name *
                  </Text>
                  <TextInput
                    value={pharmacyName}
                    onChangeText={setPharmacyName}
                    placeholder="Enter pharmacy name"
                    placeholderTextColor="#94a3b8"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Drug License / Reg Number
                  </Text>
                  <TextInput
                    value={drugLicense}
                    onChangeText={setDrugLicense}
                    placeholder="Enter license number (optional)"
                    placeholderTextColor="#94a3b8"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-4">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Store Address *
                  </Text>
                  <TextInput
                    value={storeAddress}
                    onChangeText={setStoreAddress}
                    placeholder="Street, District / City"
                    placeholderTextColor="#94a3b8"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                {/* SECTION 2: PERSONAL INFORMATION */}
                <Text className="text-sky-800 text-[11px] font-bold tracking-wider mb-3 mt-2">
                  PERSONAL INFORMATION
                </Text>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </Text>
                  <TextInput
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Enter your full name"
                    placeholderTextColor="#94a3b8"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Mobile Phone Number *
                  </Text>
                  <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="01700000000"
                    placeholderTextColor="#94a3b8"
                    keyboardType="phone-pad"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Email Address (Optional)
                  </Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor="#94a3b8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <View className="flex-row justify-between items-center mb-1">
                    <Text className="text-xs font-semibold text-slate-700">
                      Password
                    </Text>
                    <Pressable
                      hitSlop={8}
                      onPress={() => setShowPassword(!showPassword)}
                    >
                      <Text className="text-xs font-semibold text-sky-600">
                        {showPassword ? 'Hide' : 'Show'}
                      </Text>
                    </Pressable>
                  </View>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter password"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!showPassword}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Confirm Password
                  </Text>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Confirm password"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!showPassword}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                {/* Submit Button */}
                <Pressable
                  onPress={handleRegister}
                  disabled={loading}
                  style={{ opacity: loading ? 0.7 : 1 }}
                  className="py-3.5 rounded-xl items-center justify-center bg-[#0284c7] active:bg-sky-700"
                >
                  {loading ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text className="text-white font-bold text-sm tracking-wide">
                      Register Pharmacy & Owner Account
                    </Text>
                  )}
                </Pressable>
              </>
            )}

            {/* ========================================================== */}
            {/* USER TAB CONTENT (Staff / Customer)                         */}
            {/* ========================================================== */}
            {activeTab === 'USER' && (
              <>
                <Text className="text-sky-800 text-[11px] font-bold tracking-wider mb-3">
                  PERSONAL INFORMATION
                </Text>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </Text>
                  <TextInput
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Enter your full name"
                    placeholderTextColor="#94a3b8"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Mobile Phone Number *
                  </Text>
                  <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="01700000000"
                    placeholderTextColor="#94a3b8"
                    keyboardType="phone-pad"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Email Address (Optional)
                  </Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    placeholderTextColor="#94a3b8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-3.5">
                  <View className="flex-row justify-between items-center mb-1">
                    <Text className="text-xs font-semibold text-slate-700">
                      Password
                    </Text>
                    <Pressable
                      hitSlop={8}
                      onPress={() => setShowPassword(!showPassword)}
                    >
                      <Text className="text-xs font-semibold text-sky-600">
                        {showPassword ? 'Hide' : 'Show'}
                      </Text>
                    </Pressable>
                  </View>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter password"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!showPassword}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                <View className="mb-4">
                  <Text className="text-xs font-semibold text-slate-700 mb-1">
                    Confirm Password
                  </Text>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Confirm password"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!showPassword}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 bg-white text-sm"
                  />
                </View>

                {/* Store ID container for Staff */}
                {designation === 'staff' && (
                  <View className="border border-sky-300 rounded-xl p-3.5 bg-sky-50/40 mb-4">
                    <Text className="text-xs font-semibold text-sky-900 mb-1.5">
                      Store ID *
                    </Text>
                    <TextInput
                      value={storeId}
                      onChangeText={setStoreId}
                      placeholder="e.g. STORE-001 or pharmacy code"
                      placeholderTextColor="#94a3b8"
                      className="border border-sky-200 rounded-lg px-3 py-2 text-slate-900 bg-white text-sm"
                    />
                  </View>
                )}

                {/* SELECT DESIGNATION RADIO BUTTONS */}
                <Text className="text-sky-800 text-[11px] font-bold tracking-wider mb-2.5 mt-1">
                  SELECT DESIGNATION
                </Text>

                {/* Option 1: Staff */}
                <Pressable
                  onPress={() => setDesignation('staff')}
                  style={{
                    borderColor: designation === 'staff' ? '#0ea5e9' : '#cbd5e1',
                    backgroundColor: designation === 'staff' ? '#f0f9ff' : '#ffffff',
                  }}
                  className="border rounded-xl p-3.5 mb-2.5 flex-row items-center"
                >
                  <View
                    style={{
                      borderColor: designation === 'staff' ? '#0284c7' : '#94a3b8',
                      backgroundColor: designation === 'staff' ? '#0284c7' : '#ffffff',
                    }}
                    className="w-5 h-5 rounded-full border items-center justify-center mr-3"
                  >
                    {designation === 'staff' && (
                      <View className="w-2 h-2 rounded-full bg-white" />
                    )}
                  </View>
                  <Text className="text-sm font-semibold text-slate-800">
                    Staff
                  </Text>
                </Pressable>

                {/* Option 2: Customer */}
                <Pressable
                  onPress={() => setDesignation('customer')}
                  style={{
                    borderColor: designation === 'customer' ? '#0ea5e9' : '#cbd5e1',
                    backgroundColor: designation === 'customer' ? '#f0f9ff' : '#ffffff',
                  }}
                  className="border rounded-xl p-3.5 mb-5 flex-row items-center"
                >
                  <View
                    style={{
                      borderColor: designation === 'customer' ? '#0284c7' : '#94a3b8',
                      backgroundColor: designation === 'customer' ? '#0284c7' : '#ffffff',
                    }}
                    className="w-5 h-5 rounded-full border items-center justify-center mr-3"
                  >
                    {designation === 'customer' && (
                      <View className="w-2 h-2 rounded-full bg-white" />
                    )}
                  </View>
                  <Text className="text-sm font-semibold text-slate-800">
                    Customer
                  </Text>
                </Pressable>

                {/* Submit Button */}
                <Pressable
                  onPress={handleRegister}
                  disabled={loading}
                  style={{ opacity: loading ? 0.7 : 1 }}
                  className="py-3.5 rounded-xl items-center justify-center bg-[#0284c7] active:bg-sky-700"
                >
                  {loading ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text className="text-white font-bold text-sm tracking-wide">
                      {designation === 'staff'
                        ? 'Register Staff Account'
                        : 'Register Customer Account'}
                    </Text>
                  )}
                </Pressable>
              </>
            )}
          </View>

          {/* Footer Link */}
          <View className="flex-row justify-center items-center">
            <Text className="text-xs text-slate-500">
              Already have an account?{' '}
            </Text>
            <Pressable
              hitSlop={8}
              onPress={() => router.replace('/(auth)/login' as any)}
            >
              <Text className="text-xs font-bold text-sky-600">
                Sign In
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

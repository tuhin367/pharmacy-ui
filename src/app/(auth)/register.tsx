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
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useAuth, RegisterPayload } from '@/core/auth/authContext';

export default function RegisterScreen() {
  const { register } = useAuth();
  const [role, setRole] = useState<'owner' | 'staff'>('owner');

  // User fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Pharmacy fields (for owner)
  const [pharmacyName, setPharmacyName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [address, setAddress] = useState('');

  // Staff fields
  const [designation, setDesignation] = useState('Stuff');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = async () => {
    // Validation
    if (!fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Please enter your contact mobile number.');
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

    if (role === 'owner') {
      if (!pharmacyName.trim()) {
        setErrorMsg('Please enter your pharmacy name.');
        return;
      }
      if (!address.trim()) {
        setErrorMsg('Please enter your pharmacy address.');
        return;
      }
    }

    setErrorMsg(null);
    setLoading(true);

    try {
      const payload: RegisterPayload = {
        fullName,
        phone,
        email: email.trim() || undefined,
        password,
        role,
        pharmacyName: role === 'owner' ? pharmacyName : undefined,
        licenseNumber: role === 'owner' ? licenseNumber : undefined,
        address: role === 'owner' ? address : undefined,
        designation: role === 'staff' ? designation : 'Owner',
      };

      const res = await register(payload);
      if (res.success) {
        router.replace('/');
      } else {
        setErrorMsg(res.message || 'Registration failed.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-slate-50"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-4 pb-10">
          {/* Header */}
          <View className="mb-5">
            <Pressable
              className="mb-3 self-start"
              onPress={() => router.back()}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text className="text-sm font-semibold text-sky-600">
                ← Back to Sign In
              </Text>
            </Pressable>
            <Text className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Register Pharmacy Account
            </Text>
           
          </View>

          {/* Role Segmented Selector */}
          <View className="flex-row bg-slate-200 rounded-xl p-1 mb-5">
            <Pressable
              className={`flex-1 py-2.5 items-center rounded-lg ${
                role === 'owner' ? 'bg-white' : 'bg-transparent'
              }`}
              onPress={() => {
                setRole('owner');
                setErrorMsg(null);
              }}
            >
              <Text
                className={`text-xs ${
                  role === 'owner'
                    ? 'text-sky-600 font-bold'
                    : 'text-slate-600 font-semibold'
                }`}
              >
                 Pharmacy Owner
              </Text>
            </Pressable>
            <Pressable
              className={`flex-1 py-2.5 items-center rounded-lg ${
                role === 'staff' ? 'bg-white' : 'bg-transparent'
              }`}
              onPress={() => {
                setRole('staff');
                setErrorMsg(null);
              }}
            >
              <Text
                className={`text-xs ${
                  role === 'staff'
                    ? 'text-sky-600 font-bold'
                    : 'text-slate-600 font-semibold'
                }`}
              >
                 Counter Staff
              </Text>
            </Pressable>
          </View>

          {/* Form Card */}
          <View className="bg-white rounded-2xl p-5 border border-slate-200">
            {errorMsg ? (
              <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
                <Text className="text-xs font-semibold text-red-700">
                  ⚠️ {errorMsg}
                </Text>
              </View>
            ) : null}

            {/* Owner Pharmacy Fields */}
            {role === 'owner' ? (
              <>
                <Text className="text-xs font-bold text-sky-700 uppercase tracking-wider mb-3.5 pb-1.5 border-b border-slate-100">
                  Pharmacy Information
                </Text>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                     Store Name 
                  </Text>
                  <TextInput
                    className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                   
                    placeholderTextColor="#94a3b8"
                    value={pharmacyName}
                    onChangeText={setPharmacyName}
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                    Drug License / Reg Number
                  </Text>
                  <TextInput
                    className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                    
                    placeholderTextColor="#94a3b8"
                    value={licenseNumber}
                    onChangeText={setLicenseNumber}
                  />
                </View>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                    Store Address 
                  </Text>
                  <TextInput
                    className="h-16 border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 bg-slate-50"
                    
                    placeholderTextColor="#94a3b8"
                    value={address}
                    onChangeText={setAddress}
                    multiline
                    numberOfLines={2}
                    textAlignVertical="top"
                  />
                </View>
              </>
            ) : (
              <>
                <Text className="text-xs font-bold text-sky-700 uppercase tracking-wider mb-3.5 pb-1.5 border-b border-slate-100">
                  Staff Details
                </Text>

                <View className="mb-3.5">
                  <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                    Designation 
                  </Text>
                  <TextInput
                    className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                   
                    placeholderTextColor="#94a3b8"
                    value={designation}
                    onChangeText={setDesignation}
                  />
                </View>
              </>
            )}

            {/* Personal Information */}
            <Text className="text-xs font-bold text-sky-700 uppercase tracking-wider mt-2 mb-3.5 pb-1.5 border-b border-slate-100">
              Personal & Credentials
            </Text>

            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Full Name 
              </Text>
              <TextInput
                className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                
                placeholderTextColor="#94a3b8"
                value={fullName}
                onChangeText={setFullName}
              />
            </View>

            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Mobile Phone Number *
              </Text>
              <TextInput
                className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                
                placeholderTextColor="#94a3b8"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
            </View>

            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Email Address (Optional)
              </Text>
              <TextInput
                className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
               
                placeholderTextColor="#94a3b8"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View className="mb-3.5">
              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-xs font-semibold text-slate-700">
                  Password 
                </Text>
                <Pressable onPress={() => setShowPassword(!showPassword)}>
                  <Text className="text-xs font-semibold text-sky-600">
                    {showPassword ? 'Hide' : 'Show'}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
               
                placeholderTextColor="#94a3b8"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
            </View>

            <View className="mb-3.5">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Confirm Password 
              </Text>
              <TextInput
                className="h-11 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
               
                placeholderTextColor="#94a3b8"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
            </View>

            {/* Register Button */}
            <Pressable
              className={`bg-sky-600 h-12 rounded-xl items-center justify-center mt-3 ${
                loading ? 'opacity-60' : 'active:bg-sky-700'
              }`}
              onPress={handleRegister}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text className="text-white text-sm font-bold">
                  {role === 'owner' ? 'Register Pharmacy & Account' : 'Register Staff Account'}
                </Text>
              )}
            </Pressable>
          </View>

          {/* Footer */}
          <View className="flex-row justify-center items-center mt-6">
            <Text className="text-sm text-slate-500">
              Already have an account?
            </Text>
            <Pressable onPress={() => router.replace('/(auth)/login' as any)}>
              <Text className="text-sm font-bold text-sky-600 ml-1.5">
                Sign In
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

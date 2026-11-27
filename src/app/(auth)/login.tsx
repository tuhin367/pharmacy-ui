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
import { router } from 'expo-router';
import { useAuth } from '@/core/auth/authContext';

export default function LoginScreen() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!identifier.trim() || !password) {
      setErrorMsg('Please enter both your mobile phone / email and password.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);

      const res = await login(identifier, password);

      if (res.requireVerification) {
        // Redirect to Account Verification screen with notice
        router.replace('/(auth)/verification' as any);
        return;
      }

      if (!res.success) {
        setErrorMsg(res.message || 'Invalid credentials. Please try again.');
        return;
      }

      // Successfully authenticated
      router.replace('/' as any);
    } catch (err: any) {
      setErrorMsg(err.message || 'Login failed. Please check your credentials.');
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
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="px-6 py-10 w-full max-w-md mx-auto">
          {/* Top Brand Header */}
          <View className="items-center mb-6">
            <View className="w-14 h-14 bg-sky-100 rounded-2xl items-center justify-center mb-3.5 border border-sky-200">
              <Text className="text-2xl">💊</Text>
            </View>
            <Text className="text-2xl font-bold text-slate-900 tracking-tight">
              Sync Pharma
            </Text>
            <Text className="text-xs font-medium text-slate-500 mt-1">
              Secure Centralized Authentication
            </Text>
          </View>

          {/* Sign In Card */}
          <View className="bg-white rounded-2xl border border-slate-200 p-6">
            <Text className="text-lg font-bold text-slate-900 mb-1">
              Account Sign In
            </Text>
            <Text className="text-xs text-slate-500 mb-5 leading-relaxed">
              Enter your registered mobile number or email and password to authenticate with the server.
            </Text>

            {/* Error Banner */}
            {errorMsg && (
              <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
                <Text className="text-xs font-medium text-red-700 leading-relaxed">
                  ⚠️ {errorMsg}
                </Text>
              </View>
            )}

            {/* Mobile Phone or Email Field */}
            <View className="mb-4">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Mobile Phone or Email *
              </Text>
              <TextInput
                value={identifier}
                onChangeText={(text) => {
                  setIdentifier(text);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="e.g. 01700000000 or user@pharmacy.com"
                placeholderTextColor="#94a3b8"
                autoCapitalize="none"
                keyboardType="email-address"
                className="border border-slate-300 rounded-xl px-3.5 py-3 text-slate-900 bg-white text-sm"
              />
            </View>

            {/* Password Field */}
            <View className="mb-6">
              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-xs font-semibold text-slate-700">
                  Password *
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
                onChangeText={(text) => {
                  setPassword(text);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Enter your password"
                placeholderTextColor="#94a3b8"
                secureTextEntry={!showPassword}
                className="border border-slate-300 rounded-xl px-3.5 py-3 text-slate-900 bg-white text-sm"
              />
            </View>

            {/* Sign In Button */}
            <Pressable
              onPress={handleSignIn}
              disabled={loading}
              style={{ opacity: loading ? 0.7 : 1 }}
              className="py-3.5 rounded-xl items-center justify-center bg-[#0284c7] active:bg-sky-700"
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text className="text-white font-bold text-sm tracking-wide">
                  Sign In
                </Text>
              )}
            </Pressable>
          </View>

          {/* Footer Navigation */}
          <View className="flex-row justify-center items-center mt-7">
            <Text className="text-xs text-slate-500">
              Don't have an account yet?{' '}
            </Text>
            <Pressable
              hitSlop={8}
              onPress={() => router.push('/(auth)/register' as any)}
            >
              <Text className="text-xs font-bold text-sky-600">
                Register
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

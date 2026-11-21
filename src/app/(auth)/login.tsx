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
import { useAuth } from '@/core/auth/authContext';

export default function LoginScreen() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!identifier.trim()) {
      setErrorMsg('Please enter your mobile phone number or email.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setErrorMsg(null);
    setLoading(true);

    try {
      const res = await login(identifier, password);
      if (res.success) {
        router.replace('/');
      } else {
        setErrorMsg(res.message || 'Login failed. Please check your credentials.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await login('admin', 'demo123');
      if (res.success) {
        router.replace('/');
      }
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
        <View className="flex-1 justify-center px-5 py-8">
          {/* Brand Header */}
          <View className="items-center mb-6">
            <View className="w-16 h-16 rounded-2xl bg-sky-100 items-center justify-center mb-3 border border-sky-200">
              <Text className="text-3xl">💊</Text>
            </View>
            <Text className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Sync Pharma
            </Text>
            
          </View>

          {/* Card Form */}
          <View className="bg-white rounded-2xl p-6 border border-slate-200">
            <Text className="text-lg font-bold text-slate-900">
              Pharmacist Sign In
            </Text>
            

            {errorMsg ? (
              <View className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
                <Text className="text-xs font-semibold text-red-700">
                   {errorMsg}
                </Text>
              </View>
            ) : null}

            {/* Identifier Input */}
            <View className="mb-4">
              <Text className="text-xs font-semibold text-slate-700 mb-1.5">
                Mobile Phone or Email
              </Text>
              <TextInput
                className="h-12 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
                
                placeholderTextColor="#94a3b8"
                value={identifier}
                onChangeText={(text) => {
                  setIdentifier(text);
                  setErrorMsg(null);
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                returnKeyType="next"
              />
            </View>

            {/* Password Input */}
            <View className="mb-4">
              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-xs font-semibold text-slate-700">
                  Password
                </Text>
                <Pressable
                  onPress={() => setShowPassword(!showPassword)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text className="text-xs font-semibold text-sky-600">
                    {showPassword ? 'Hide' : 'Show'}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                className="h-12 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 bg-slate-50"
               
                placeholderTextColor="#94a3b8"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setErrorMsg(null);
                }}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
            </View>

            {/* Sign In Button */}
            <Pressable
              className={`bg-sky-600 h-12 rounded-xl items-center justify-center mt-2 ${
                loading ? 'opacity-60' : 'active:bg-sky-700'
              }`}
              onPress={handleLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Text className="text-white text-sm font-bold">
                  Sign In
                </Text>
              )}
            </Pressable>

            {/* Divider */}
            <View className="flex-row items-center my-4">
              <View className="flex-1 h-[1px] bg-slate-200" />
              <Text className="mx-2.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                or quick start
              </Text>
              <View className="flex-1 h-[1px] bg-slate-200" />
            </View>

            {/* Demo Button */}
            <Pressable
              className="bg-slate-100 h-11 rounded-xl items-center justify-center border border-slate-300 active:bg-slate-200"
              onPress={handleDemoLogin}
              disabled={loading}
            >
              <Text className="text-slate-700 text-xs font-semibold">
                ⚡ Sign In as Demo Pharmacist
              </Text>
            </Pressable>
          </View>

          {/* Footer Link to Register */}
          <View className="flex-row justify-center items-center mt-6">
            <Text className="text-sm text-slate-500">
              New pharmacy or counter staff?
            </Text>
            <Pressable
              onPress={() => router.push('/(auth)/register' as any)}
              className="ml-1.5"
            >
              <Text className="text-sm font-bold text-sky-600">
                Create Account
              </Text>
            </Pressable>
          </View>

          {/* Offline Badge */}
          
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

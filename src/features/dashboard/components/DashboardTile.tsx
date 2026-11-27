import React from 'react';
import { Pressable, Text, View, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DashboardThemeVariant, DashboardTileItem } from '../types';

interface DashboardTileProps {
  item: DashboardTileItem;
  themeVariant: DashboardThemeVariant;
  onPress: () => void;
  wide?: boolean;
}

export function DashboardTile({
  item,
  themeVariant,
  onPress,
  wide = false,
}: DashboardTileProps) {
  const isCream = themeVariant === 'cream';
  const cardBg = isCream ? '#fffaf3' : '#ffffff';
  const cardBorder = isCream ? '#e6d3be' : '#4ade80';

  if (wide) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => ({
          backgroundColor: cardBg,
          borderColor: cardBorder,
          borderWidth: 1.2,
          opacity: pressed ? 0.85 : 1,
        })}
        className="rounded-2xl px-4 py-4 flex-row items-center"
      >
        <View className="w-14 h-12 items-center justify-center mr-3">
          {item.image ? (
            <Image
              source={item.image}
              style={{ width: 48, height: 48 }}
              resizeMode="contain"
            />
          ) : item.iconName ? (
            <Ionicons
              name={item.iconName}
              size={34}
              color={item.iconColor || (isCream ? '#b45309' : '#16a34a')}
            />
          ) : null}
        </View>
        <Text className="text-xs font-semibold text-slate-800 flex-1">
          {item.label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: cardBg,
        borderColor: cardBorder,
        borderWidth: 1.2,
        opacity: pressed ? 0.85 : 1,
        height: 112,
      })}
      className="rounded-2xl px-2 py-3 items-center justify-center"
    >
      <View className="h-12 w-12 items-center justify-center mb-1.5">
        {item.image ? (
          <Image
            source={item.image}
            style={{ width: 42, height: 42 }}
            resizeMode="contain"
          />
        ) : item.iconName ? (
          <Ionicons
            name={item.iconName}
            size={34}
            color={item.iconColor || (isCream ? '#b45309' : '#16a34a')}
          />
        ) : null}
      </View>
      <Text
        numberOfLines={2}
        className="text-[11px] font-medium text-slate-800 text-center leading-tight"
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

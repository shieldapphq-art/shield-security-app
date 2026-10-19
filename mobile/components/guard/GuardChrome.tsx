/**
 * Shared flat UI for guard-facing tab screens (Explore, Account, Payments).
 */

import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";

export const GUARD_TAB_BAR_SPACE = 120;

export function GuardScreenHeader({
  title,
  subtitle,
  action,
  insetTop = true,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  insetTop?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        guardStyles.headerWrap,
        insetTop && { paddingTop: insets.top + spacing.lg },
      ]}
    >
      <View style={guardStyles.headerRow}>
        <View style={guardStyles.headerText}>
          <Text style={guardStyles.title}>{title}</Text>
          {subtitle ? <Text style={guardStyles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
    </View>
  );
}

export function GuardPrimaryButton({
  label,
  onPress,
  compact,
  disabled,
}: {
  label: string;
  onPress: () => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      disabled={disabled}
      style={[
        guardStyles.primaryBtn,
        compact && guardStyles.primaryBtnCompact,
        disabled && guardStyles.primaryBtnDisabled,
      ]}
    >
      <Text style={guardStyles.primaryBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function GuardSurface({
  children,
  onPress,
  style,
  accent,
  danger,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
  accent?: boolean;
  danger?: boolean;
}) {
  const borderColor = danger
    ? "rgba(239, 68, 68, 0.4)"
    : accent
      ? "rgba(0, 212, 170, 0.35)"
      : colors.border;

  const bg = danger
    ? colors.errorSoft
    : accent
      ? colors.accentSoft
      : colors.surfaceElevated;

  const inner = (
    <View style={[guardStyles.surface, { borderColor, backgroundColor: bg }, style]}>
      {children}
    </View>
  );

  if (!onPress) return inner;
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress}>
      {inner}
    </TouchableOpacity>
  );
}

export function GuardSearchField({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) {
  return (
    <View style={guardStyles.searchWrap}>
      <Text style={guardStyles.searchIcon}>⌕</Text>
      <TextInput
        style={guardStyles.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        clearButtonMode="while-editing"
      />
    </View>
  );
}

export function GuardFilterPills<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={guardStyles.filters}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[guardStyles.chip, active && guardStyles.chipActive]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.85}
          >
            <Text style={[guardStyles.chipText, active && guardStyles.chipTextActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function GuardSectionTitle({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={guardStyles.sectionHeader}>
      <Text style={guardStyles.sectionTitle}>{title}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={guardStyles.sectionAction}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const guardStyles = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  headerText: { flex: 1 },
  title: {
    ...typography.display,
    color: colors.text,
  },
  subtitle: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: 4,
  },
  primaryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    alignItems: "center",
    backgroundColor: colors.accent,
  },
  primaryBtnCompact: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  primaryBtnDisabled: { opacity: 0.5 },
  primaryBtnText: {
    ...typography.label,
    color: colors.textInverse,
    fontWeight: "700",
  },
  surface: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.lg,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  searchIcon: {
    fontSize: 18,
    color: colors.textMuted,
    marginRight: spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 13,
    color: colors.text,
    ...typography.body,
  },
  filters: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textInverse,
    fontWeight: "700",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.title,
    color: colors.text,
  },
  sectionAction: {
    ...typography.label,
    color: colors.accent,
    fontWeight: "600",
  },
});

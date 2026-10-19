/**
 * Shared layout + surface components for agency mobile screens.
 * Flat operational UI — solid surfaces, minimal decoration.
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
  type StyleProp,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";

export const AGENCY_TAB_BAR_SPACE = 120;

// ---------------------------------------------------------------------------
// Stack screens (push routes outside the tab shell)
// ---------------------------------------------------------------------------

export function AgencyStackShell({ children }: { children: React.ReactNode }) {
  return <View style={chromeStyles.stackShell}>{children}</View>;
}

export function AgencyStackHeader({
  backLabel,
  onBack,
  eyebrow,
  title,
  subtitle,
  action,
}: {
  backLabel: string;
  onBack: () => void;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[chromeStyles.headerWrap, { paddingTop: insets.top + spacing.sm }]}>
      <TouchableOpacity onPress={onBack} style={chromeStyles.backBtn} hitSlop={8}>
        <Text style={chromeStyles.backLabel}>← {backLabel}</Text>
      </TouchableOpacity>
      <View style={chromeStyles.headerRow}>
        <View style={chromeStyles.headerText}>
          {eyebrow ? <Text style={chromeStyles.eyebrow}>{eyebrow}</Text> : null}
          <Text style={chromeStyles.title}>{title}</Text>
          {subtitle ? <Text style={chromeStyles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
    </View>
  );
}

export function AgencySegmentTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View style={chromeStyles.segmentRow}>
      {tabs.map((t) => {
        const active = t.key === value;
        return (
          <TouchableOpacity
            key={t.key}
            style={[chromeStyles.segment, active && chromeStyles.segmentActive]}
            onPress={() => onChange(t.key)}
            activeOpacity={0.85}
          >
            <Text style={[chromeStyles.segmentText, active && chromeStyles.segmentTextActive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen header (tab screens)
// ---------------------------------------------------------------------------

export function AgencyScreenHeader({
  eyebrow,
  title,
  subtitle,
  action,
  insetTop = true,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  insetTop?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        chromeStyles.headerWrap,
        insetTop && { paddingTop: insets.top + spacing.lg },
      ]}
    >
      <View style={chromeStyles.headerRow}>
        <View style={chromeStyles.headerText}>
          {eyebrow ? <Text style={chromeStyles.eyebrow}>{eyebrow}</Text> : null}
          <Text style={chromeStyles.title}>{title}</Text>
          {subtitle ? <Text style={chromeStyles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
    </View>
  );
}

export function AgencyPrimaryButton({
  label,
  onPress,
  compact,
}: {
  label: string;
  onPress: () => void;
  compact?: boolean;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[chromeStyles.primaryBtn, compact && chromeStyles.primaryBtnCompact]}
    >
      <Text style={chromeStyles.primaryBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

export function AgencySectionTitle({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={chromeStyles.sectionHeader}>
      <Text style={chromeStyles.sectionTitle}>{title}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={chromeStyles.sectionAction}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function AgencyGroupLabel({ label }: { label: string }) {
  return <Text style={chromeStyles.groupLabel}>{label}</Text>;
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

export function AgencySurface({
  children,
  onPress,
  style,
  accent,
  danger,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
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
    <View style={[chromeStyles.surface, { borderColor, backgroundColor: bg }, style]}>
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

export function AgencyStatTile({
  label,
  value,
  tone = "default",
  onPress,
}: {
  label: string;
  value: number | string;
  tone?: "default" | "accent" | "warn";
  onPress?: () => void;
}) {
  const valueColor =
    tone === "accent"
      ? colors.accent
      : tone === "warn"
        ? colors.warning
        : colors.text;

  const body = (
    <View style={chromeStyles.statTile}>
      <Text style={[chromeStyles.statValue, { color: valueColor }]}>{value}</Text>
      <Text style={chromeStyles.statLabel}>{label}</Text>
    </View>
  );

  if (!onPress) return body;
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={chromeStyles.statTileWrap}>
      {body}
    </TouchableOpacity>
  );
}

export function AgencyQuickAction({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={chromeStyles.quickAction} activeOpacity={0.85} onPress={onPress}>
      <Text style={chromeStyles.quickIcon}>{icon}</Text>
      <Text style={chromeStyles.quickLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export function AgencySearchField({
  value,
  onChangeText,
  placeholder,
  inset = true,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  inset?: boolean;
}) {
  return (
    <View style={[chromeStyles.searchWrap, !inset && chromeStyles.searchWrapFlush]}>
      <Text style={chromeStyles.searchIcon}>🔍</Text>
      <TextInput
        style={chromeStyles.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        clearButtonMode="while-editing"
      />
    </View>
  );
}

export function AgencyFilterPills<T extends string>({
  options,
  value,
  onChange,
  flush,
  /** Stretch pills evenly across the row (matches segment tab alignment). */
  distribute,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  flush?: boolean;
  distribute?: boolean;
}) {
  if (distribute) {
    return (
      <View
        style={[
          chromeStyles.filtersDistribute,
          flush && chromeStyles.filtersDistributeFlush,
        ]}
      >
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[
                chromeStyles.chip,
                chromeStyles.chipDistribute,
                active && chromeStyles.chipActive,
              ]}
              onPress={() => onChange(opt.key)}
              activeOpacity={0.85}
            >
              <Text
                style={[chromeStyles.chipText, active && chromeStyles.chipTextActive]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={chromeStyles.filtersScroll}
      contentContainerStyle={[chromeStyles.filters, flush && chromeStyles.filtersFlush]}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[chromeStyles.chip, active && chromeStyles.chipActive]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.85}
          >
            <Text
              style={[chromeStyles.chipText, active && chromeStyles.chipTextActive]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function AgencyMenuGroup({ children }: { children: React.ReactNode }) {
  return <View style={chromeStyles.menuGroup}>{children}</View>;
}

export function AgencyMenuItem({
  icon,
  label,
  hint,
  badge,
  onPress,
  last,
}: {
  icon: string;
  label: string;
  hint?: string;
  badge?: number;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[chromeStyles.menuRow, !last && chromeStyles.menuRowBorder]}
      activeOpacity={0.75}
      onPress={onPress}
    >
      <View style={chromeStyles.menuIconWrap}>
        <Text style={chromeStyles.menuIcon}>{icon}</Text>
      </View>
      <Text style={chromeStyles.menuLabel}>{label}</Text>
      {badge !== undefined && badge > 0 ? (
        <View style={chromeStyles.menuBadge}>
          <Text style={chromeStyles.menuBadgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
      {hint ? <Text style={chromeStyles.menuHint}>{hint}</Text> : null}
      <Text style={chromeStyles.chevron}>›</Text>
    </TouchableOpacity>
  );
}

export function AgencyEmptyState({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <AgencySurface style={chromeStyles.emptyState}>
      <Text style={chromeStyles.emptyTitle}>{title}</Text>
      {body ? <Text style={chromeStyles.emptyBody}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <AgencyPrimaryButton label={actionLabel} onPress={onAction} compact />
      ) : null}
    </AgencySurface>
  );
}

export function AgencyCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <View style={chromeStyles.countBadge}>
      <Text style={chromeStyles.countBadgeText}>{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const chromeStyles = StyleSheet.create({
  stackShell: { flex: 1, backgroundColor: colors.background },
  backBtn: { paddingVertical: spacing.sm, alignSelf: "flex-start", marginBottom: spacing.xs },
  backLabel: { ...typography.label, color: colors.accent, fontWeight: "600" },
  segmentRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  segment: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 40,
  },
  segmentActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  segmentText: { fontSize: 13, fontWeight: "600", color: colors.textSecondary },
  segmentTextActive: { color: colors.textInverse, fontWeight: "700" },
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
  eyebrow: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: 4,
  },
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
    minWidth: 96,
    alignItems: "center",
    backgroundColor: colors.accent,
  },
  primaryBtnCompact: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  primaryBtnText: {
    ...typography.label,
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
  groupLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  surface: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.lg,
  },
  statTileWrap: { flex: 1 },
  statTile: {
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  statValue: {
    ...typography.display,
    fontSize: 28,
    lineHeight: 34,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
  quickAction: {
    width: "47.5%",
    flexGrow: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    padding: spacing.lg,
    alignItems: "center",
  },
  quickIcon: { fontSize: 24, marginBottom: spacing.xs },
  quickLabel: { ...typography.label, color: colors.text, textAlign: "center" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  searchWrapFlush: {
    marginHorizontal: 0,
    marginTop: 0,
  },
  searchIcon: { fontSize: 16, marginRight: spacing.sm, opacity: 0.7 },
  searchInput: {
    flex: 1,
    paddingVertical: 13,
    color: colors.text,
    ...typography.body,
  },
  filtersScroll: {
    flexGrow: 0,
  },
  filters: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  filtersDistribute: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingBottom: spacing.xs,
    alignItems: "center",
    justifyContent: "center",
  },
  filtersFlush: {
    paddingHorizontal: 0,
    marginTop: 0,
    paddingBottom: 0,
  },
  filtersDistributeFlush: {
    marginTop: 0,
    paddingBottom: 0,
  },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 36,
  },
  chipDistribute: {
    flex: 1,
    paddingHorizontal: spacing.sm,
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
  menuGroup: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
  },
  menuRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  menuIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  menuIcon: { fontSize: 18 },
  menuLabel: { ...typography.body, color: colors.text, flex: 1, fontWeight: "500" },
  menuHint: { ...typography.caption, color: colors.textMuted },
  menuBadge: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.error,
    alignItems: "center",
  },
  menuBadgeText: { fontSize: 11, fontWeight: "800", color: colors.text },
  chevron: { ...typography.title, color: colors.textMuted, fontSize: 22 },
  emptyState: {
    alignItems: "center",
    marginTop: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyBody: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.lg,
    maxWidth: 280,
  },
  countBadge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    backgroundColor: colors.accent,
  },
  countBadgeText: {
    ...typography.caption,
    color: colors.textInverse,
    fontWeight: "800",
  },
});

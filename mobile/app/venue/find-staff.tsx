/**
 * Venue Find staff — scout the open network.
 *
 * Same directory as agency find-staff, different outcome: venues star people
 * onto Preferred (and book them later), they don't invite into a roster.
 */

import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { colors, typography, spacing, radius } from "../../theme";
import { VENUE_MORE, backOr } from "../../lib/navigation";
import { fetchNetworkGuards, formatGBP, type ScoutGuard } from "../../lib/agency";
import { useVenueId } from "../../hooks/useVenueId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import {
  fetchBlockedPersonnelIds,
  fetchPreferredPersonnelIds,
  setPreferredStaff,
} from "../../lib/venue/queries";

export default function VenueFindStaff() {
  const insets = useSafeAreaInsets();
  const { venueId } = useVenueId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [guards, setGuards] = useState<ScoutGuard[]>([]);
  const [preferredIds, setPreferredIds] = useState<Set<string>>(new Set());
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [skill, setSkill] = useState<string | null>(null);
  const [videoOnly, setVideoOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!venueId) return;
    try {
      const [network, preferred, blocked] = await tracked(
        Promise.all([
          fetchNetworkGuards(),
          fetchPreferredPersonnelIds(venueId),
          fetchBlockedPersonnelIds(venueId),
        ]),
      );
      setGuards(network);
      setPreferredIds(preferred);
      setBlockedIds(blocked);
    } catch (err) {
      reportError("Venue find staff load failed", err);
      Alert.alert("Could not load the directory", "Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [venueId]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const skills = useMemo(() => {
    const set = new Set<string>();
    guards.forEach((g) => g.skills.forEach((s) => set.add(s)));
    return Array.from(set).sort().slice(0, 12);
  }, [guards]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guards
      .filter((g) => {
        if (blockedIds.has(g.id)) return false;
        if (availableOnly && !g.available) return false;
        if (videoOnly && !g.hasIntroVideo) return false;
        if (skill && !g.skills.includes(skill)) return false;
        if (q && !`${g.name} ${g.city ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aPref = preferredIds.has(a.id);
        const bPref = preferredIds.has(b.id);
        if (aPref !== bPref) return aPref ? -1 : 1;
        if (a.available !== b.available) return a.available ? -1 : 1;
        if (a.hasIntroVideo !== b.hasIntroVideo) return a.hasIntroVideo ? -1 : 1;
        return (b.shieldScore ?? 0) - (a.shieldScore ?? 0);
      });
  }, [guards, query, skill, videoOnly, availableOnly, blockedIds, preferredIds]);

  const preferredCount = preferredIds.size;
  const availableCount = useMemo(() => guards.filter((g) => g.available).length, [guards]);

  const call = useCallback((g: ScoutGuard) => {
    if (!g.phone) {
      Alert.alert("No number", `${g.name} hasn't shared a phone number.`);
      return;
    }
    Linking.openURL(`tel:${g.phone}`).catch(() => Alert.alert("Could not start call", g.phone ?? ""));
  }, []);

  const togglePrefer = useCallback(
    async (g: ScoutGuard) => {
      if (!venueId) return;
      const next = !preferredIds.has(g.id);
      setTogglingId(g.id);
      // Optimistic UI — snappy on poor venue wifi.
      setPreferredIds((prev) => {
        const copy = new Set(prev);
        if (next) copy.add(g.id);
        else copy.delete(g.id);
        return copy;
      });
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        await setPreferredStaff(venueId, g.id, next);
      } catch (e) {
        setPreferredIds((prev) => {
          const copy = new Set(prev);
          if (next) copy.delete(g.id);
          else copy.add(g.id);
          return copy;
        });
        Alert.alert("Couldn't update", e instanceof Error ? e.message : "Please try again.");
      } finally {
        setTogglingId(null);
      }
    },
    [venueId, preferredIds],
  );

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => backOr(VENUE_MORE)} style={styles.back}>
          <Text style={styles.link}>← More</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Find staff</Text>
        <Text style={styles.subtitle}>
          {loading
            ? "Loading the network…"
            : `${results.length} guard${results.length === 1 ? "" : "s"}${
                preferredCount > 0 ? ` · ${preferredCount} preferred` : ""
              }${availableCount > 0 ? ` · ${availableCount} marked available` : ""}`}
        </Text>
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name or city…"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 48 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
          }
          keyboardDismissMode="on-drag"
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
            style={{ marginBottom: spacing.md }}
          >
            <FilterChip label="Available now" active={availableOnly} onPress={() => setAvailableOnly((v) => !v)} />
            <FilterChip label="Has intro video" active={videoOnly} onPress={() => setVideoOnly((v) => !v)} />
            {skills.map((s) => (
              <FilterChip
                key={s}
                label={s}
                active={skill === s}
                onPress={() => setSkill((cur) => (cur === s ? null : s))}
              />
            ))}
          </ScrollView>

          {results.length === 0 ? (
            <View style={{ marginTop: spacing.xl, alignItems: "center", gap: spacing.md }}>
              <Text style={styles.emptyText}>
                {guards.length === 0
                  ? "No guards in the network yet. Book a shift and they'll appear here after they work your site."
                  : "No guards match those filters."}
              </Text>
              <TouchableOpacity
                style={styles.bookCta}
                onPress={() => router.push("/booking/new")}
                activeOpacity={0.85}
              >
                <Text style={styles.bookCtaText}>Book security</Text>
              </TouchableOpacity>
            </View>
          ) : (
            results.map((g) => {
              const preferred = preferredIds.has(g.id);
              return (
                <TouchableOpacity
                  key={g.id}
                  style={styles.row}
                  activeOpacity={0.85}
                  onPress={() => router.push(`/personnel/${g.id}` as never)}
                >
                  <View style={styles.avatarWrap}>
                    {g.avatarUrl ? (
                      <Image source={{ uri: g.avatarUrl }} style={styles.avatarImg} />
                    ) : (
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{g.name.charAt(0).toUpperCase()}</Text>
                      </View>
                    )}
                    {g.hasIntroVideo && (
                      <View style={styles.videoBadge}>
                        <Text style={styles.videoBadgeText}>▶</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name} numberOfLines={1}>
                        {g.name}
                      </Text>
                      {preferred && (
                        <View style={styles.preferredTag}>
                          <Text style={styles.preferredTagText}>Preferred</Text>
                        </View>
                      )}
                      {g.available && (
                        <View style={styles.availableTag}>
                          <Text style={styles.availableTagText}>Available</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[
                        g.city,
                        g.shieldScore != null ? `Score ${Math.round(g.shieldScore)}` : null,
                        g.hourlyRate ? `${formatGBP(g.hourlyRate)}/hr` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "On the network"}
                    </Text>
                    {g.skills.length > 0 && (
                      <Text style={styles.skills} numberOfLines={1}>
                        {g.skills.slice(0, 3).join(" · ")}
                      </Text>
                    )}
                  </View>

                  <View style={styles.actions}>
                    <TouchableOpacity style={styles.callBtn} onPress={() => call(g)} activeOpacity={0.8}>
                      <Text style={styles.callBtnText}>Call</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.preferBtn, preferred && styles.preferBtnDone]}
                      onPress={() => togglePrefer(g)}
                      disabled={togglingId === g.id}
                      activeOpacity={0.8}
                    >
                      {togglingId === g.id ? (
                        <ActivityIndicator size="small" color={preferred ? colors.accent : colors.textInverse} />
                      ) : (
                        <Text style={[styles.preferBtnText, preferred && styles.preferBtnTextDone]}>
                          {preferred ? "★ Saved" : "★ Prefer"}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[styles.chip, active && styles.chipActive]} onPress={onPress} activeOpacity={0.8}>
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 60 },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  subtitle: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  search: {
    marginTop: spacing.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glass,
    color: colors.text,
    ...typography.body,
  },

  filterRow: { gap: spacing.sm, paddingRight: spacing.lg },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  chipTextActive: { color: colors.accent },

  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginTop: spacing.xl },
  bookCta: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
  },
  bookCtaText: { ...typography.label, color: colors.textInverse, fontWeight: "800" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  avatarWrap: { width: 44, height: 44 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImg: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceElevated },
  avatarText: { ...typography.titleCard, color: colors.accent, fontWeight: "700" },
  videoBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },
  videoBadgeText: { fontSize: 8, color: colors.textInverse, fontWeight: "900" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  name: { ...typography.titleCard, color: colors.text, flexShrink: 1 },
  preferredTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: colors.warningSoft,
  },
  preferredTagText: { fontSize: 10, fontWeight: "800", color: colors.warningLight },
  availableTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.full,
    backgroundColor: colors.successSoft,
  },
  availableTagText: { fontSize: 10, fontWeight: "800", color: colors.successLight },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  skills: { ...typography.captionMuted, color: colors.textSecondary, marginTop: 3 },

  actions: { alignItems: "flex-end", gap: 6 },
  callBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 72,
    alignItems: "center",
  },
  callBtnText: { ...typography.caption, color: colors.text, fontWeight: "700" },
  preferBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    minWidth: 72,
    alignItems: "center",
  },
  preferBtnDone: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.accent },
  preferBtnText: { ...typography.caption, color: colors.textInverse, fontWeight: "800" },
  preferBtnTextDone: { color: colors.accent },
});

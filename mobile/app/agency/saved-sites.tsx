import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { GeofenceDrawEditor } from "../../components/agency/GeofenceDrawEditor";
import { AGENCY_SETTINGS, backOr } from "../../lib/navigation";
import { useAgencyId } from "../../hooks/useAgencyId";
import {
  deleteSavedSite,
  fetchSavedSites,
  updateSavedSite,
  updateSavedSiteGeofence,
  type SavedSite,
} from "../../lib/agency";
import { type GeoJsonPolygon, outerRing } from "../../lib/geo/polygon";

export default function SavedSitesScreen() {
  const insets = useSafeAreaInsets();
  const { agencyId } = useAgencyId();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sites, setSites] = useState<SavedSite[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [geofenceSiteId, setGeofenceSiteId] = useState<string | null>(null);
  const [geofenceDraft, setGeofenceDraft] = useState<GeoJsonPolygon | null>(null);
  const [savingGeofence, setSavingGeofence] = useState(false);

  const load = useCallback(async () => {
    if (!agencyId) return;
    setSites(await fetchSavedSites(agencyId));
    setLoading(false);
  }, [agencyId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const startEdit = (site: SavedSite) => {
    setEditingId(site.id);
    setEditLabel(site.label);
    setGeofenceSiteId(null);
  };

  const openGeofence = (site: SavedSite) => {
    if (geofenceSiteId === site.id) {
      setGeofenceSiteId(null);
      return;
    }
    setGeofenceSiteId(site.id);
    setEditingId(null);
    const ring = outerRing(site.geofence_polygon);
    setGeofenceDraft(ring ? { type: "Polygon", coordinates: [ring] } : null);
  };

  const saveEdit = async (siteId: string) => {
    if (!editLabel.trim()) return;
    try {
      await updateSavedSite(siteId, { label: editLabel.trim() });
      setEditingId(null);
      await load();
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Please try again.");
    }
  };

  const saveGeofence = async (siteId: string, polygon: GeoJsonPolygon | null) => {
    setGeofenceDraft(polygon);
    setSavingGeofence(true);
    try {
      await updateSavedSiteGeofence(siteId, polygon);
      await load();
    } catch (e) {
      Alert.alert("Couldn't save boundary", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSavingGeofence(false);
    }
  };

  const confirmDelete = (site: SavedSite) => {
    Alert.alert("Delete saved place?", `"${site.label}" will be removed from your library.`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteSavedSite(site.id);
            if (geofenceSiteId === site.id) setGeofenceSiteId(null);
            await load();
          } catch (e) {
            Alert.alert("Couldn't delete", e instanceof Error ? e.message : "Please try again.");
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.sm, paddingHorizontal: spacing.lg }}>
        <TouchableOpacity onPress={() => backOr(AGENCY_SETTINGS)} style={styles.back}>
          <Text style={styles.link}>← Settings</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Saved places</Text>
        <Text style={styles.sub}>Check-in locations reused when posting jobs or scheduling shifts.</Text>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          {sites.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No saved places yet</Text>
              <Text style={styles.emptyText}>Save a site when posting a job and it will appear here.</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={() => router.push("/agency/post-job")}>
                <Text style={styles.emptyBtnText}>Post a job</Text>
              </TouchableOpacity>
            </View>
          ) : (
            sites.map((site) => (
              <View key={site.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  {editingId === site.id ? (
                    <TextInput
                      style={styles.input}
                      value={editLabel}
                      onChangeText={setEditLabel}
                      autoFocus
                      placeholderTextColor={colors.textMuted}
                    />
                  ) : (
                    <Text style={styles.name}>{site.label}</Text>
                  )}
                  <Text style={styles.meta}>
                    {[site.address_line1, site.city, site.postcode].filter(Boolean).join(", ") || "No address on file"}
                  </Text>
                  {geofenceSiteId === site.id ? (
                    <GeofenceDrawEditor
                      lat={site.latitude}
                      lng={site.longitude}
                      value={geofenceDraft}
                      onChange={(p) => saveGeofence(site.id, p)}
                      height={260}
                      disabled={savingGeofence}
                    />
                  ) : null}
                </View>
                {editingId === site.id ? (
                  <TouchableOpacity onPress={() => saveEdit(site.id)}>
                    <Text style={styles.link}>Save</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.actions}>
                    <TouchableOpacity onPress={() => openGeofence(site)}>
                      <Text style={styles.link}>{geofenceSiteId === site.id ? "Hide" : "Boundary"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => startEdit(site)}>
                      <Text style={styles.link}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => confirmDelete(site)}>
                      <Text style={styles.delete}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: { paddingVertical: spacing.sm, alignSelf: "flex-start" },
  link: { ...typography.label, color: colors.accent },
  delete: { ...typography.label, color: colors.errorLight },
  title: { ...typography.display, color: colors.text, marginTop: spacing.sm },
  sub: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, alignItems: "center" },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center", marginBottom: spacing.lg },
  emptyBtn: { backgroundColor: colors.accent, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md },
  emptyBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "700" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  name: { ...typography.titleCard, color: colors.text },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  input: {
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    ...typography.body,
  },
  actions: { alignItems: "flex-end", gap: spacing.sm },
});

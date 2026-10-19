/**
 * Venue booking — check-in location (saved sites / new address) + optional geofence.
 * Mirrors AgencyPostJobWizard site UX so venues can set a pin and on-site zone.
 */

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import { supabase } from "../../lib/supabase";
import { GeofenceDrawEditor } from "../agency/GeofenceDrawEditor";
import {
  forwardGeocode,
  retrievePlace,
  suggestPlaces,
  type GeocodeSuggestion,
} from "../../lib/geocodeClient";
import { type GeoJsonPolygon, outerRing } from "../../lib/geo/polygon";

export type SavedVenueSite = {
  id: string;
  label: string;
  address_line1: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number;
  longitude: number;
  geofence_polygon?: unknown;
};

type ProfilePin = {
  label: string;
  address: string;
  lat: number;
  lng: number;
} | null;

export function useVenueBookingSite(venueId: string | null) {
  const [savedSites, setSavedSites] = useState<SavedVenueSite[]>([]);
  const [profilePin, setProfilePin] = useState<ProfilePin>(null);
  const [siteSource, setSiteSource] = useState<"saved" | "new" | "profile">("profile");
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [newSiteLabel, setNewSiteLabel] = useState("");
  const [newSiteAddress, setNewSiteAddress] = useState("");
  const [newSiteGeocoded, setNewSiteGeocoded] = useState<{
    lat: number;
    lng: number;
    placeName: string;
  } | null>(null);
  const [saveNewSite, setSaveNewSite] = useState(true);
  const [siteGeofence, setSiteGeofence] = useState<GeoJsonPolygon | null>(null);
  const [checkInMethod, setCheckInMethod] = useState<"geofence" | "selfie" | null>(null);
  const [geocodeBusy, setGeocodeBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [geocodeSession, setGeocodeSession] = useState("");
  const [savedSiteMenuOpen, setSavedSiteMenuOpen] = useState(false);
  const [loadingSites, setLoadingSites] = useState(false);

  useEffect(() => {
    if (!venueId || !supabase) return;
    let cancelled = false;
    (async () => {
      setLoadingSites(true);
      try {
        const [sitesRes, venueRes] = await Promise.all([
          supabase
            .from("venue_locations")
            .select(
              "id, label, address_line1, city, postcode, latitude, longitude, geofence_polygon",
            )
            .eq("venue_id", venueId)
            .order("label"),
          supabase
            .from("venues")
            .select("name, address_line1, city, postcode, latitude, longitude")
            .eq("id", venueId)
            .maybeSingle(),
        ]);
        if (cancelled) return;

        const sites = (sitesRes.data ?? []) as SavedVenueSite[];
        setSavedSites(sites);

        const v = venueRes.data as {
          name?: string | null;
          address_line1?: string | null;
          city?: string | null;
          postcode?: string | null;
          latitude?: number | null;
          longitude?: number | null;
        } | null;

        let lat = v?.latitude != null ? Number(v.latitude) : NaN;
        let lng = v?.longitude != null ? Number(v.longitude) : NaN;
        if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && v?.postcode) {
          try {
            const pc = String(v.postcode).replace(/\s+/g, "");
            const geoRes = await fetch(
              `https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`,
            );
            const geoJson = await geoRes.json();
            const glat = Number(geoJson?.result?.latitude);
            const glng = Number(geoJson?.result?.longitude);
            if (Number.isFinite(glat) && Number.isFinite(glng)) {
              lat = glat;
              lng = glng;
              void supabase
                .from("venues")
                .update({ latitude: glat, longitude: glng })
                .eq("id", venueId);
            }
          } catch {
            /* ignore */
          }
        }

        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const address = [v?.address_line1, v?.city, v?.postcode]
            .filter(Boolean)
            .join(", ");
          setProfilePin({
            label: v?.name || "My venue",
            address: address || v?.name || "Venue",
            lat,
            lng,
          });
          setSiteSource("profile");
        } else if (sites.length > 0) {
          setSiteSource("saved");
          setSelectedSiteId(sites[0].id);
          setProfilePin(null);
        } else {
          setSiteSource("new");
          setProfilePin(null);
        }
      } finally {
        if (!cancelled) setLoadingSites(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId]);

  useEffect(() => {
    if (siteSource === "saved") {
      const loc = savedSites.find((s) => s.id === selectedSiteId);
      const ring = loc ? outerRing(loc.geofence_polygon) : null;
      setSiteGeofence(ring ? { type: "Polygon", coordinates: [ring] } : null);
      return;
    }
    setSiteGeofence(null);
  }, [siteSource, selectedSiteId, savedSites]);

  const getSitePin = useCallback((): { lat: number; lng: number } | null => {
    if (siteSource === "profile" && profilePin) {
      return { lat: profilePin.lat, lng: profilePin.lng };
    }
    if (siteSource === "saved") {
      const loc = savedSites.find((s) => s.id === selectedSiteId);
      if (!loc) return null;
      return { lat: loc.latitude, lng: loc.longitude };
    }
    if (newSiteGeocoded) return { lat: newSiteGeocoded.lat, lng: newSiteGeocoded.lng };
    return null;
  }, [siteSource, profilePin, savedSites, selectedSiteId, newSiteGeocoded]);

  const siteReady = useCallback(() => {
    if (!checkInMethod) return false;
    if (siteSource === "profile") return Boolean(profilePin);
    if (siteSource === "saved") return Boolean(selectedSiteId);
    return Boolean(newSiteLabel.trim() && newSiteGeocoded);
  }, [checkInMethod, siteSource, profilePin, selectedSiteId, newSiteLabel, newSiteGeocoded]);

  const handleGeocodeSearch = async (text: string) => {
    setNewSiteAddress(text);
    setNewSiteGeocoded(null);
    if (text.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    try {
      const { session, results } = await suggestPlaces(text, {
        session: geocodeSession,
        country: "GB",
      });
      setGeocodeSession(session);
      setSuggestions(results.slice(0, 6));
    } catch {
      setSuggestions([]);
    }
  };

  const pickSuggestion = async (s: GeocodeSuggestion) => {
    setGeocodeBusy(true);
    setSuggestions([]);
    try {
      const result = await retrievePlace(s.id, geocodeSession);
      const [lng, lat] = result.center;
      setNewSiteGeocoded({ lat, lng, placeName: result.placeName || s.label });
      setNewSiteAddress(result.placeName || s.label);
      if (!newSiteLabel.trim()) {
        setNewSiteLabel(s.label.split(",")[0]?.trim() || s.label);
      }
    } catch (e) {
      Alert.alert(
        "Address lookup",
        e instanceof Error ? e.message : "Could not resolve that place.",
      );
    } finally {
      setGeocodeBusy(false);
    }
  };

  const geocodeFromFields = async () => {
    const query = [newSiteLabel, newSiteAddress].filter(Boolean).join(", ");
    if (query.trim().length < 3) {
      Alert.alert("Location", "Enter an address to set the check-in pin.");
      return;
    }
    setGeocodeBusy(true);
    try {
      const result = await forwardGeocode(query, "GB");
      if (!result) throw new Error("No match found — try a more specific address.");
      const [lng, lat] = result.center;
      setNewSiteGeocoded({ lat, lng, placeName: result.placeName || query });
      setNewSiteAddress(result.placeName || query);
    } catch (e) {
      Alert.alert(
        "Address lookup",
        e instanceof Error ? e.message : "Could not geocode.",
      );
    } finally {
      setGeocodeBusy(false);
    }
  };

  /** Snapshot for booking insert + optional persist to venue_locations. */
  const resolveSiteForSubmit = useCallback(async () => {
    if (!venueId || !supabase) throw new Error("Venue not ready");

    if (siteSource === "profile" && profilePin) {
      return {
        venue_location_id: null as string | null,
        site_label: profilePin.label,
        site_address_text: profilePin.address,
        site_latitude: profilePin.lat,
        site_longitude: profilePin.lng,
        site_geofence_polygon: siteGeofence,
      };
    }

    if (siteSource === "saved") {
      const loc = savedSites.find((s) => s.id === selectedSiteId);
      if (!loc) throw new Error("Select a saved site.");
      const address =
        [loc.address_line1, loc.city, loc.postcode].filter(Boolean).join(", ") ||
        loc.label;
      return {
        venue_location_id: loc.id as string | null,
        site_label: loc.label,
        site_address_text: address,
        site_latitude: loc.latitude,
        site_longitude: loc.longitude,
        site_geofence_polygon: siteGeofence,
      };
    }

    if (!newSiteGeocoded) throw new Error("Set the check-in pin from the address.");
    let venue_location_id: string | null = null;
    if (saveNewSite) {
      const { data: created, error } = await supabase
        .from("venue_locations")
        .insert({
          venue_id: venueId,
          label: newSiteLabel.trim() || newSiteGeocoded.placeName,
          address_line1: newSiteAddress.trim() || null,
          latitude: newSiteGeocoded.lat,
          longitude: newSiteGeocoded.lng,
          geofence_polygon: siteGeofence,
        })
        .select("id")
        .single();
      if (error) throw error;
      venue_location_id = created?.id ?? null;
    }

    return {
      venue_location_id,
      site_label: newSiteLabel.trim() || newSiteGeocoded.placeName,
      site_address_text: newSiteAddress.trim() || newSiteGeocoded.placeName,
      site_latitude: newSiteGeocoded.lat,
      site_longitude: newSiteGeocoded.lng,
      site_geofence_polygon: siteGeofence,
    };
  }, [
    venueId,
    siteSource,
    profilePin,
    savedSites,
    selectedSiteId,
    newSiteGeocoded,
    newSiteLabel,
    newSiteAddress,
    saveNewSite,
    siteGeofence,
  ]);

  const sitePin = getSitePin();
  const showGeofence = checkInMethod === "geofence" && !!sitePin;

  const siteSection = (
    <View style={styles.wrap}>
      <Text style={styles.sectionTitle}>How should guards check in? (required)</Text>
      <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
        <TouchableOpacity
          style={[styles.methodCard, checkInMethod === "geofence" && styles.methodCardActive]}
          onPress={() => setCheckInMethod("geofence")}
          activeOpacity={0.85}
        >
          <Text style={styles.methodTitle}>Geofence / GPS</Text>
          <Text style={styles.methodDesc}>
            They check in at the map pin. Optionally draw the on-site zone below.
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.methodCard, checkInMethod === "selfie" && styles.methodCardActive]}
          onPress={() => setCheckInMethod("selfie")}
          activeOpacity={0.85}
        >
          <Text style={styles.methodTitle}>Camera selfie</Text>
          <Text style={styles.methodDesc}>
            They send a photo on arrival — you confirm it, or reject to undo check-in.
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionTitle}>Check-in location</Text>
      {loadingSites ? (
        <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.md }} />
      ) : (
        <>
          <View style={styles.chipRow}>
            {profilePin ? (
              <TouchableOpacity
                style={[styles.chip, siteSource === "profile" && styles.chipActive]}
                onPress={() => setSiteSource("profile")}
              >
                <Text
                  style={[styles.chipText, siteSource === "profile" && styles.chipTextActive]}
                >
                  My venue
                </Text>
              </TouchableOpacity>
            ) : null}
            {savedSites.length > 0 ? (
              <TouchableOpacity
                style={[styles.chip, siteSource === "saved" && styles.chipActive]}
                onPress={() => {
                  setSiteSource("saved");
                  setSavedSiteMenuOpen(true);
                  if (!selectedSiteId && savedSites[0]) setSelectedSiteId(savedSites[0].id);
                }}
              >
                <Text
                  style={[styles.chipText, siteSource === "saved" && styles.chipTextActive]}
                >
                  Saved site
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.chip, siteSource === "new" && styles.chipActive]}
              onPress={() => setSiteSource("new")}
            >
              <Text style={[styles.chipText, siteSource === "new" && styles.chipTextActive]}>
                New place
              </Text>
            </TouchableOpacity>
          </View>

          {siteSource === "profile" && profilePin ? (
            <View style={styles.profileCard}>
              <Text style={styles.profileLabel}>{profilePin.label}</Text>
              <Text style={styles.profileAddr}>{profilePin.address}</Text>
            </View>
          ) : null}

          {siteSource === "saved" && savedSites.length > 0 ? (
            <View style={styles.siteDropdown}>
              <TouchableOpacity
                style={styles.siteDropdownTrigger}
                onPress={() => setSavedSiteMenuOpen((o) => !o)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.siteDropdownHint}>Saved place</Text>
                  <Text style={styles.siteDropdownValue} numberOfLines={1}>
                    {savedSites.find((s) => s.id === selectedSiteId)?.label ??
                      "Choose a saved site"}
                  </Text>
                </View>
                <Text style={styles.siteDropdownChevron}>
                  {savedSiteMenuOpen ? "▴" : "▾"}
                </Text>
              </TouchableOpacity>
              {savedSiteMenuOpen ? (
                <ScrollView
                  style={styles.siteDropdownList}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                >
                  {savedSites.map((s, index) => {
                    const selected = selectedSiteId === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[
                          styles.siteDropdownItem,
                          selected && styles.siteDropdownItemActive,
                          index < savedSites.length - 1 && styles.siteDropdownItemBorder,
                        ]}
                        onPress={() => {
                          setSelectedSiteId(s.id);
                          setSavedSiteMenuOpen(false);
                        }}
                      >
                        <Text
                          style={[
                            styles.siteDropdownItemText,
                            selected && styles.siteDropdownItemTextActive,
                          ]}
                          numberOfLines={2}
                        >
                          {s.label}
                        </Text>
                        {selected ? <Text style={styles.siteDropdownCheck}>✓</Text> : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          ) : null}

          {siteSource === "new" ? (
            <>
              <Text style={styles.label}>Site name</Text>
              <TextInput
                style={styles.field}
                value={newSiteLabel}
                onChangeText={setNewSiteLabel}
                placeholder="e.g. North Gate entrance"
                placeholderTextColor={colors.textMuted}
              />
              <Text style={styles.label}>Address</Text>
              <TextInput
                style={styles.field}
                value={newSiteAddress}
                onChangeText={handleGeocodeSearch}
                placeholder="Start typing the address…"
                placeholderTextColor={colors.textMuted}
              />
              {suggestions.map((s) => (
                <TouchableOpacity
                  key={s.id}
                  style={styles.suggestRow}
                  onPress={() => pickSuggestion(s)}
                >
                  <Text style={styles.suggestText}>{s.label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={geocodeFromFields}
                disabled={geocodeBusy}
              >
                <Text style={styles.secondaryBtnText}>
                  {geocodeBusy ? "Looking up…" : "Set check-in pin from address"}
                </Text>
              </TouchableOpacity>
              {newSiteGeocoded ? (
                <View style={styles.pinOk}>
                  <Text style={styles.pinOkText}>✓ Pin set — {newSiteGeocoded.placeName}</Text>
                </View>
              ) : null}
              <View style={styles.saveRow}>
                <Text style={styles.saveLabel}>Save this place for next time</Text>
                <Switch
                  value={saveNewSite}
                  onValueChange={setSaveNewSite}
                  trackColor={{ true: colors.accent }}
                />
              </View>
            </>
          ) : null}

          {showGeofence ? (
            <GeofenceDrawEditor
              lat={sitePin!.lat}
              lng={sitePin!.lng}
              value={siteGeofence}
              onChange={setSiteGeofence}
              height={280}
            />
          ) : null}
          {checkInMethod === "selfie" && sitePin ? (
            <Text style={styles.selfieHint}>
              Selfie check-in doesn&apos;t need a drawn boundary — guards photo-check in at this
              pin.
            </Text>
          ) : null}
        </>
      )}
    </View>
  );

  return {
    siteSection,
    siteReady,
    resolveSiteForSubmit,
    checkInMethod,
    siteLabelSummary:
      siteSource === "profile"
        ? profilePin?.label ?? "My venue"
        : siteSource === "saved"
          ? savedSites.find((s) => s.id === selectedSiteId)?.label ?? "Saved site"
          : newSiteLabel || "New place",
  };
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.lg },
  sectionTitle: {
    ...typography.label,
    color: colors.text,
    marginBottom: spacing.sm,
    fontWeight: "700",
  },
  label: { ...typography.caption, color: colors.textMuted, marginBottom: 6, marginTop: spacing.sm },
  field: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    color: colors.text,
    ...typography.body,
  },
  methodCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  methodCardActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  methodTitle: { ...typography.label, color: colors.text, fontWeight: "700" },
  methodDesc: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  chipTextActive: { color: colors.accent },
  profileCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  profileLabel: { ...typography.label, color: colors.text, fontWeight: "700" },
  profileAddr: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  siteDropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
    overflow: "hidden",
  },
  siteDropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
  },
  siteDropdownHint: { ...typography.caption, color: colors.textMuted },
  siteDropdownValue: { ...typography.body, color: colors.text, marginTop: 2 },
  siteDropdownChevron: { color: colors.textMuted, fontSize: 16 },
  siteDropdownList: { maxHeight: 180 },
  siteDropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  siteDropdownItemActive: { backgroundColor: colors.accentSoft },
  siteDropdownItemBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  siteDropdownItemText: { ...typography.body, color: colors.text, flex: 1 },
  siteDropdownItemTextActive: { color: colors.accent, fontWeight: "600" },
  siteDropdownCheck: { color: colors.accent, fontWeight: "700" },
  suggestRow: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestText: { ...typography.bodySmall, color: colors.text },
  secondaryBtn: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: "center",
  },
  secondaryBtnText: { ...typography.label, color: colors.text },
  pinOk: {
    marginTop: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  pinOkText: { ...typography.caption, color: colors.accent },
  saveRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
  },
  saveLabel: { ...typography.bodySmall, color: colors.text, flex: 1, marginRight: spacing.md },
  selfieHint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.sm },
});

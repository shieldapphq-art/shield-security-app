import DateTimePicker from "@react-native-community/datetimepicker";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, typography, spacing, radius } from "../../theme";
import { SECURITY_ROLES } from "../../lib/roles";
import { supabase } from "../../lib/supabase";
import { fetchRoster, type RosterGuard } from "../../lib/agency/queries";
import { postJobToBoard, type PostJobInput } from "../../lib/agency/api";
import {
  ATTIRE_CUSTOM,
  ATTIRE_NONE,
  ATTIRE_OPTIONS,
  RoleSelection,
  buildRotaLines,
  eachLocalDate,
  formatDateRange,
  qty,
  resolveAttireLabel,
  shiftHours,
  startOfDay,
  toISODate,
  withClockTime,
} from "../../lib/bookingWizard";
import { GeofenceDrawEditor } from "./GeofenceDrawEditor";
import { forwardGeocode, retrievePlace, suggestPlaces, type GeocodeSuggestion } from "../../lib/geocodeClient";
import { type GeoJsonPolygon, isValidPolygon, outerRing } from "../../lib/geo/polygon";
import { MIN_HOURLY_RATE_GBP } from "../../lib/pricing";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const STEPS = [
  { id: 1, title: "Event" },
  { id: 2, title: "Staff" },
  { id: 3, title: "Assign" },
  { id: 4, title: "Review" },
];

type SavedSite = {
  id: string;
  label: string;
  address_line1: string | null;
  city: string | null;
  postcode: string | null;
  latitude: number;
  longitude: number;
  geofence_polygon?: unknown;
};

function padTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function ProgressIndicator({ currentStep }: { currentStep: number }) {
  return (
    <View style={styles.progressContainer}>
      <View style={styles.progressBar}>
        {STEPS.map((step, i) => {
          const active = step.id <= currentStep;
          const done = step.id < currentStep;
          return (
            <View key={step.id} style={styles.progressStep}>
              <View style={[styles.progressDot, active && styles.progressDotActive, done && styles.progressDotComplete]}>
                {done ? <Text style={styles.progressCheck}>✓</Text> : (
                  <Text style={[styles.progressNum, active && styles.progressNumActive]}>{step.id}</Text>
                )}
              </View>
              {i < STEPS.length - 1 && <View style={[styles.progressLine, done && styles.progressLineComplete]} />}
            </View>
          );
        })}
      </View>
      <View style={styles.progressLabels}>
        {STEPS.map((step) => (
          <Text key={step.id} style={[styles.progressLabel, step.id === currentStep && styles.progressLabelActive]}>
            {step.title}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function AgencyPostJobWizard({
  agencyId,
  onCancel,
  onSuccess,
}: {
  agencyId: string;
  onCancel: () => void;
  onSuccess: (bookingId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(0)).current;

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [postedBookingId, setPostedBookingId] = useState<string | null>(null);

  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState(new Date());
  const [eventEndDate, setEventEndDate] = useState(new Date());
  const [startTime, setStartTime] = useState(() => withClockTime(new Date()));
  const [endTime, setEndTime] = useState(() => withClockTime(new Date(Date.now() + 6 * 3_600_000)));
  // Only one date/time picker open at a time; later sections reveal after confirm.
  const [openPicker, setOpenPicker] = useState<"firstDay" | "lastDay" | "startTime" | "endTime" | null>(null);
  const [firstDayConfirmed, setFirstDayConfirmed] = useState(false);
  const [lastDayConfirmed, setLastDayConfirmed] = useState(false);

  const [savedSites, setSavedSites] = useState<SavedSite[]>([]);
  const [siteSource, setSiteSource] = useState<"saved" | "new">("new");
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [newSiteLabel, setNewSiteLabel] = useState("");
  const [newSiteAddress, setNewSiteAddress] = useState("");
  const [newSiteGeocoded, setNewSiteGeocoded] = useState<{ lat: number; lng: number; placeName: string } | null>(null);
  const [saveNewSite, setSaveNewSite] = useState(true);
  const [geocodeBusy, setGeocodeBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [geocodeSession, setGeocodeSession] = useState("");
  const [siteGeofence, setSiteGeofence] = useState<GeoJsonPolygon | null>(null);
  const [savedSiteMenuOpen, setSavedSiteMenuOpen] = useState(false);

  const [roles, setRoles] = useState<RoleSelection[]>([{ roleId: "door_supervisor", count: 2, rate: 18 }]);
  const [attireRequirement, setAttireRequirement] = useState(ATTIRE_NONE);
  const [customAttire, setCustomAttire] = useState("");
  const [notes, setNotes] = useState("");

  const [postToBoard, setPostToBoard] = useState(true);
  const [selectSpecific, setSelectSpecific] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<string[]>([]);
  const [roster, setRoster] = useState<RosterGuard[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);

  useEffect(() => {
    if (!agencyId || !supabase) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("venue_locations")
        .select("id, label, address_line1, city, postcode, latitude, longitude, geofence_polygon")
        .eq("agency_id", agencyId)
        .order("label");
      if (cancelled || !data) return;
      setSavedSites(data as SavedSite[]);
      if (data.length > 0) {
        setSiteSource("saved");
        setSelectedSiteId(data[0].id);
      }
    })();
    return () => { cancelled = true; };
  }, [agencyId]);

  const getSitePin = useCallback((): { lat: number; lng: number } | null => {
    if (siteSource === "saved") {
      const loc = savedSites.find((s) => s.id === selectedSiteId);
      if (!loc) return null;
      return { lat: loc.latitude, lng: loc.longitude };
    }
    if (newSiteGeocoded) return { lat: newSiteGeocoded.lat, lng: newSiteGeocoded.lng };
    return null;
  }, [siteSource, savedSites, selectedSiteId, newSiteGeocoded]);

  useEffect(() => {
    if (siteSource === "new") {
      setSiteGeofence(null);
      return;
    }
    const loc = savedSites.find((s) => s.id === selectedSiteId);
    if (!loc) {
      setSiteGeofence(null);
      return;
    }
    const ring = outerRing(loc.geofence_polygon);
    setSiteGeofence(ring ? { type: "Polygon", coordinates: [ring] } : null);
  }, [siteSource, selectedSiteId, savedSites]);

  useEffect(() => {
    if (!selectSpecific || !agencyId) return;
    let cancelled = false;
    (async () => {
      setLoadingRoster(true);
      try {
        const guards = await fetchRoster(agencyId);
        if (!cancelled) setRoster(guards);
      } catch {
        if (!cancelled) setRoster([]);
      } finally {
        if (!cancelled) setLoadingRoster(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectSpecific, agencyId]);

  const toggleStaff = useCallback((id: string) => {
    setSelectedStaff((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const animateStep = (dir: "next" | "back") => {
    Animated.sequence([
      Animated.timing(slideAnim, { toValue: dir === "next" ? -SCREEN_WIDTH : SCREEN_WIDTH, duration: 150, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]).start();
  };

  const next = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    animateStep("next");
    setStep((x) => Math.min(x + 1, 5));
  };
  const prev = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    animateStep("back");
    setStep((x) => Math.max(x - 1, 1));
  };

  const siteReady = () => {
    if (siteSource === "saved") return Boolean(selectedSiteId);
    return Boolean(newSiteLabel.trim() && newSiteGeocoded);
  };

  const canContinue = () => {
    if (step === 1) return eventName.trim().length > 0 && lastDayConfirmed && siteReady();
    if (step === 2) {
      const rolesOk =
        roles.length > 0 &&
        roles.every((r) => qty(r.count) >= 1 && qty(r.rate) >= MIN_HOURLY_RATE_GBP);
      const attireOk = attireRequirement !== ATTIRE_CUSTOM || customAttire.trim().length > 0;
      return rolesOk && attireOk;
    }
    if (step === 3) return postToBoard || (selectSpecific && selectedStaff.length > 0);
    return true;
  };

  const resolveSite = (): PostJobInput["site"] => {
    if (siteSource === "saved") {
      const loc = savedSites.find((s) => s.id === selectedSiteId);
      if (!loc) throw new Error("Select a saved site.");
      const address = [loc.address_line1, loc.city, loc.postcode].filter(Boolean).join(", ") || loc.label;
      return {
        venue_location_id: loc.id,
        site_label: loc.label,
        site_address_text: address,
        site_latitude: loc.latitude,
        site_longitude: loc.longitude,
        site_country_code: "GB",
      };
    }
    if (!newSiteGeocoded) throw new Error("Set the check-in pin from the address.");
    return {
      site_label: newSiteLabel.trim(),
      site_address_text: newSiteAddress.trim() || newSiteGeocoded.placeName,
      site_latitude: newSiteGeocoded.lat,
      site_longitude: newSiteGeocoded.lng,
      site_country_code: "GB",
      save_new_site: saveNewSite,
      new_site: {
        label: newSiteLabel.trim(),
        address_line1: newSiteAddress.trim() || undefined,
      },
    };
  };

  const handleGeocodeSearch = async (text: string) => {
    setNewSiteAddress(text);
    setNewSiteGeocoded(null);
    if (text.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    try {
      const { session, results } = await suggestPlaces(text, { session: geocodeSession, country: "GB" });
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
      if (!newSiteLabel.trim()) setNewSiteLabel(s.label.split(",")[0]?.trim() || s.label);
    } catch (e) {
      Alert.alert("Address lookup", e instanceof Error ? e.message : "Could not resolve that place.");
    } finally {
      setGeocodeBusy(false);
    }
  };

  const geocodeFromFields = async () => {
    const query = [newSiteLabel, newSiteAddress].filter(Boolean).join(", ");
    if (query.trim().length < 3) {
      Alert.alert("Location", "Enter an address to geocode.");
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
      Alert.alert("Address lookup", e instanceof Error ? e.message : "Could not geocode.");
    } finally {
      setGeocodeBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!agencyId) return;
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const attireLabel = resolveAttireLabel(attireRequirement, customAttire);
      const attireNote = attireLabel ? `Attire requirement: ${attireLabel}` : "";
      const bookingNotes = [notes.trim(), attireNote].filter(Boolean).join("\n");

      const payload: PostJobInput = {
        event_name: eventName.trim(),
        event_date: toISODate(eventDate),
        event_end_date: toISODate(eventEndDate),
        start_time: padTime(startTime),
        end_time: padTime(endTime),
        staff_requirements: roles.map((r) => ({
          role: r.roleId,
          count: Math.max(1, qty(r.count)),
          rate: qty(r.rate),
        })),
        notes: bookingNotes || undefined,
        site: resolveSite(),
        site_geofence_polygon: siteGeofence,
        post_to_board: postToBoard,
        selected_staff_ids: selectSpecific ? selectedStaff : undefined,
      };

      const result = await postJobToBoard(agencyId, payload);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPostedBookingId(result.booking_id);
      setStep(5);
    } catch (e) {
      Alert.alert("Couldn't post job", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const hours = shiftHours(startTime, endTime);
  const dayCount = eachLocalDate(eventDate, eventEndDate).length;
  const rotaLines = buildRotaLines(eachLocalDate(eventDate, eventEndDate), startTime, endTime, hours);
  const attireLabel = resolveAttireLabel(attireRequirement, customAttire);
  const totalStaff = roles.reduce((sum, r) => sum + qty(r.count), 0);
  const payrollEstimate = roles.reduce((sum, r) => sum + qty(r.count) * qty(r.rate) * hours, 0) * dayCount;
  const sitePin = getSitePin();
  const isConfirm = step === 5;

  const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const fmtTime = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  const togglePicker = (which: "firstDay" | "lastDay" | "startTime" | "endTime") => {
    setOpenPicker((cur) => (cur === which ? null : which));
  };
  const confirmFirstDay = () => {
    setOpenPicker(null);
    setFirstDayConfirmed(true);
  };
  const confirmLastDay = () => {
    setOpenPicker(null);
    setLastDayConfirmed(true);
  };
  const confirmTime = () => setOpenPicker(null);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => { if (step === 1 || isConfirm) onCancel(); else prev(); }} style={styles.headerBtn}>
          <Text style={{ fontSize: 20, color: colors.text }}>{step === 1 || isConfirm ? "✕" : "←"}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post a job</Text>
        <View style={styles.headerBtn} />
      </View>

      {!isConfirm && <ProgressIndicator currentStep={step} />}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Animated.View style={{ transform: [{ translateX: slideAnim }] }}>
          {step === 1 && (
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>Event details</Text>
              <Text style={styles.stepSub}>Which days need cover, daily shift times, and where guards check in.</Text>

              <Text style={styles.label}>Event name</Text>
              <TextInput style={styles.field} value={eventName} onChangeText={setEventName} placeholder="e.g. Friday Night, VIP Launch" placeholderTextColor={colors.textMuted} />

              <Text style={styles.label}>First day</Text>
              <TouchableOpacity
                style={[styles.dateCard, openPicker === "firstDay" && styles.dateCardActive]}
                onPress={() => togglePicker("firstDay")}
              >
                <Text style={styles.dateVal}>{fmtDate(eventDate)}</Text>
              </TouchableOpacity>
              {openPicker === "firstDay" && (
                <View style={styles.pickerWrap}>
                  <DateTimePicker
                    value={eventDate}
                    mode="date"
                    display={Platform.OS === "ios" ? "spinner" : "default"}
                    minimumDate={new Date()}
                    themeVariant="dark"
                    onChange={(_e, d) => {
                      if (Platform.OS !== "ios") {
                        if (d) {
                          setEventDate(d);
                          if (startOfDay(eventEndDate) < startOfDay(d)) setEventEndDate(d);
                        }
                        confirmFirstDay();
                        return;
                      }
                      if (d) {
                        setEventDate(d);
                        if (startOfDay(eventEndDate) < startOfDay(d)) setEventEndDate(d);
                      }
                    }}
                  />
                  {Platform.OS === "ios" && (
                    <TouchableOpacity style={styles.pickerDone} onPress={confirmFirstDay}>
                      <Text style={styles.pickerDoneText}>Done</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {firstDayConfirmed && (
                <>
                  <Text style={styles.label}>Last day</Text>
                  <TouchableOpacity
                    style={[styles.dateCard, openPicker === "lastDay" && styles.dateCardActive]}
                    onPress={() => togglePicker("lastDay")}
                  >
                    <Text style={styles.dateVal}>{fmtDate(eventEndDate)}</Text>
                  </TouchableOpacity>
                  {openPicker === "lastDay" && (
                    <View style={styles.pickerWrap}>
                      <DateTimePicker
                        value={eventEndDate}
                        mode="date"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        minimumDate={eventDate}
                        themeVariant="dark"
                        onChange={(_e, d) => {
                          if (Platform.OS !== "ios") {
                            if (d) {
                              setEventEndDate(d);
                              if (startOfDay(d) < startOfDay(eventDate)) setEventDate(d);
                            }
                            confirmLastDay();
                            return;
                          }
                          if (d) {
                            setEventEndDate(d);
                            if (startOfDay(d) < startOfDay(eventDate)) setEventDate(d);
                          }
                        }}
                      />
                      {Platform.OS === "ios" && (
                        <TouchableOpacity style={styles.pickerDone} onPress={confirmLastDay}>
                          <Text style={styles.pickerDoneText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </>
              )}

              {lastDayConfirmed && (
                <>
                  <Text style={styles.label}>Daily shift times</Text>
                  <View style={styles.timeRow}>
                    <TouchableOpacity
                      style={[styles.timeCard, { flex: 1 }, openPicker === "startTime" && styles.dateCardActive]}
                      onPress={() => togglePicker("startTime")}
                    >
                      <Text style={styles.timeLbl}>From</Text>
                      <Text style={styles.timeVal}>{fmtTime(startTime)}</Text>
                    </TouchableOpacity>
                    <Text style={{ color: colors.textMuted, marginHorizontal: spacing.sm }}>→</Text>
                    <TouchableOpacity
                      style={[styles.timeCard, { flex: 1 }, openPicker === "endTime" && styles.dateCardActive]}
                      onPress={() => togglePicker("endTime")}
                    >
                      <Text style={styles.timeLbl}>Until</Text>
                      <Text style={styles.timeVal}>{fmtTime(endTime)}</Text>
                    </TouchableOpacity>
                  </View>
                  {openPicker === "startTime" && (
                    <View style={styles.pickerWrap}>
                      <DateTimePicker
                        value={startTime}
                        mode="time"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        themeVariant="dark"
                        onChange={(_e, d) => {
                          if (Platform.OS !== "ios") {
                            if (d) setStartTime(withClockTime(d));
                            confirmTime();
                            return;
                          }
                          if (d) setStartTime(withClockTime(d));
                        }}
                      />
                      {Platform.OS === "ios" && (
                        <TouchableOpacity style={styles.pickerDone} onPress={confirmTime}>
                          <Text style={styles.pickerDoneText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  {openPicker === "endTime" && (
                    <View style={styles.pickerWrap}>
                      <DateTimePicker
                        value={endTime}
                        mode="time"
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        themeVariant="dark"
                        onChange={(_e, d) => {
                          if (Platform.OS !== "ios") {
                            if (d) setEndTime(withClockTime(d));
                            confirmTime();
                            return;
                          }
                          if (d) setEndTime(withClockTime(d));
                        }}
                      />
                      {Platform.OS === "ios" && (
                        <TouchableOpacity style={styles.pickerDone} onPress={confirmTime}>
                          <Text style={styles.pickerDoneText}>Done</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  {hours > 0 && rotaLines.length > 0 && (
                    <View style={styles.rotaCard}>
                      <Text style={styles.rotaTitle}>Rota preview</Text>
                      {rotaLines.map((line) => <Text key={line.key} style={styles.rotaLine}>• {line.label}</Text>)}
                      {dayCount > 1 && <Text style={styles.rotaHint}>Guards can claim each day separately if they're available.</Text>}
                    </View>
                  )}
                </>
              )}

              <Text style={[styles.label, { marginTop: spacing.lg }]}>Check-in location</Text>
              {savedSites.length > 0 && (
                <View style={styles.chipRow}>
                  <TouchableOpacity
                    style={[styles.chip, siteSource === "saved" && styles.chipActive]}
                    onPress={() => {
                      if (siteSource === "saved") {
                        setSavedSiteMenuOpen((open) => !open);
                      } else {
                        setSiteSource("saved");
                        setSavedSiteMenuOpen(true);
                      }
                    }}
                  >
                    <Text style={[styles.chipText, siteSource === "saved" && styles.chipTextActive]}>Saved site</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.chip, siteSource === "new" && styles.chipActive]}
                    onPress={() => {
                      setSiteSource("new");
                      setSavedSiteMenuOpen(false);
                    }}
                  >
                    <Text style={[styles.chipText, siteSource === "new" && styles.chipTextActive]}>New place</Text>
                  </TouchableOpacity>
                </View>
              )}

              {siteSource === "saved" && savedSites.length > 0 ? (
                <View style={styles.siteDropdown}>
                  <TouchableOpacity
                    style={styles.siteDropdownTrigger}
                    activeOpacity={0.85}
                    onPress={() => setSavedSiteMenuOpen((open) => !open)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.siteDropdownHint}>Saved place</Text>
                      <Text style={styles.siteDropdownValue} numberOfLines={1}>
                        {savedSites.find((s) => s.id === selectedSiteId)?.label ?? "Choose a saved site"}
                      </Text>
                    </View>
                    <Text style={styles.siteDropdownChevron}>{savedSiteMenuOpen ? "▴" : "▾"}</Text>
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
                            style={[styles.siteDropdownItem, selected && styles.siteDropdownItemActive, index < savedSites.length - 1 && styles.siteDropdownItemBorder]}
                            activeOpacity={0.85}
                            onPress={() => {
                              setSelectedSiteId(s.id);
                              setSavedSiteMenuOpen(false);
                            }}
                          >
                            <Text style={[styles.siteDropdownItemText, selected && styles.siteDropdownItemTextActive]} numberOfLines={2}>
                              {s.label}
                            </Text>
                            {selected ? <Text style={styles.siteDropdownCheck}>✓</Text> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                </View>
              ) : (
                <>
                  <Text style={styles.label}>Site name</Text>
                  <TextInput style={styles.field} value={newSiteLabel} onChangeText={setNewSiteLabel} placeholder="e.g. Arena Birmingham — North Gate" placeholderTextColor={colors.textMuted} />
                  <Text style={styles.label}>Address</Text>
                  <TextInput style={styles.field} value={newSiteAddress} onChangeText={handleGeocodeSearch} placeholder="Start typing the address…" placeholderTextColor={colors.textMuted} />
                  {suggestions.map((s) => (
                    <TouchableOpacity key={s.id} style={styles.suggestRow} onPress={() => pickSuggestion(s)}>
                      <Text style={styles.suggestText}>{s.label}</Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity style={styles.secondaryBtn} onPress={geocodeFromFields} disabled={geocodeBusy}>
                    <Text style={styles.secondaryBtnText}>{geocodeBusy ? "Looking up…" : "Set check-in pin from address"}</Text>
                  </TouchableOpacity>
                  {newSiteGeocoded && (
                    <View style={styles.pinOk}>
                      <Text style={styles.pinOkText}>✓ Pin set — {newSiteGeocoded.placeName}</Text>
                    </View>
                  )}
                  <View style={styles.saveRow}>
                    <Text style={styles.saveLabel}>Save this place for next time</Text>
                    <Switch value={saveNewSite} onValueChange={setSaveNewSite} trackColor={{ true: colors.accent }} />
                  </View>
                </>
              )}

              {sitePin ? (
                <GeofenceDrawEditor
                  lat={sitePin.lat}
                  lng={sitePin.lng}
                  value={siteGeofence}
                  onChange={setSiteGeofence}
                  height={300}
                />
              ) : null}
            </View>
          )}

          {step === 2 && (
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>Staff requirements</Text>
              <Text style={styles.stepSub}>Add each role, how many you need, and the hourly rate.</Text>
              <View style={styles.chipRow}>
                {SECURITY_ROLES.map((role) => (
                  <TouchableOpacity key={role.id} style={styles.chip} onPress={() => setRoles([...roles, { roleId: role.id, count: 1, rate: role.defaultRate }])}>
                    <Text style={styles.chipText}>+ {role.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {roles.map((sel, index) => {
                const def = SECURITY_ROLES.find((r) => r.id === sel.roleId);
                return (
                  <View key={`${sel.roleId}-${index}`} style={styles.roleCard}>
                    <View style={styles.roleHeader}>
                      <Text style={styles.roleTitle}>{def?.icon} {def?.label}</Text>
                      {roles.length > 1 && (
                        <TouchableOpacity onPress={() => setRoles(roles.filter((_, i) => i !== index))}>
                          <Text style={{ color: colors.error, fontWeight: "700" }}>✕</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <View style={styles.roleRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.miniLabel}>Qty</Text>
                        <TextInput style={styles.miniInput} keyboardType="number-pad" value={sel.count === "" ? "" : String(sel.count)}
                          onChangeText={(t) => setRoles(roles.map((r, i) => i === index ? { ...r, count: t === "" ? "" : Math.max(0, parseInt(t, 10) || 0) } : r))} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.miniLabel}>£/hr</Text>
                        <TextInput style={styles.miniInput} keyboardType="decimal-pad" value={sel.rate === "" ? "" : String(sel.rate)}
                          onChangeText={(t) => setRoles(roles.map((r, i) => i === index ? { ...r, rate: t === "" ? "" : Number(t) || 0 } : r))} />
                      </View>
                    </View>
                  </View>
                );
              })}

              <Text style={[styles.label, { marginTop: spacing.md }]}>Attire (optional)</Text>
              <View style={styles.chipRow}>
                {[{ id: ATTIRE_NONE, label: "No dress code" }, ...ATTIRE_OPTIONS.map((a) => ({ id: a.id, label: a.label })), { id: ATTIRE_CUSTOM, label: "Other" }].map((opt) => (
                  <TouchableOpacity key={opt.id || "none"} style={[styles.chip, attireRequirement === opt.id && styles.chipActive]} onPress={() => setAttireRequirement(opt.id)}>
                    <Text style={[styles.chipText, attireRequirement === opt.id && styles.chipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {attireRequirement === ATTIRE_CUSTOM && (
                <TextInput style={styles.field} value={customAttire} onChangeText={setCustomAttire} placeholder="Describe the dress code" placeholderTextColor={colors.textMuted} />
              )}

              <Text style={styles.label}>Brief notes (optional)</Text>
              <TextInput style={[styles.field, { minHeight: 80, textAlignVertical: "top" }]} value={notes} onChangeText={setNotes} multiline placeholder="Access, reporting point, special instructions…" placeholderTextColor={colors.textMuted} />
            </View>
          )}

          {step === 3 && (
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>How to fill this job</Text>
              <Text style={styles.stepSub}>Post to the marketplace, handpick roster guards, or both.</Text>

              <TouchableOpacity style={[styles.assignCard, postToBoard && styles.assignCardActive]} onPress={() => setPostToBoard(!postToBoard)}>
                <Text style={styles.assignEmoji}>🚀</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.assignTitle}>Post to job board</Text>
                  <Text style={styles.assignDesc}>Nearby guards get notified and can claim open slots.</Text>
                </View>
                <View style={[styles.assignCheck, postToBoard && styles.assignCheckOn]}>{postToBoard && <Text>✓</Text>}</View>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.assignCard, selectSpecific && styles.assignCardActiveAlt]} onPress={() => setSelectSpecific(!selectSpecific)}>
                <Text style={styles.assignEmoji}>👥</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.assignTitle}>Select roster staff</Text>
                  <Text style={styles.assignDesc}>Handpick trusted guards from your agency roster.</Text>
                </View>
                <View style={[styles.assignCheck, selectSpecific && styles.assignCheckOnAlt]}>{selectSpecific && <Text>✓</Text>}</View>
              </TouchableOpacity>

              {selectSpecific && (
                <View style={{ marginTop: spacing.md }}>
                  {loadingRoster ? <ActivityIndicator color={colors.accent} /> : roster.length === 0 ? (
                    <Text style={styles.muted}>No active roster guards. Invite staff from Team first.</Text>
                  ) : roster.map((g) => {
                    const sel = selectedStaff.includes(g.id);
                    return (
                      <TouchableOpacity key={g.id} style={[styles.staffRow, sel && styles.staffRowSel]} onPress={() => toggleStaff(g.id)}>
                        <Text style={styles.staffName}>{g.display_name}{g.is_available ? " · Available" : ""}</Text>
                        <Text style={styles.staffMeta}>Shield {g.shield_score ?? 0} · £{g.hourly_rate ?? "—"}/hr</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {step === 4 && (
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>Review & post</Text>
              <Text style={styles.stepSub}>Check everything before the job goes live.</Text>
              <View style={styles.reviewCard}>
                <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Event: </Text>{eventName}</Text>
                <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Cover: </Text>{formatDateRange(eventDate, eventEndDate)}</Text>
                <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Times: </Text>{fmtTime(startTime)} – {fmtTime(endTime)} ({hours.toFixed(1)} hrs/day)</Text>
                <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Location: </Text>{siteSource === "saved" ? savedSites.find((s) => s.id === selectedSiteId)?.label : newSiteLabel}</Text>
                <Text style={styles.reviewLine}>
                  <Text style={styles.reviewKey}>Boundary: </Text>
                  {isValidPolygon(siteGeofence) ? "Custom on-site zone" : "Pin + 100 m radius"}
                </Text>
                {roles.map((r, i) => {
                  const def = SECURITY_ROLES.find((d) => d.id === r.roleId);
                  return <Text key={i} style={styles.reviewLine}>{qty(r.count)}× {def?.label} @ £{qty(r.rate)}/hr</Text>;
                })}
                {attireLabel ? <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Attire: </Text>{attireLabel}</Text> : null}
                <Text style={styles.reviewLine}><Text style={styles.reviewKey}>Fill: </Text>{postToBoard && selectSpecific ? "Board + roster" : postToBoard ? "Job board" : `${selectedStaff.length} roster staff`}</Text>
              </View>
              <View style={styles.priceCard}>
                <Text style={styles.priceTitle}>Estimated payroll</Text>
                <Text style={styles.priceBig}>£{payrollEstimate.toFixed(2)}</Text>
                <Text style={styles.muted}>{totalStaff} staff × {hours.toFixed(1)} hrs × {dayCount} day{dayCount === 1 ? "" : "s"} — settled via your agency payroll, not Stripe.</Text>
              </View>
            </View>
          )}

          {isConfirm && (
            <View style={styles.confirm}>
              <LinearGradient colors={["rgba(45,212,191,0.2)", "rgba(45,212,191,0.05)"]} style={styles.confirmCircle}>
                <Text style={{ fontSize: 48 }}>🎉</Text>
              </LinearGradient>
              <Text style={styles.confirmTitle}>Job posted!</Text>
              <Text style={styles.confirmText}>Your job is live. Guards have been notified for any open slots on the board.</Text>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        {!isConfirm ? (
          <TouchableOpacity style={[styles.primaryBtn, (!canContinue() || loading) && { opacity: 0.5 }]} disabled={!canContinue() || loading} onPress={step === 4 ? handleSubmit : next}>
            <LinearGradient colors={(!canContinue() || loading) ? ["#555", "#444"] : [colors.accent, "#1fa89e"]} style={styles.primaryBtnInner}>
              <Text style={styles.primaryBtnText}>{loading ? "Posting…" : step === 4 ? "Post job to board" : "Continue"}</Text>
            </LinearGradient>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.primaryBtn} onPress={() => postedBookingId && onSuccess(postedBookingId)}>
            <LinearGradient colors={[colors.accent, "#1fa89e"]} style={styles.primaryBtnInner}>
              <Text style={styles.primaryBtnText}>View booking</Text>
            </LinearGradient>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  headerBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  headerTitle: { ...typography.title, color: colors.text },
  progressContainer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  progressBar: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  progressStep: { flexDirection: "row", alignItems: "center" },
  progressDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  progressDotActive: { borderColor: colors.accent },
  progressDotComplete: { backgroundColor: colors.accent, borderColor: colors.accent },
  progressNum: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  progressNumActive: { color: colors.accent },
  progressCheck: { color: colors.background, fontSize: 14, fontWeight: "700" },
  progressLine: { width: 40, height: 2, backgroundColor: colors.border, marginHorizontal: 4 },
  progressLineComplete: { backgroundColor: colors.accent },
  progressLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm },
  progressLabel: { ...typography.caption, color: colors.textMuted, fontSize: 10, flex: 1, textAlign: "center" },
  progressLabelActive: { color: colors.accent, fontWeight: "600" },
  stepContent: { paddingHorizontal: spacing.lg },
  stepTitle: { ...typography.title, color: colors.text, fontSize: 22, marginBottom: spacing.xs },
  stepSub: { ...typography.body, color: colors.textMuted, marginBottom: spacing.lg },
  label: { ...typography.body, color: colors.text, fontWeight: "600", marginBottom: spacing.sm, marginTop: spacing.sm },
  field: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, color: colors.text, marginBottom: spacing.sm },
  dateCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  dateCardActive: { borderColor: colors.accent },
  dateVal: { ...typography.body, color: colors.text, fontWeight: "600" },
  pickerWrap: { marginBottom: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  pickerDone: { alignItems: "center", paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  pickerDoneText: { ...typography.body, color: colors.accent, fontWeight: "700" },
  timeRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm },
  timeCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, alignItems: "center" },
  timeLbl: { ...typography.caption, color: colors.textMuted },
  timeVal: { ...typography.title, color: colors.text, fontSize: 20 },
  rotaCard: { backgroundColor: "rgba(167,139,250,0.08)", borderRadius: radius.lg, borderWidth: 1, borderColor: "rgba(167,139,250,0.25)", padding: spacing.md, marginTop: spacing.sm },
  rotaTitle: { ...typography.body, color: colors.text, fontWeight: "700", marginBottom: spacing.xs },
  rotaLine: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: 4 },
  rotaHint: { ...typography.caption, color: colors.accent, marginTop: spacing.sm },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { ...typography.bodySmall, color: colors.textMuted, fontWeight: "600" },
  chipTextActive: { color: "#000", fontWeight: "700" },
  siteDropdown: { marginBottom: spacing.md, zIndex: 20 },
  siteDropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  siteDropdownHint: { ...typography.captionMuted, color: colors.textMuted, marginBottom: 2 },
  siteDropdownValue: { ...typography.body, color: colors.text, fontWeight: "600" },
  siteDropdownChevron: { ...typography.title, color: colors.accent, fontSize: 18 },
  siteDropdownList: {
    marginTop: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    overflow: "hidden",
    maxHeight: 240,
  },
  siteDropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  siteDropdownItemBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderMuted },
  siteDropdownItemActive: { backgroundColor: colors.accentSoft },
  siteDropdownItemText: { ...typography.body, color: colors.textSecondary, flex: 1 },
  siteDropdownItemTextActive: { color: colors.text, fontWeight: "600" },
  siteDropdownCheck: { ...typography.label, color: colors.accent, fontWeight: "800" },
  suggestRow: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  suggestText: { ...typography.bodySmall, color: colors.text },
  secondaryBtn: { paddingVertical: spacing.md, alignItems: "center", marginBottom: spacing.sm },
  secondaryBtnText: { ...typography.body, color: colors.accent, fontWeight: "600" },
  pinOk: { backgroundColor: "rgba(45,212,191,0.1)", borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  pinOkText: { ...typography.caption, color: colors.accent },
  saveRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  saveLabel: { ...typography.body, color: colors.textMuted, flex: 1, marginRight: spacing.md },
  roleCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.sm },
  roleHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.sm },
  roleTitle: { ...typography.body, color: colors.text, fontWeight: "600" },
  roleRow: { flexDirection: "row", gap: spacing.md },
  miniLabel: { ...typography.caption, color: colors.textMuted, marginBottom: 4 },
  miniInput: { backgroundColor: colors.surfaceElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, color: colors.text, textAlign: "center" },
  assignCard: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 2, borderColor: colors.border, marginBottom: spacing.sm },
  assignCardActive: { borderColor: colors.accent, backgroundColor: "rgba(0,212,170,0.06)" },
  assignCardActiveAlt: { borderColor: colors.secondary, backgroundColor: "rgba(167,139,250,0.06)" },
  assignEmoji: { fontSize: 28, marginRight: spacing.md },
  assignTitle: { ...typography.body, color: colors.text, fontWeight: "700" },
  assignDesc: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  assignCheck: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  assignCheckOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  assignCheckOnAlt: { borderColor: colors.secondary, backgroundColor: colors.secondary },
  staffRow: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xs },
  staffRowSel: { borderColor: colors.secondary, backgroundColor: "rgba(167,139,250,0.08)" },
  staffName: { ...typography.body, color: colors.text, fontWeight: "600" },
  staffMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  muted: { ...typography.caption, color: colors.textMuted },
  reviewCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.lg, gap: spacing.xs },
  reviewLine: { ...typography.body, color: colors.text },
  reviewKey: { color: colors.textMuted, fontWeight: "600" },
  priceCard: { backgroundColor: "rgba(45,212,191,0.08)", borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: "rgba(45,212,191,0.25)" },
  priceTitle: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.xs },
  priceBig: {
    color: colors.accent,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.3,
    lineHeight: 36,
    marginBottom: spacing.sm,
  },
  confirm: { alignItems: "center", paddingHorizontal: spacing.xl, paddingTop: spacing.xxl },
  confirmCircle: { width: 100, height: 100, borderRadius: 50, alignItems: "center", justifyContent: "center", marginBottom: spacing.xl },
  confirmTitle: { ...typography.display, color: colors.text, fontSize: 28, marginBottom: spacing.md, textAlign: "center" },
  confirmText: { ...typography.body, color: colors.textMuted, textAlign: "center", lineHeight: 24 },
  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.glassBorder, backgroundColor: "rgba(8,10,15,0.85)" },
  primaryBtn: { borderRadius: radius.lg, overflow: "hidden" },
  primaryBtnInner: { alignItems: "center", justifyContent: "center", paddingVertical: spacing.md },
  primaryBtnText: { ...typography.body, color: colors.text, fontWeight: "600", fontSize: 16 },
});

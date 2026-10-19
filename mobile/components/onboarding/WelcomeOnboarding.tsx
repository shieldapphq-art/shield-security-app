/**
 * Shield welcome / auth-entry flow.
 *
 * Auth-first onboarding for the three Shield roles (guard, venue, agency).
 * Structure is inspired by Hostelworld's brand-splash -> value-slides -> auth,
 * rebuilt on Shield's dark + teal system. Ends in Create account / Log in.
 *
 * Two modes:
 *   - full carousel (first launch)
 *   - compact auth panel (returning / after logout), via `skipToAuth`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { colors, typography, spacing, radius } from "../../theme";
import { safeHaptic } from "../../lib/haptics";

const { width } = Dimensions.get("window");
const WELCOME_KEY = "shield-welcome-seen";
const LOGO = require("../../assets/shield-logo.png");

export async function hasSeenWelcome(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) === "true";
  } catch {
    return false;
  }
}

export async function markWelcomeSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(WELCOME_KEY, "true");
  } catch {
    // best-effort
  }
}

// ---------------------------------------------------------------------------
// Slide visuals (looping, always-alive motion so they read well while paging)
// ---------------------------------------------------------------------------

function useLoop(toValue = 1, duration = 2200) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue,
          duration,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [v, toValue, duration]);
  return v;
}

function BrandVisual() {
  const pulse = useLoop(1, 1800);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  return (
    <View style={styles.visual}>
      <Animated.Image
        source={LOGO}
        resizeMode="contain"
        style={[styles.brandLogo, { transform: [{ scale }] }]}
      />
    </View>
  );
}

function NetworkVisual() {
  const float = useLoop(1, 2600);
  const nodes = [
    { label: "Venue", emoji: "🏢", style: styles.nodeTop },
    { label: "Booking", emoji: "📋", style: styles.nodeLeft },
    { label: "Guard", emoji: "🛡️", style: styles.nodeRight },
  ];
  const translate = float.interpolate({ inputRange: [0, 1], outputRange: [0, -8] });

  return (
    <View style={styles.visual}>
      <View style={styles.network}>
        <View style={styles.networkLineLeft} />
        <View style={styles.networkLineRight} />
        <View style={styles.networkLineBase} />
        {nodes.map((n, i) => (
          <Animated.View
            key={n.label}
            style={[
              styles.node,
              n.style,
              { transform: [{ translateY: i === 0 ? translate : Animated.multiply(translate, -1) }] },
            ]}
          >
            <Text style={styles.nodeEmoji}>{n.emoji}</Text>
            <Text style={styles.nodeLabel}>{n.label}</Text>
          </Animated.View>
        ))}
        <View style={styles.networkCore} />
      </View>
    </View>
  );
}

function WorkVisual() {
  const float = useLoop(1, 2400);
  const tilt = float.interpolate({ inputRange: [0, 1], outputRange: ["-2deg", "2deg"] });
  const lift = float.interpolate({ inputRange: [0, 1], outputRange: [4, -4] });

  return (
    <View style={styles.visual}>
      <Animated.View
        style={[styles.shiftCard, { transform: [{ rotate: tilt }, { translateY: lift }] }]}
      >
        <View style={styles.shiftCardTop}>
          <View style={styles.shiftBadge}>
            <View style={styles.shiftBadgeDot} />
            <Text style={styles.shiftBadgeText}>New shift</Text>
          </View>
          <Text style={styles.shiftPay}>£18/hr</Text>
        </View>
        <Text style={styles.shiftTitle}>Door Supervisor</Text>
        <Text style={styles.shiftMeta}>Fri · 20:00–02:00 · Manchester</Text>
        <View style={styles.shiftCta}>
          <Text style={styles.shiftCtaText}>Claim shift</Text>
        </View>
      </Animated.View>
    </View>
  );
}

function MissionVisual() {
  const bubbles = [
    { text: "In position at main gate", side: "left" as const, delay: 0 },
    { text: "Copy. Voice room open", side: "right" as const, delay: 260 },
    { text: "🎙️ Voice room started", side: "left" as const, delay: 520 },
  ];
  return (
    <View style={styles.visual}>
      <View style={styles.chatStack}>
        {bubbles.map((b, i) => (
          <ChatBubble key={i} text={b.text} side={b.side} delay={b.delay} />
        ))}
      </View>
    </View>
  );
}

function ChatBubble({ text, side, delay }: { text: string; side: "left" | "right"; delay: number }) {
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(enter, { toValue: 1, duration: 320, useNativeDriver: true }),
        Animated.delay(2200),
        Animated.timing(enter, { toValue: 0, duration: 260, useNativeDriver: true }),
        Animated.delay(900 - delay),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [enter, delay]);

  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return (
    <Animated.View
      style={[
        styles.chatBubble,
        side === "right" ? styles.chatBubbleRight : styles.chatBubbleLeft,
        { opacity: enter, transform: [{ translateY }] },
      ]}
    >
      <Text style={styles.chatBubbleText}>{text}</Text>
    </Animated.View>
  );
}

function NotifyVisual() {
  const pulse = useLoop(1, 1500);
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });
  const shake = pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-6deg", "0deg", "6deg"] });

  return (
    <View style={styles.visual}>
      <Animated.View
        style={[styles.notifyRing, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
      />
      <Animated.View style={[styles.notifyBell, { transform: [{ rotate: shake }] }]}>
        <Text style={styles.notifyBellEmoji}>🔔</Text>
        <View style={styles.notifyDot} />
      </Animated.View>
    </View>
  );
}

function AuthVisual() {
  const pulse = useLoop(1, 2000);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  return (
    <View style={styles.visual}>
      <Animated.Image
        source={LOGO}
        resizeMode="contain"
        style={[styles.authLogo, { transform: [{ scale }] }]}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------

type SlideKind = "brand" | "value" | "notify" | "auth";
type Slide = {
  id: string;
  kind: SlideKind;
  visual: React.ReactNode;
  eyebrow?: string;
  title: string;
  body: string;
};

const SLIDES: Slide[] = [
  {
    id: "brand",
    kind: "brand",
    visual: <BrandVisual />,
    title: "Welcome to Shield HQ",
    body: "The operating system for security work — venues and security staff in one place.",
  },
  {
    id: "network",
    kind: "value",
    visual: <NetworkVisual />,
    eyebrow: "One operation",
    title: "Everyone on the same booking",
    body: "Venues and guards connected in real time — no spreadsheets, no group texts.",
  },
  {
    id: "work",
    kind: "value",
    visual: <WorkVisual />,
    eyebrow: "Get booked",
    title: "Work that finds you",
    body: "Shifts filled fast and staff booked in a few taps, with pay and details up front.",
  },
  {
    id: "mission",
    kind: "value",
    visual: <MissionVisual />,
    eyebrow: "Mission Control",
    title: "Say it once, the team hears it",
    body: "Check-ins, updates, and instant voice rooms keep everyone working the shift aligned.",
  },
  {
    id: "notify",
    kind: "notify",
    visual: <NotifyVisual />,
    eyebrow: "Stay ready",
    title: "Never miss a shift",
    body: "Turn on alerts for new shifts, messages, and voice rooms the moment they happen.",
  },
  {
    id: "auth",
    kind: "auth",
    visual: <AuthVisual />,
    title: "Ready when you are",
    body: "Create your account or log in to get started.",
  },
];

type Props = {
  skipToAuth?: boolean;
  onCreateAccount: () => void;
  onLogin: () => void;
};

export function WelcomeOnboarding({ skipToAuth = false, onCreateAccount, onLogin }: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const authIndex = SLIDES.length - 1;
  const scrollX = useRef(new Animated.Value(skipToAuth ? authIndex * width : 0)).current;
  const [index, setIndex] = useState(skipToAuth ? authIndex : 0);
  const [askingNotify, setAskingNotify] = useState(false);

  // 0 across the value slides → 1 once fully on the auth slide. Drives the
  // Continue → Create account / Log in morph so the CTAs ease in with the swipe.
  const authProgress = scrollX.interpolate({
    inputRange: [(authIndex - 1) * width, authIndex * width],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  // Slide the dots + primary button up to make room for the Log in button.
  const groupTranslate = authProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [FOOTER_GROUP_OFFSET, 0],
  });
  const extrasTranslate = authProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  });

  // Compact mode jumps straight to the auth panel.
  useEffect(() => {
    if (skipToAuth) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ x: authIndex * width, animated: false });
      });
    }
  }, [skipToAuth, authIndex]);

  // Reaching the auth slide means they've seen the intro.
  useEffect(() => {
    if (index === authIndex) void markWelcomeSeen();
  }, [index, authIndex]);

  const goTo = useCallback((i: number) => {
    scrollRef.current?.scrollTo({ x: i * width, animated: true });
  }, []);

  const current = SLIDES[index];
  const isLast = index === authIndex;

  const handlePrimary = useCallback(async () => {
    safeHaptic("selection");
    if (current.kind === "notify") {
      setAskingNotify(true);
      try {
        await Notifications.requestPermissionsAsync();
      } catch {
        // best-effort — priming only
      } finally {
        setAskingNotify(false);
      }
      goTo(index + 1);
      return;
    }
    goTo(index + 1);
  }, [current.kind, goTo, index]);

  const dots = useMemo(
    () =>
      SLIDES.map((_, i) => {
        const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
        // Stay circular — scale uniformly (no scaleX pill) and brighten in sync
        // with the swipe so the active page feels like a soft pulse.
        const scale = scrollX.interpolate({
          inputRange,
          outputRange: [0.75, 1.35, 0.75],
          extrapolate: "clamp",
        });
        const opacity = scrollX.interpolate({
          inputRange,
          outputRange: [0.25, 1, 0.25],
          extrapolate: "clamp",
        });
        return (
          <Animated.View
            key={i}
            style={[styles.dot, { opacity, transform: [{ scale }] }]}
          />
        );
      }),
    [scrollX],
  );

  return (
    <View style={styles.container}>
      {/* Skip (hidden on the auth slide) */}
      {!isLast ? (
        <TouchableOpacity
          style={[styles.skip, { top: insets.top + 6 }]}
          onPress={() => {
            safeHaptic("selection");
            goTo(authIndex);
          }}
          hitSlop={10}
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      ) : null}

      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: true },
        )}
        onMomentumScrollEnd={(e) =>
          setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
        }
      >
        {SLIDES.map((slide, i) => {
          const inputRange = [(i - 1) * width, i * width, (i + 1) * width];
          const opacity = scrollX.interpolate({
            inputRange,
            outputRange: [0.25, 1, 0.25],
            extrapolate: "clamp",
          });
          const translateY = scrollX.interpolate({
            inputRange,
            outputRange: [28, 0, 28],
            extrapolate: "clamp",
          });
          const scale = scrollX.interpolate({
            inputRange,
            outputRange: [0.9, 1, 0.9],
            extrapolate: "clamp",
          });
          const copyShift = scrollX.interpolate({
            inputRange,
            outputRange: [18, 0, -18],
            extrapolate: "clamp",
          });

          return (
            <View key={slide.id} style={[styles.slide, { paddingTop: insets.top }]}>
              <Animated.View
                style={[
                  styles.visualArea,
                  { opacity, transform: [{ translateY }, { scale }] },
                ]}
              >
                {slide.visual}
              </Animated.View>
              <Animated.View
                style={[
                  styles.copyArea,
                  { opacity, transform: [{ translateX: copyShift }] },
                ]}
              >
                {slide.eyebrow ? <Text style={styles.eyebrow}>{slide.eyebrow}</Text> : null}
                <Text style={styles.title}>{slide.title}</Text>
                <Text style={styles.body}>{slide.body}</Text>
              </Animated.View>
            </View>
          );
        })}
      </Animated.ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        {/* Dots + primary button ride up together as the auth slide arrives. */}
        <Animated.View
          style={[styles.footerGroup, { transform: [{ translateY: groupTranslate }] }]}
        >
          <View style={styles.dots}>{dots}</View>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => {
              if (isLast) {
                safeHaptic("selection");
                onCreateAccount();
              } else {
                handlePrimary();
              }
            }}
            activeOpacity={0.85}
            disabled={askingNotify}
          >
            {/* Cross-faded labels keep the button steady while text swaps. */}
            <Animated.Text
              style={[styles.primaryBtnText, styles.labelStack, { opacity: Animated.subtract(1, authProgress) }]}
              numberOfLines={1}
            >
              {current.kind === "notify"
                ? askingNotify
                  ? "Enabling…"
                  : "Turn on alerts"
                : "Continue"}
            </Animated.Text>
            <Animated.Text
              style={[styles.primaryBtnText, styles.labelStack, { opacity: authProgress }]}
              numberOfLines={1}
            >
              Create account
            </Animated.Text>
            {/* Spacer to give the button its height (labels are absolute). */}
            <Text style={[styles.primaryBtnText, styles.labelSpacer]}>Create account</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Log in + legal ease in beneath the primary button on the auth slide. */}
        <Animated.View
          pointerEvents={isLast ? "auto" : "none"}
          style={[
            styles.authExtras,
            { opacity: authProgress, transform: [{ translateY: extrasTranslate }] },
          ]}
        >
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              safeHaptic("selection");
              onLogin();
            }}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryBtnText}>Log in</Text>
          </TouchableOpacity>
          <Text style={styles.legal}>
            By continuing you agree to Shield HQ&apos;s Terms and Privacy Policy.
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

const NODE = 74;

// Footer geometry. The group (dots + primary button) sits at the bottom on the
// value slides, then rides up by this offset so the Log in button + legal can
// ease into the space beneath it on the auth slide. Derived from the heights
// below: authExtras (SECONDARY_H + gap + legal) so the primary lands where
// "Create account" belongs.
const PRIMARY_H = 54;
const SECONDARY_H = 54;
const FOOTER_GAP = 12;
const LEGAL_H = 44;
const FOOTER_GROUP_OFFSET = FOOTER_GAP + SECONDARY_H + LEGAL_H; // 110

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  skip: {
    position: "absolute",
    right: spacing.lg,
    zIndex: 10,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  skipText: { ...typography.label, color: colors.textMuted },

  slide: { width, flex: 1 },
  visualArea: {
    flex: 1,
    minHeight: 260,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  copyArea: {
    paddingHorizontal: spacing.xl + 4,
    paddingBottom: spacing.xxl,
  },
  eyebrow: {
    ...typography.label,
    color: colors.accent,
    textTransform: "uppercase",
    letterSpacing: 1.6,
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.display,
    fontSize: 30,
    lineHeight: 36,
    color: colors.text,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 22,
  },

  visual: { alignItems: "center", justifyContent: "center", width: "100%" },

  // Brand — glow is baked into the transparent PNG so it hugs the shield
  // shape (no rectangular view shadow / box).
  brandLogo: {
    width: 210,
    height: 210,
  },
  authLogo: {
    width: 168,
    height: 168,
  },

  // Network
  network: {
    width: 280,
    height: 260,
    alignItems: "center",
    justifyContent: "center",
  },
  node: {
    position: "absolute",
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  nodeTop: { top: 0 },
  nodeLeft: { bottom: 10, left: 18 },
  nodeRight: { bottom: 10, right: 18 },
  nodeEmoji: { fontSize: 26 },
  nodeLabel: { ...typography.captionMuted, color: colors.textSecondary, marginTop: 2 },
  networkCore: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  networkLineLeft: {
    position: "absolute",
    width: 1,
    height: 120,
    backgroundColor: colors.border,
    top: 70,
    left: 92,
    transform: [{ rotate: "35deg" }],
  },
  networkLineRight: {
    position: "absolute",
    width: 1,
    height: 120,
    backgroundColor: colors.border,
    top: 70,
    right: 92,
    transform: [{ rotate: "-35deg" }],
  },
  networkLineBase: {
    position: "absolute",
    width: 150,
    height: 1,
    backgroundColor: colors.border,
    bottom: 44,
  },

  // Work
  shiftCard: {
    width: 250,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  shiftCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  shiftBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  shiftBadgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  shiftBadgeText: { ...typography.captionMuted, color: colors.successLight, fontWeight: "700" },
  shiftPay: { ...typography.title, color: colors.accent, fontWeight: "800" },
  shiftTitle: { ...typography.title, color: colors.text, fontWeight: "700" },
  shiftMeta: { ...typography.bodySmall, color: colors.textMuted, marginTop: 4 },
  shiftCta: {
    marginTop: spacing.lg,
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    alignItems: "center",
  },
  shiftCtaText: { ...typography.label, color: colors.textInverse, fontWeight: "800" },

  // Mission chat
  chatStack: { width: 260, gap: spacing.sm },
  chatBubble: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 16,
    maxWidth: "82%",
  },
  chatBubbleLeft: {
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  chatBubbleRight: {
    alignSelf: "flex-end",
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.glassBorderAccent,
    borderBottomRightRadius: 4,
  },
  chatBubbleText: { ...typography.bodySmall, color: colors.text },

  // Notify
  notifyRing: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: colors.accent,
  },
  notifyBell: {
    width: 100,
    height: 100,
    borderRadius: 28,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  notifyBellEmoji: { fontSize: 44 },
  notifyDot: {
    position: "absolute",
    top: 22,
    right: 26,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.error,
    borderWidth: 2,
    borderColor: colors.surfaceElevated,
  },

  // Footer
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  footerGroup: {
    // Sits above authExtras in flow; transform slides it without reflow.
  },
  authExtras: {
    marginTop: FOOTER_GAP,
  },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginBottom: spacing.lg,
    height: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  primaryBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    height: PRIMARY_H,
    alignItems: "center",
    justifyContent: "center",
  },
  labelStack: {
    position: "absolute",
    textAlign: "center",
  },
  labelSpacer: { opacity: 0 },
  primaryBtnText: { ...typography.body, color: colors.textInverse, fontWeight: "800" },
  secondaryBtn: {
    borderRadius: radius.lg,
    height: SECONDARY_H,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  secondaryBtnText: { ...typography.body, color: colors.text, fontWeight: "700" },
  legal: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
});

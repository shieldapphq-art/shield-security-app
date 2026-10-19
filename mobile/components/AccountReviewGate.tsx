import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../theme";
import { accountReviewMessage, isAccountApproved } from "../lib/accountReview";
import { safeHaptic } from "../lib/haptics";

const SUPPORT_EMAIL = "questions@shieldhq.co.uk";

type ChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  active?: boolean;
  onPress?: () => void;
};

export function AccountReviewGate({
  status,
  notes,
  roleLabel,
  onOpenDocuments,
}: {
  status: string | null | undefined;
  notes?: string | null;
  roleLabel: string;
  onOpenDocuments?: () => void;
}) {
  const msg = accountReviewMessage(status, notes);
  const rejected = (status || "").toLowerCase() === "rejected";
  const flagged = (status || "").toLowerCase() === "flagged";
  const pending = !rejected && !flagged && !isAccountApproved(status);

  const pulse = useRef(new Animated.Value(0)).current;
  const [tapCount, setTapCount] = useState(0);

  useEffect(() => {
    if (!pending) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pending, pulse]);

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.15, 0.45],
  });

  const checklist: ChecklistItem[] = [
    { id: "signup", label: "Account created", done: true },
    {
      id: "docs",
      label: "Upload photo ID",
      done: false,
      active: pending,
      onPress: onOpenDocuments,
    },
    {
      id: "review",
      label: rejected
        ? "Review declined"
        : flagged
          ? "Needs more info"
          : "Founder review",
      done: isAccountApproved(status),
      active: pending || flagged,
    },
  ];

  const onShieldTap = () => {
    if (!pending) return;
    safeHaptic("light");
    setTapCount((n) => n + 1);
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.eyebrow}>{roleLabel}</Text>

      <Pressable onPress={onShieldTap} style={styles.hero} accessibilityRole="button">
        <Animated.View style={[styles.ring, { opacity: ringOpacity, transform: [{ scale }] }]} />
        <Animated.View style={[styles.badge, { transform: [{ scale }] }]}>
          <Text style={styles.badgeIcon}>{rejected ? "!" : "✓"}</Text>
        </Animated.View>
      </Pressable>

      <Text style={styles.title}>{msg.title}</Text>
      <Text style={styles.body}>
        {rejected || flagged
          ? msg.body
          : "Hang tight — we’ll email you when you’re verified."}
      </Text>

      {pending ? (
        <View style={styles.checklist}>
          {checklist.map((item) => {
            const Row = item.onPress ? Pressable : View;
            return (
              <Row
                key={item.id}
                style={styles.checkRow}
                onPress={
                  item.onPress
                    ? () => {
                        safeHaptic("selection");
                        item.onPress?.();
                      }
                    : undefined
                }
              >
                <View
                  style={[
                    styles.checkDot,
                    item.done && styles.checkDotDone,
                    item.active && !item.done && styles.checkDotActive,
                  ]}
                >
                  <Text style={styles.checkMark}>{item.done ? "✓" : item.active ? "…" : ""}</Text>
                </View>
                <Text
                  style={[
                    styles.checkLabel,
                    item.done && styles.checkLabelDone,
                    item.onPress && styles.checkLabelLink,
                  ]}
                >
                  {item.label}
                  {item.onPress ? " →" : ""}
                </Text>
              </Row>
            );
          })}
        </View>
      ) : null}

      {pending && tapCount > 0 ? (
        <Text style={styles.funHint}>
          {tapCount < 3
            ? "We’re on it."
            : tapCount < 6
              ? "Still reviewing — coffee helps."
              : "Patience earns the shield."}
        </Text>
      ) : null}

      {notes?.trim() && (rejected || flagged) ? (
        <View style={styles.notesBox}>
          <Text style={styles.notesLabel}>Note from Shield</Text>
          <Text style={styles.notesBody}>{notes.trim()}</Text>
        </View>
      ) : null}

      {onOpenDocuments ? (
        <Pressable
          style={styles.cta}
          onPress={() => {
            safeHaptic("medium");
            onOpenDocuments();
          }}
        >
          <Text style={styles.ctaText}>
            {pending ? "Add documents" : "Open documents"}
          </Text>
        </Pressable>
      ) : null}

      <Text
        style={styles.support}
        onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
      >
        Questions? {SUPPORT_EMAIL}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    padding: spacing.xl,
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  eyebrow: {
    ...typography.caption,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1.2,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  hero: {
    alignSelf: "center",
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  ring: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.accent,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeIcon: {
    fontSize: 28,
    color: colors.accent,
    fontWeight: "700",
  },
  title: {
    ...typography.title,
    fontSize: 26,
    color: colors.text,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: spacing.xl,
  },
  checklist: {
    gap: spacing.md,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  checkDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  checkDotDone: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkDotActive: {
    borderColor: colors.accent,
  },
  checkMark: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  checkLabel: {
    ...typography.body,
    color: colors.textSecondary,
    flex: 1,
  },
  checkLabelDone: {
    color: colors.textMuted,
  },
  checkLabelLink: {
    color: colors.accent,
  },
  funHint: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  notesBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  notesLabel: {
    ...typography.caption,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  notesBody: {
    ...typography.body,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
  },
  ctaText: {
    ...typography.label,
    color: colors.text,
    fontWeight: "700",
  },
  support: {
    ...typography.caption,
    color: colors.accent,
    textAlign: "center",
    marginTop: spacing.xl,
  },
});

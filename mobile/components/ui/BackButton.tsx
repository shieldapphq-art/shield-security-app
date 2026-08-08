import { TouchableOpacity, Text, StyleSheet } from "react-native";
import { colors, spacing, typography } from "../../theme";
import { backOr } from "../../lib/navigation";

interface BackButtonProps {
  label?: string;
  onPress?: () => void;
  /** Where to go when there is no history (deep link / cold start). */
  fallback?: string;
  style?: any;
}

export function BackButton({
  label = "Back",
  onPress,
  fallback = "/(tabs)/explore",
  style,
}: BackButtonProps) {
  const handlePress = () => {
    if (onPress) {
      onPress();
    } else {
      backOr(fallback);
    }
  };

  return (
    <TouchableOpacity 
      style={[styles.container, style]} 
      onPress={handlePress}
      activeOpacity={0.7}
    >
      <Text style={styles.label}>← {label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.sm,
    alignSelf: "flex-start",
  },
  label: {
    ...typography.body,
    color: colors.accent,
  },
});

/**
 * Map / Satellite pill toggle plus an independent 3D switch, shown as an
 * overlay on interactive maps. 3D works on both base styles — extruded
 * buildings over the dark map or over satellite imagery.
 * Owns nothing — parent holds the state and passes it down.
 */

import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius, typography } from "../../theme";

export type MapStyleChoice = "dark" | "satellite";

type Props = {
  value: MapStyleChoice;
  onChange: (next: MapStyleChoice) => void;
  threeD: boolean;
  onToggle3D: (next: boolean) => void;
  style?: StyleProp<ViewStyle>;
};

const OPTIONS: { key: MapStyleChoice; label: string }[] = [
  { key: "dark", label: "Map" },
  { key: "satellite", label: "Satellite" },
];

export function MapStyleToggle({ value, onChange, threeD, onToggle3D, style }: Props) {
  return (
    <View style={[styles.wrap, style]}>
      {OPTIONS.map((opt) => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[styles.btn, active && styles.btnActive]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
      <View style={styles.divider} />
      <TouchableOpacity
        style={[styles.btn, threeD && styles.btnActive3D]}
        onPress={() => onToggle3D(!threeD)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: threeD }}
      >
        <Text style={[styles.label, threeD && styles.labelActive3D]}>3D</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(12,13,16,0.9)",
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderRadius: radius.full,
    padding: 3,
  },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  btnActive: {
    backgroundColor: colors.accent,
  },
  btnActive3D: {
    backgroundColor: "rgba(0,212,170,0.2)",
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  divider: {
    width: 1,
    height: 16,
    backgroundColor: colors.glassBorder,
    marginHorizontal: 3,
  },
  label: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: "700",
    fontSize: 12,
  },
  labelActive: {
    color: "#04110f",
  },
  labelActive3D: {
    color: colors.accent,
  },
});

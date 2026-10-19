/**
 * Shield mobile — operational design tokens.
 * Flat surfaces, one accent, minimal decoration.
 */

export const colors = {
  // Base
  background: "#0a0a0a",
  backgroundAlt: "#111111",

  // Solid surfaces (no glass)
  surface: "#161616",
  surfaceElevated: "#1c1c1c",
  surfaceHover: "#222222",

  // Legacy glass keys → map to solid borders/surfaces for older components
  glass: "#161616",
  glassStrong: "#1c1c1c",
  glassBorder: "#2a2a2a",
  glassBorderLight: "#333333",
  glassBorderAccent: "rgba(0, 212, 170, 0.35)",

  border: "#2a2a2a",
  borderMuted: "#1f1f1f",
  borderActive: "#00d4aa",

  // Text
  text: "#f5f5f5",
  textSecondary: "#a3a3a3",
  textMuted: "#737373",
  textInverse: "#0a0a0a",

  // Primary accent — used sparingly (CTAs, active states, links)
  accent: "#00d4aa",
  accentLight: "#33ddbb",
  accentDark: "#00a888",
  accentMuted: "rgba(0, 212, 170, 0.2)",
  accentSoft: "rgba(0, 212, 170, 0.1)",
  accentGlow: "rgba(0, 212, 170, 0.25)",

  // Secondary — muted slate, not purple
  secondary: "#737373",
  secondaryLight: "#a3a3a3",
  secondaryDark: "#525252",
  secondarySoft: "rgba(163, 163, 163, 0.12)",

  // Status
  success: "#22c55e",
  successLight: "#4ade80",
  successSoft: "rgba(34, 197, 94, 0.12)",
  successGlow: "rgba(34, 197, 94, 0.2)",

  warning: "#eab308",
  warningLight: "#facc15",
  warningSoft: "rgba(234, 179, 8, 0.12)",
  warningGlow: "rgba(234, 179, 8, 0.2)",

  error: "#ef4444",
  errorLight: "#f87171",
  errorSoft: "rgba(239, 68, 68, 0.12)",
  errorGlow: "rgba(239, 68, 68, 0.2)",

  info: "#3b82f6",
  infoLight: "#60a5fa",
  infoSoft: "rgba(59, 130, 246, 0.12)",

  live: "#22c55e",
  liveGlow: "rgba(34, 197, 94, 0.3)",

  // Buttons
  primaryBtn: "#00d4aa",
  primaryBtnPressed: "#00b894",
  primaryBtnGlow: "transparent",

  // Legacy gradient/orb keys (unused in flat UI; kept for imports)
  gradientStart: "#0a0a0a",
  gradientMid: "#111111",
  gradientEnd: "#0a0a0a",
  cardGradientStart: "#161616",
  cardGradientEnd: "#161616",
  orbTeal: "transparent",
  orbCyan: "transparent",
  orbPurple: "transparent",
  orbBlue: "transparent",
} as const;

/** Flat colour pairs — both stops identical so LinearGradient callers still work. */
export const gradients = {
  card: [colors.surface, colors.surface] as [string, string],
  cardHover: [colors.surfaceHover, colors.surfaceHover] as [string, string],
  accent: [colors.accent, colors.accent] as [string, string],
  accentSoft: [colors.accentSoft, colors.accentSoft] as [string, string],
  success: [colors.success, colors.success] as [string, string],
  successSoft: [colors.successSoft, colors.successSoft] as [string, string],
  warning: [colors.warning, colors.warning] as [string, string],
  warningSoft: [colors.warningSoft, colors.warningSoft] as [string, string],
  error: [colors.error, colors.error] as [string, string],
  premium: [colors.surfaceElevated, colors.surfaceElevated] as [string, string],
  gold: [colors.warning, colors.warning] as [string, string],
  orbTeal: ["transparent", "transparent"] as [string, string],
  orbPurple: ["transparent", "transparent"] as [string, string],
  darkCard: [colors.surfaceElevated, colors.surfaceElevated] as [string, string],
  darkCardAlt: [colors.surface, colors.surface] as [string, string],
} as const;

export const typography = {
  display: { fontSize: 24, fontWeight: "600" as const, letterSpacing: -0.4, lineHeight: 30 },
  title: { fontSize: 18, fontWeight: "600" as const, letterSpacing: -0.2, lineHeight: 24 },
  titleCard: { fontSize: 15, fontWeight: "600" as const, lineHeight: 20 },
  body: { fontSize: 15, fontWeight: "400" as const, lineHeight: 22 },
  bodySmall: { fontSize: 14, fontWeight: "400" as const, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: "500" as const },
  caption: { fontSize: 12, fontWeight: "400" as const },
  captionMuted: { fontSize: 11, fontWeight: "500" as const },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const radius = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  full: 999,
} as const;

export const shadows = {
  glow: {
    shadowColor: "transparent",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  glowSm: {
    shadowColor: "transparent",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  subtle: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
} as const;

export const animations = {
  spring: { damping: 20, stiffness: 300 },
  springGentle: { damping: 25, stiffness: 200 },
  timing: { duration: 200 },
  timingSlow: { duration: 350 },
} as const;

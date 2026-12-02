/** RMW CRM mobile design tokens, matched to the web CRM: slate text on a cool off-white page,
    one action blue, deep navy chrome, hairline borders and soft neutral shadows. */
export const colors = {
  navy: "#0B1530",
  navyDeep: "#070E22",
  navySoft: "#1E2A4A",
  primary: "#2563EB",
  primarySoft: "#EBF2FE",
  primaryText: "#1D4ED8",
  gold: "#F59E0B",
  goldSoft: "#FFFBEB",
  saffron: "#F7871B",
  page: "#F7F8FA",
  card: "#FFFFFF",
  border: "#E2E5EA",
  input: "#D2D6DD",
  text: "#0F172A",
  textMuted: "#6B7280",
  textFaint: "#94A3B8",
  success: "#059669",
  successSoft: "#ECFDF5",
  danger: "#DC2626",
  dangerSoft: "#FEF2F2",
  warning: "#D97706",
  warningSoft: "#FFFBEB",
  whatsapp: "#1DAA61",
  violet: "#7C3AED",
  blue: "#2563EB",
};

/** The web uses flat surfaces; these stay as near-flat pairs so existing gradient screens read the same way. */
export const gradients = {
  brand: ["#070E22", "#0B1530", "#14224A"] as const,
  gold: ["#FBBF24", "#F59E0B"] as const,
  primary: ["#2563EB", "#1D4ED8"] as const,
  pipeline: ["#2563EB", "#0EA5E9", "#F59E0B", "#10B981"] as const,
};

export const radius = { sm: 6, md: 8, lg: 10, card: 16, pill: 999 };

export const shadow = {
  card: { shadowColor: "#101828", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  float: { shadowColor: "#101828", shadowOpacity: 0.16, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
};

/** Status colours stored in the CRM (`lead_statuses.color`) → badge colours. */
export const statusTone: Record<string, { bg: string; fg: string }> = {
  slate: { bg: "#F8FAFC", fg: "#334155" },
  gray: { bg: "#F9FAFB", fg: "#374151" },
  blue: { bg: "#EFF6FF", fg: "#1D4ED8" },
  sky: { bg: "#F0F9FF", fg: "#0369A1" },
  indigo: { bg: "#EEF2FF", fg: "#4338CA" },
  violet: { bg: "#F5F3FF", fg: "#6D28D9" },
  purple: { bg: "#FAF5FF", fg: "#7E22CE" },
  amber: { bg: "#FFFBEB", fg: "#92400E" },
  yellow: { bg: "#FEFCE8", fg: "#A16207" },
  orange: { bg: "#FFF7ED", fg: "#C2410C" },
  green: { bg: "#F0FDF4", fg: "#15803D" },
  emerald: { bg: "#ECFDF5", fg: "#047857" },
  teal: { bg: "#F0FDFA", fg: "#0F766E" },
  red: { bg: "#FEF2F2", fg: "#B91C1C" },
  rose: { bg: "#FFF1F2", fg: "#BE123C" },
};

export const websiteTone: Record<string, { bg: string; fg: string; solid: string }> = {
  MPF: { bg: "#F0FDFA", fg: "#0F766E", solid: "#14B8A6" },
  RMW: { bg: "#FFF1F2", fg: "#BE123C", solid: "#E11D48" },
  CT: { bg: "#FAF5FF", fg: "#7E22CE", solid: "#9333EA" },
  CTMPL: { bg: "#ECFDF5", fg: "#047857", solid: "#10B981" },
};

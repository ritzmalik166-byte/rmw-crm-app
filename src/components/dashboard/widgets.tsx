import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, LayoutAnimation, Pressable, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { Text } from "@/components/Typography";
import type { IconName } from "@/components/ui";
import { colors, radius, shadow } from "@/lib/theme";

/** Counts from the previous value to the new one (subtle, ~600ms). */
export function AnimatedNumber({ value, style }: { value?: number | null; style?: StyleProp<TextStyle> }) {
  const target = value ?? 0;
  const anim = useRef(new Animated.Value(target)).current;
  const [shown, setShown] = useState(target);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    Animated.timing(anim, { toValue: target, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [target, anim]);
  return <Text style={style}>{value == null ? "–" : shown.toLocaleString("en-IN")}</Text>;
}

/** Tiny 7-point line chart. */
export function Sparkline({ data, color = colors.primary, width = 72, height = 24 }: { data?: number[]; color?: string; width?: number; height?: number }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (width - 4) + 2, height - 3 - (v / max) * (height - 6)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1]!;
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={1.75} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </Svg>
  );
}

export function Delta({ current, previous, goodWhenUp = true, label }: { current?: number; previous?: number; goodWhenUp?: boolean; label: string }) {
  if (current == null || previous == null) return null;
  const diff = current - previous;
  const good = diff === 0 ? null : (diff > 0) === goodWhenUp;
  const fg = good == null ? colors.textMuted : good ? colors.success : colors.danger;
  const pct = previous ? `${Math.abs(Math.round((diff / previous) * 100))}%` : diff ? "new" : "0%";
  return (
    <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={1}>
      <Text style={{ color: fg, fontWeight: "600" }}>{diff > 0 ? "▲" : diff < 0 ? "▼" : "•"} {pct}</Text> vs {label}
    </Text>
  );
}

/** Six-tone palette mapped onto theme colours. */
export const TONES = {
  blue: { fg: colors.primary, bg: colors.primarySoft },
  sky: { fg: colors.primaryText, bg: colors.primarySoft },
  indigo: { fg: colors.violet, bg: "#F1ECFF" },
  amber: { fg: colors.warning, bg: colors.warningSoft },
  red: { fg: colors.danger, bg: colors.dangerSoft },
  green: { fg: colors.success, bg: colors.successSoft },
  slate: { fg: colors.textMuted, bg: colors.page },
} as const;
export type Tone = keyof typeof TONES;

export type Kpi = { label: string; value?: number; icon: IconName; tone: Tone; onPress?: () => void; delta?: ReactNode; trend?: number[] };

export function KpiTile({ k, loading }: { k: Kpi; loading?: boolean }) {
  const t = TONES[k.tone];
  return (
    <Pressable onPress={k.onPress} disabled={!k.onPress} style={({ pressed }) => [st.kpi, pressed && { opacity: 0.85 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={[st.kpiIcon, { backgroundColor: t.bg }]}><Ionicons name={k.icon} size={15} color={t.fg} /></View>
        <Text style={st.kpiLabel} numberOfLines={2}>{k.label}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 8 }}>
        {loading ? <View style={[st.bone, { width: 44, height: 22 }]} /> : <AnimatedNumber value={k.value} style={st.kpiValue} />}
        <Sparkline data={k.trend} color={t.fg} width={56} height={22} />
      </View>
      {k.delta ? <View style={{ marginTop: 4 }}>{k.delta}</View> : null}
    </Pressable>
  );
}

/** 2-column grid of KPI tiles. */
export function KpiGrid({ items, loading }: { items: Kpi[]; loading?: boolean }) {
  return <View style={st.grid}>{items.map((k) => <KpiTile key={k.label} k={k} loading={loading} />)}</View>;
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.panel, style]}>{children}</View>;
}

/** Section heading with optional right link and optional collapse toggle. */
export function SectionHead({ title, icon, action, onAction, open, onToggle }: { title: string; icon?: IconName; action?: string; onAction?: () => void; open?: boolean; onToggle?: () => void }) {
  return (
    <View style={st.head}>
      <Pressable onPress={onToggle} disabled={!onToggle} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }} hitSlop={6}>
        {icon ? <Ionicons name={icon} size={16} color={colors.textMuted} /> : null}
        <Text style={st.headTitle} numberOfLines={1}>{title}</Text>
        {onToggle ? <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={colors.textFaint} /> : null}
      </Pressable>
      {action ? <Text style={st.link} onPress={onAction} suppressHighlighting>{action}</Text> : null}
    </View>
  );
}

/** Section that can be collapsed; children render only when open. */
export function Collapsible({ title, icon, action, onAction, defaultOpen = true, children }: { title: string; icon?: IconName; action?: string; onAction?: () => void; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View>
      <SectionHead title={title} icon={icon} action={action} onAction={onAction} open={open}
        onToggle={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen((o) => !o); }} />
      {open ? children : null}
    </View>
  );
}

export function SkeletonRows({ n = 3, h = 56 }: { n?: number; h?: number }) {
  return <View style={{ gap: 8, padding: 12 }}>{Array.from({ length: n }, (_, i) => <View key={i} style={[st.bone, { height: h }]} />)}</View>;
}

export const st = StyleSheet.create({
  panel: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: "hidden", ...shadow.card },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  headTitle: { fontSize: 15, fontWeight: "600", color: colors.text, flexShrink: 1 },
  link: { color: colors.primary, fontWeight: "600", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpi: { flexBasis: "47%", flexGrow: 1, backgroundColor: colors.card, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 12, ...shadow.card },
  kpiIcon: { width: 28, height: 28, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  kpiLabel: { flex: 1, fontSize: 12, color: colors.textMuted, fontWeight: "500" },
  kpiValue: { fontSize: 22, fontWeight: "700", color: colors.text },
  bone: { backgroundColor: colors.border, borderRadius: radius.md, opacity: 0.6 },
});

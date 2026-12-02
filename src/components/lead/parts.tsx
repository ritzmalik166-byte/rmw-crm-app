import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useState, type ReactNode } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Avatar, Badge, Button, Chip, Input, type IconName } from "@/components/ui";
import { formatDateTime, timeAgo, titleCase } from "@/lib/format";
import { colors, radius, shadow } from "@/lib/theme";
import type { LeadDetail } from "@/lib/types";
import { activityMeta, channelOf, describeActivity, pageKind, parseJson, UTM_FIELDS, type Attr } from "./attribution";

/* ───────────── primitives ───────────── */

export const tap = () => void Haptics.selectionAsync();

export function copyText(value?: string | null) {
  if (!value) return;
  void Clipboard.setStringAsync(String(value));
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

/** Small copy icon that flips to a check for a moment. */
export function CopyButton({ value, label }: { value?: string | null; label: string }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <Pressable accessibilityLabel={`Copy ${label}`} hitSlop={8} onPress={() => { copyText(value); setDone(true); setTimeout(() => setDone(false), 1200); }} style={({ pressed }) => [ps.iconBtn, pressed && { backgroundColor: colors.page }]}>
      <Ionicons name={done ? "checkmark" : "copy-outline"} size={15} color={done ? colors.success : colors.textMuted} />
    </Pressable>
  );
}

/** Web `.kv-label`: 11px, uppercase, letter-spaced, muted. */
export function KvLabel({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[ps.kvLabel, style]}>{children}</Text>;
}

export function Panel({ title, right, children, tone }: { title?: string; right?: ReactNode; children: ReactNode; tone?: { bg: string; border: string } }) {
  return (
    <View style={[ps.panel, tone && { backgroundColor: tone.bg, borderColor: tone.border }]}>
      {title ? (
        <View style={ps.panelHead}>
          <Text style={ps.panelTitle}>{title}</Text>
          {right}
        </View>
      ) : null}
      <View style={{ padding: 14, gap: 10 }}>{children}</View>
    </View>
  );
}

/** label / value row, values that look like URLs open in the browser. */
export function KvRow({ label, value, mono, link, last }: { label: string; value?: string | null; mono?: boolean; link?: boolean; last?: boolean }) {
  const isUrl = link ?? /^https?:\/\//i.test(String(value || ""));
  return (
    <View style={[ps.kvRow, !last && ps.divider]}>
      <Text style={ps.kvKey}>{label}</Text>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
        {!value ? <Text style={[ps.kvVal, { color: colors.textFaint }]}>—</Text>
          : isUrl ? (
            <Pressable style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }} onPress={() => void Linking.openURL(value)}>
              <Text style={[ps.kvVal, { color: colors.primary, flex: 1 }]} numberOfLines={2}>{value.replace(/^https?:\/\/(www\.)?/, "")}</Text>
              <Ionicons name="open-outline" size={13} color={colors.primary} />
            </Pressable>
          ) : <Text selectable style={[ps.kvVal, { flex: 1 }, mono && ps.mono]}>{value}</Text>}
        {value ? <CopyButton value={value} label={label} /> : null}
      </View>
    </View>
  );
}

/* ───────────── stepper / tiles ───────────── */

type StepStatus = { id: number; name: string; sort_order?: number; is_closed?: number | boolean };

/** Visual pipeline of active statuses; tap a stage to move the lead there. */
export function StatusStepper({ statuses, current, onPick, disabled }: { statuses: StepStatus[]; current: number; onPick: (id: number) => void; disabled?: boolean }) {
  if (!statuses.length) return null;
  const list = [...statuses].sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0));
  const idx = list.findIndex((s) => s.id === current);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", paddingHorizontal: 14 }}>
      {list.map((s, i) => {
        const active = i === idx;
        const past = idx >= 0 && i < idx && !s.is_closed;
        return (
          <View key={s.id} style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable
              disabled={disabled || active}
              accessibilityLabel={active ? `Current status ${s.name}` : `Move to ${s.name}`}
              onPress={() => { tap(); onPick(s.id); }}
              style={({ pressed }) => [ps.step, active ? ps.stepActive : past ? ps.stepPast : null, disabled && !active && { opacity: 0.6 }, pressed && { opacity: 0.75 }]}
            >
              {past ? <Ionicons name="checkmark" size={13} color={colors.primary} /> : <View style={[ps.stepDot, { backgroundColor: active ? "#fff" : colors.input }]} />}
              <Text style={[ps.stepText, active ? { color: "#fff" } : past ? { color: colors.primary } : null]}>{s.name}</Text>
            </Pressable>
            {i < list.length - 1 ? <View style={[ps.stepLine, (past || active) && { backgroundColor: colors.primary, opacity: 0.4 }]} /> : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

export function StatTile({ icon, label, value, tone = colors.textMuted, sub }: { icon: IconName; label: string; value: ReactNode; tone?: string; sub?: string }) {
  return (
    <View style={ps.tile}>
      <View style={[ps.tileIcon, { backgroundColor: `${tone}14` }]}><Ionicons name={icon} size={16} color={tone} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <KvLabel>{label}</KvLabel>
        {typeof value === "string" || typeof value === "number" ? <Text style={ps.tileVal} numberOfLines={2}>{value}</Text> : value}
        {sub ? <Text style={{ fontSize: 11, color: colors.textFaint }} numberOfLines={1}>{sub}</Text> : null}
      </View>
    </View>
  );
}

/* ───────────── source attribution (non-Meta) ───────────── */

export function SourceCard({ lead }: { lead: LeadDetail }) {
  const a = (lead.attribution || {}) as Attr;
  const extra = parseJson<Record<string, unknown>>(a.extra, {});
  const ch = channelOf(a);
  const hasUtm = UTM_FIELDS.some(([k]) => a[k]);
  const kind = pageKind(a, lead, extra);
  const pageUrl = kind.url ? (/^https?:/i.test(kind.url) ? kind.url : `https://${kind.url}`) : null;
  const clickId = [a.gclid && `gclid ${a.gclid}`, a.fbclid && `fbclid ${a.fbclid}`, a.msclkid && `msclkid ${a.msclkid}`].filter(Boolean).join(" · ");
  const heard = (extra.self_reported_source as string | undefined) || null;
  const rows: { label: string; value?: string | null; mono?: boolean; link?: boolean }[] = [
    { label: "Source", value: a.source ?? lead.source },
    { label: "Medium", value: a.medium ?? lead.medium },
    { label: "Campaign", value: a.campaign ?? lead.campaign },
    { label: "Term", value: a.term },
    { label: "Content", value: a.content },
    { label: kind.label, value: pageUrl },
    { label: "Referrer", value: a.referrer },
    { label: "Page / form", value: a.page_name || lead.form_type },
    ...(hasUtm ? UTM_FIELDS.map(([k, label]) => ({ label, value: a[k], mono: true })) : []),
    { label: "Click ID", value: clickId || null, mono: true, link: false },
    { label: "Heard about us", value: heard },
  ];
  return (
    <Panel title="Source attribution">
      <View style={[ps.channel, { backgroundColor: ch.bg, borderColor: `${ch.fg}33` }]}>
        <View style={[ps.channelDot, { backgroundColor: ch.fg }]} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "700", color: ch.fg }}>{ch.label}</Text>
          {hasUtm || ch.why ? <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 }}>{hasUtm ? "Tagged with UTM parameters." : ch.why}</Text> : null}
        </View>
      </View>
      <View>{rows.map((r, i) => <KvRow key={r.label} {...r} last={i === rows.length - 1} />)}</View>
    </Panel>
  );
}

/* ───────────── assignment ───────────── */

export type Assignment = {
  assigned_user_id: number | null; assigned_by: number | null; assigned_by_name?: string | null; assigned_to?: string | null;
  reason?: string | null; acknowledged_at?: string | null; reminded_at?: string | null; created_at: string;
};

/** Latest manual assignment: remark + acknowledgement state (mirrors web AssignmentBanner). */
export function AssignmentBanner({ lead, assignment: a, userId, onAck, acking }: { lead: LeadDetail; assignment?: Assignment; userId?: number; onAck: () => void; acking?: boolean }) {
  if (!a || !a.assigned_user_id || a.assigned_user_id !== lead.assigned_user_id || !a.assigned_by || a.assigned_by === a.assigned_user_id) return null;
  const remark = a.reason && a.reason !== "bulk" ? a.reason : null;
  const mine = a.assigned_user_id === userId;
  const done = Boolean(a.acknowledged_at);
  const fg = done ? colors.success : colors.warning;
  return (
    <View style={[ps.banner, { backgroundColor: done ? colors.successSoft : colors.warningSoft, borderColor: `${fg}40` }]}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={[ps.bannerIcon, { backgroundColor: `${fg}1F` }]}><Ionicons name={done ? "checkmark-circle" : mine ? "notifications" : "time"} size={18} color={fg} /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: 13.5, color: colors.text, lineHeight: 19 }}>
            {done
              ? `${mine ? "You" : a.assigned_to || "Owner"} acknowledged this lead ${timeAgo(a.acknowledged_at)}.`
              : mine
                ? `${a.assigned_by_name || "Someone"} assigned this lead to you ${timeAgo(a.created_at)}. Please acknowledge it.`
                : `Waiting for ${a.assigned_to || "the owner"} to acknowledge (assigned ${timeAgo(a.created_at)} by ${a.assigned_by_name || "someone"}).${a.reminded_at ? " Reminder sent." : ""}`}
          </Text>
          {remark ? <Text style={{ fontSize: 13, color: colors.text }}><Text style={{ fontWeight: "700", color: colors.textMuted }}>Remark: </Text>{remark}</Text> : null}
        </View>
      </View>
      {mine && !done ? <Button title="Acknowledge" icon="checkmark-circle" size="sm" loading={acking} onPress={onAck} /> : null}
    </View>
  );
}

export function AssignmentCard({ lead, canAssign, onAssign, department }: { lead: LeadDetail; canAssign: boolean; onAssign: () => void; department?: string | null }) {
  return (
    <Panel title="Assignment">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={lead.assigned_user_name || "?"} size={40} tone={lead.assigned_user_name ? undefined : colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: colors.text }} numberOfLines={1}>{lead.assigned_user_name || "Nobody yet"}</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>{lead.assigned_user_name ? "Lead owner" : "Assign this lead so it gets followed up"}</Text>
        </View>
        {canAssign ? <Button title={lead.assigned_user_id ? "Change" : "Assign"} size="sm" variant="outline" onPress={onAssign} /> : null}
      </View>
      <View>
        <KvRow label="Team" value={lead.team_name} />
        <KvRow label="Department" value={department} last />
      </View>
    </Panel>
  );
}

/* ───────────── follow-up form ───────────── */

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_TONE: Record<string, string> = { LOW: colors.textMuted, MEDIUM: colors.primary, HIGH: colors.warning, URGENT: colors.danger };

const QUICK: [string, () => Date][] = [
  ["In 1 hour", () => new Date(Date.now() + 3600e3)],
  ["Tomorrow 10am", () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; }],
  ["In 3 days", () => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(10, 0, 0, 0); return d; }],
  ["Next week", () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d; }],
];

function PickField({ label, icon, text, mode, value, onChange }: { label: string; icon: IconName; text: string; mode: "date" | "time"; value: Date; onChange: (d: Date) => void }) {
  const [ios, setIos] = useState(false);
  const open = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({ value, mode, minimumDate: mode === "date" ? new Date() : undefined, onChange: (e, d) => { if (e.type === "set" && d) onChange(d); } });
    } else setIos((o) => !o);
  };
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <KvLabel>{label}</KvLabel>
      <Pressable onPress={open} style={ps.pick}>
        <Ionicons name={icon} size={17} color={colors.textMuted} />
        <Text style={{ flex: 1, fontSize: 14.5, color: colors.text }}>{text}</Text>
      </Pressable>
      {ios && Platform.OS === "ios" ? <DateTimePicker value={value} mode={mode} display="spinner" minimumDate={mode === "date" ? new Date() : undefined} onChange={(_, d) => d && onChange(d)} /> : null}
    </View>
  );
}

export function FollowupForm({ onSubmit, pending }: { onSubmit: (b: { dueAt: string; priority: Priority; notes: string | null }) => void; pending?: boolean }) {
  const [due, setDue] = useState<Date | null>(null);
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const base = due ?? QUICK[1]![1]();
  const setDate = (d: Date) => { const o = new Date(base); o.setFullYear(d.getFullYear(), d.getMonth(), d.getDate()); setDue(o); setErr(null); };
  const setTime = (t: Date) => { const o = new Date(base); o.setHours(t.getHours(), t.getMinutes(), 0, 0); setDue(o); setErr(null); };
  const submit = () => {
    if (!due) return setErr("Pick a date and time.");
    if (due.getTime() < Date.now() - 60_000) return setErr("That time is in the past.");
    onSubmit({ dueAt: due.toISOString(), priority, notes: notes.trim() || null });
    setDue(null); setNotes(""); setPriority("MEDIUM");
  };
  return (
    <View style={ps.fuForm}>
      <KvLabel>Quick pick</KvLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {QUICK.map(([l, fn]) => <Chip key={l} label={l} onPress={() => { setDue(fn()); setErr(null); }} />)}
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <PickField label="Date" icon="calendar-outline" mode="date" value={base} onChange={setDate} text={due ? due.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Select"} />
        <PickField label="Time" icon="time-outline" mode="time" value={base} onChange={setTime} text={due ? due.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "Select"} />
      </View>
      <KvLabel>Priority</KvLabel>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {PRIORITIES.map((p) => <Chip key={p} label={titleCase(p)} active={priority === p} onPress={() => setPriority(p)} />)}
      </View>
      <Input value={notes} onChangeText={setNotes} multiline placeholder="What should happen on this follow-up?" />
      {err ? <Text style={ps.err}>{err}</Text> : null}
      <Button title={due ? `Schedule · ${formatDateTime(due.toISOString())}` : "Schedule"} icon="calendar" onPress={submit} loading={pending} />
    </View>
  );
}

/* ───────────── timeline ───────────── */

export function Timeline({ items }: { items: LeadDetail["activities"] }) {
  return (
    <View>
      {items.map((a, i) => {
        const meta = activityMeta(a.type);
        const d = describeActivity(a.type, a.meta);
        const last = i === items.length - 1;
        return (
          <View key={a.id} style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ alignItems: "center" }}>
              <View style={[ps.tlIcon, { backgroundColor: `${meta.tone}14`, borderColor: `${meta.tone}33` }]}><Ionicons name={meta.icon} size={14} color={meta.tone} /></View>
              {!last ? <View style={ps.tlLine} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: last ? 0 : 16, paddingTop: 5 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontWeight: "600", fontSize: 13.5, color: colors.text, flex: 1 }}>{meta.label}</Text>
                <Text style={{ fontSize: 11, color: colors.textFaint }}>{timeAgo(a.created_at)}</Text>
              </View>
              {d ? <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 }}>{d}</Text> : null}
              <Text style={{ fontSize: 11, color: colors.textFaint, marginTop: 2 }}>by {a.actor || "System"} · {formatDateTime(a.created_at)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function PriorityBadge({ p }: { p: string }) {
  const fg = PRIORITY_TONE[p] ?? colors.textMuted;
  return <Badge label={titleCase(p)} bg={`${fg}12`} fg={fg} />;
}

export const ps = StyleSheet.create({
  iconBtn: { width: 28, height: 28, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  kvLabel: { fontSize: 11, fontWeight: "600", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6 },
  panel: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, ...shadow.card },
  panelHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  panelTitle: { flex: 1, fontSize: 14.5, fontWeight: "700", color: colors.text, letterSpacing: -0.2 },
  kvRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7, minHeight: 36 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  kvKey: { width: 104, fontSize: 12.5, color: colors.textMuted },
  kvVal: { fontSize: 13, color: colors.text },
  mono: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 12 },
  step: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  stepActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepPast: { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}40` },
  stepDot: { width: 6, height: 6, borderRadius: 3 },
  stepText: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  stepLine: { width: 12, height: 1, backgroundColor: colors.border },
  tile: { flexBasis: "47%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card },
  tileIcon: { width: 34, height: 34, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  tileVal: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: 1 },
  channel: { flexDirection: "row", gap: 10, padding: 10, borderRadius: radius.lg, borderWidth: 1 },
  channelDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  banner: { borderRadius: radius.card, borderWidth: 1, padding: 12, gap: 10 },
  bannerIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  pick: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.input, borderRadius: radius.lg, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 11 },
  fuForm: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: colors.input, backgroundColor: colors.page },
  err: { fontSize: 12.5, color: colors.danger },
  tlIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  tlLine: { flex: 1, width: 1, backgroundColor: colors.border, marginVertical: 3 },
});

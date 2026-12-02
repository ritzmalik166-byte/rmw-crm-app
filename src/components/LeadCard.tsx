import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { memo } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Avatar, type IconName } from "@/components/ui";
import { formatDateTime, timeAgo, whatsappUrl } from "@/lib/format";
import { pipelineFor } from "@/lib/pipelines";
import { colors, radius, shadow, statusTone } from "@/lib/theme";
import type { LeadRow } from "@/lib/types";
import { LEAD_SOURCE_TYPES } from "@/lib/meta";
import { MetaLogo } from "@/components/Meta";

const JUNK_LABELS: Record<string, string> = {
  test: "Test", repeat: "Repeat", spam: "Spam", internal: "Internal", bad_phone: "Fake phone", bad_name: "Bad name", empty: "Empty", job_seeker: "Job seeker",
};

type Lead = Pick<LeadRow, "id" | "name" | "interest" | "website_code" | "status_name" | "status_color" | "created_at"> &
  Partial<LeadRow> & { is_duplicate_suspect?: number | boolean | null };

type Props = {
  lead: Lead;
  /** Multi-select mode: taps toggle instead of opening the lead. */
  selecting?: boolean;
  selected?: boolean;
  onToggle?: (id: number) => void;
  onLongPress?: (id: number) => void;
  /** Inline status change; the badge becomes a button when set. */
  onStatusPress?: (lead: Lead) => void;
};

function Pill({ label, bg, fg, icon }: { label: string; bg: string; fg: string; icon?: IconName }) {
  return (
    <View style={[st.pill, { backgroundColor: bg, borderColor: `${fg}33` }]}>
      {icon ? <Ionicons name={icon} size={11} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 11, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Action({ icon, color, bg, label, onPress }: { icon: IconName; color: string; bg: string; label: string; onPress: () => void }) {
  return (
    <Pressable hitSlop={4} onPress={onPress} style={({ pressed }) => [st.act, { backgroundColor: bg }, pressed && { opacity: 0.7 }]} accessibilityLabel={label}>
      <Ionicons name={icon} size={16} color={color} />
    </Pressable>
  );
}

export const LeadCard = memo(function LeadCard({ lead, selecting, selected, onToggle, onLongPress, onStatusPress }: Props) {
  const pipe = pipelineFor(lead.website_code);
  const wa = whatsappUrl(lead.phone);
  const isMeta = lead.source_type === LEAD_SOURCE_TYPES.META;
  const source = isMeta
    ? [`Meta · ${lead.source === "instagram" ? "Instagram" : "Facebook"}`, lead.campaign].filter(Boolean).join(" · ")
    : [pipe ? pipe.short : lead.website_code, lead.form_type].filter(Boolean).join(" · ");
  const tone = statusTone[lead.status_color || "slate"] ?? statusTone.slate!;
  const fu = lead.next_followup_at;
  const overdue = !!fu && new Date(fu).getTime() < Date.now();
  const junk = lead.junk_reason && lead.junk_reason !== "career" ? JUNK_LABELS[lead.junk_reason] ?? lead.junk_reason : null;
  const dup = !!Number(lead.is_duplicate_suspect ?? 0);

  const press = () => {
    if (selecting) { void Haptics.selectionAsync(); onToggle?.(lead.id); }
    else router.push(`/lead/${lead.id}`);
  };
  const long = onLongPress ? () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onLongPress(lead.id); } : undefined;

  return (
    <Pressable onPress={press} onLongPress={long} delayLongPress={320}
      style={({ pressed }) => [st.card, selected && st.cardOn, pressed && { opacity: 0.92 }]}
      accessibilityState={selecting ? { selected: !!selected } : undefined}>
      {selecting ? (
        <View style={[st.check, selected && st.checkOn]}>{selected ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}</View>
      ) : (
        <Avatar name={lead.name} size={40} />
      )}
      <View style={{ flex: 1, gap: 5, minWidth: 0 }}>
        <View style={st.rowC}>
          <Text style={st.name} numberOfLines={1}>{lead.name || "Unnamed lead"}</Text>
          {isMeta ? <MetaLogo size={18} badge={false} /> : null}
          <Text style={st.time}>{timeAgo(lead.external_created_at || lead.created_at)}</Text>
        </View>
        <Text style={st.phone} numberOfLines={1}>{lead.phone || lead.email || "No contact details"}</Text>
        {source || lead.interest ? <Text style={st.meta} numberOfLines={1}>{[source, lead.interest].filter(Boolean).join(" · ")}</Text> : null}

        <View style={[st.rowC, { flexWrap: "wrap", gap: 6 }]}>
          <Pressable disabled={!onStatusPress || selecting} hitSlop={6} onPress={() => { void Haptics.selectionAsync(); onStatusPress?.(lead); }}
            style={[st.pill, { backgroundColor: tone.bg, borderColor: `${tone.fg}33` }]} accessibilityLabel={`Status ${lead.status_name}${onStatusPress ? ", tap to change" : ""}`}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.fg }} />
            <Text style={{ color: tone.fg, fontSize: 11, fontWeight: "600" }}>{lead.status_name}</Text>
            {onStatusPress && !selecting ? <Ionicons name="chevron-down" size={11} color={tone.fg} /> : null}
          </Pressable>
          {junk ? <Pill label={junk} bg={colors.dangerSoft} fg={colors.danger} icon="alert-circle-outline" /> : null}
          {dup ? <Pill label="Duplicate?" bg={colors.warningSoft} fg={colors.warning} icon="copy-outline" /> : null}
          {fu ? <Pill label={overdue ? `Overdue · ${formatDateTime(fu)}` : formatDateTime(fu)} bg={overdue ? colors.dangerSoft : colors.primarySoft} fg={overdue ? colors.danger : colors.primaryText} icon="alarm-outline" /> : null}
        </View>

        <View style={[st.rowC, { marginTop: 2 }]}>
          <View style={[st.rowC, { flex: 1, gap: 5 }]}>
            <Ionicons name={lead.assigned_user_id ? "person-circle-outline" : "person-add-outline"} size={14} color={lead.assigned_user_id ? colors.textMuted : colors.warning} />
            <Text style={[st.meta, !lead.assigned_user_id && { color: colors.warning, fontWeight: "600" }]} numberOfLines={1}>
              {lead.assigned_user_id ? lead.assigned_user_name || "Assigned" : "Unassigned"}
            </Text>
          </View>
          {!selecting ? (
            <View style={[st.rowC, { gap: 6 }]}>
              {lead.phone ? <Action icon="call" color={colors.primary} bg={colors.primarySoft} label="Call lead" onPress={() => void Linking.openURL(`tel:${lead.phone}`)} /> : null}
              {wa ? <Action icon="logo-whatsapp" color={colors.whatsapp} bg={colors.successSoft} label="WhatsApp lead" onPress={() => void Linking.openURL(wa)} /> : null}
              {lead.email ? <Action icon="mail" color={colors.textMuted} bg={colors.page} label="Email lead" onPress={() => void Linking.openURL(`mailto:${lead.email}`)} /> : null}
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const st = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, borderWidth: 1, borderColor: colors.border, ...shadow.card },
  cardOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  rowC: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  time: { marginLeft: "auto", fontSize: 11.5, color: colors.textFaint },
  phone: { fontSize: 13.5, color: colors.text, fontWeight: "500" },
  meta: { fontSize: 12.5, color: colors.textMuted, flexShrink: 1 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2.5, maxWidth: "100%" },
  act: { width: 34, height: 34, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  check: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: colors.input, alignItems: "center", justifyContent: "center", marginTop: 8, marginHorizontal: 8 },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});

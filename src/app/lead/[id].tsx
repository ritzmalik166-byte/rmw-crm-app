import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/Typography";
import { AiCallsPanel } from "@/components/AiCalls";
import { AssignSheet, EditLeadSheet, FollowupSheet } from "@/components/LeadSheets";
import { MetaSourceCard } from "@/components/Meta";
import { Avatar, Badge, Button, EmptyState, ErrorView, Input, Loading, StatusBadge, WebsiteBadge, type IconName } from "@/components/ui";
import {
  AssignmentBanner, AssignmentCard, CopyButton, copyText, FollowupForm, KvLabel, Panel, PriorityBadge, SourceCard, StatTile, StatusStepper, Timeline, tap,
  type Assignment, type Priority,
} from "@/components/lead/parts";
import { parseJson } from "@/components/lead/attribution";
import { api, apiMessage } from "@/lib/api";
import { formatDateTime, timeAgo, titleCase, whatsappUrl } from "@/lib/format";
import { confirm, useLookups } from "@/lib/hooks";
import { LEAD_SOURCE_TYPES } from "@/lib/meta";
import { colors, radius, shadow } from "@/lib/theme";
import type { Followup, LeadDetail } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

/** Fields the API sends that the shared LeadDetail type doesn't declare yet. */
type Lead = LeadDetail & { assignments?: Assignment[]; department_name?: string | null; merged_into_lead_id?: number | null };
type DupRow = NonNullable<LeadDetail["duplicates"]>[number] & { match_reasons?: unknown };
type Tab = "overview" | "activity" | "notes" | "followups" | "ai";

function ageOf(v: string) {
  const d = Math.floor((Date.now() - new Date(v).getTime()) / 86400e3);
  return d <= 0 ? "Today" : d === 1 ? "1 day" : `${d} days`;
}

function ContactRow({ icon, value, onPress, copyLabel, extra }: { icon: IconName; value: string; onPress?: () => void; copyLabel?: string; extra?: ReactNode }) {
  return (
    <View style={st.contact}>
      <Pressable onPress={onPress} disabled={!onPress} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={st.contactIcon}><Ionicons name={icon} size={16} color={colors.textMuted} /></View>
        <Text style={{ flex: 1, fontSize: 14, color: onPress ? colors.primary : colors.text }} selectable>{value}</Text>
      </Pressable>
      {extra}
      {copyLabel ? <CopyButton value={value} label={copyLabel} /> : null}
    </View>
  );
}

function BarBtn({ icon, label, onPress, primary, tone, disabled }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; tone?: string; disabled?: boolean }) {
  const fg = disabled ? colors.textFaint : primary ? "#fff" : tone ?? colors.text;
  return (
    <Pressable accessibilityLabel={label} disabled={disabled} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [st.barBtn, primary && !disabled && { backgroundColor: colors.primary }, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={20} color={fg} />
      <Text style={{ fontSize: 11, fontWeight: "600", color: fg }}>{label}</Text>
    </Pressable>
  );
}

export default function LeadScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const { can, me } = useAuth();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tabsY = useRef(0);
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [sheet, setSheet] = useState<null | "edit" | "assign" | "followup">(null);
  const [editingFu, setEditingFu] = useState<Followup | null>(null);

  const q = useQuery({ queryKey: ["lead", id], queryFn: () => api<Lead>(`/crm/leads/${id}`) });
  const lk = useLookups();
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["lead", id] }); void qc.invalidateQueries({ queryKey: ["leads"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const onError = (e: unknown) => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); Alert.alert("Something went wrong", apiMessage(e)); };
  const ok = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

  const status = useMutation({ mutationFn: (statusId: number) => api(`/crm/leads/${id}`, { method: "PATCH", body: { statusId } }), onSuccess: () => { ok(); refresh(); }, onError });
  const addNote = useMutation({ mutationFn: () => api(`/crm/leads/${id}/notes`, { method: "POST", body: { body: note.trim() } }), onSuccess: () => { ok(); setNote(""); refresh(); }, onError });
  const addFollowup = useMutation({
    mutationFn: (b: { dueAt: string; priority: Priority; notes: string | null }) => api(`/crm/leads/${id}/followups`, { method: "POST", body: b }),
    onSuccess: () => { ok(); refresh(); void qc.invalidateQueries({ queryKey: ["followups"] }); },
    onError,
  });
  const fuAction = useMutation({
    mutationFn: ({ fid, status: s }: { fid: number; status: "COMPLETED" | "CANCELLED" }) => api(`/crm/followups/${fid}`, { method: "PATCH", body: { status: s } }),
    onSuccess: () => { ok(); refresh(); void qc.invalidateQueries({ queryKey: ["followups"] }); },
    onError,
  });
  const remove = useMutation({
    mutationFn: () => api(`/crm/leads/${id}`, { method: "DELETE" }),
    onSuccess: () => { ok(); void qc.invalidateQueries({ queryKey: ["leads"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); router.back(); },
    onError,
  });
  const resolveDup = useMutation({
    mutationFn: (b: { dupId: number; action: "MERGE" | "KEEP_SEPARATE"; primaryLeadId?: number }) => api(`/crm/duplicates/${b.dupId}/resolve`, { method: "POST", body: { action: b.action, primaryLeadId: b.primaryLeadId } }),
    onSuccess: () => { ok(); refresh(); },
    onError,
  });
  const ack = useMutation({
    mutationFn: () => api(`/crm/leads/${id}/acknowledge`, { method: "POST" }),
    onSuccess: () => { ok(); refresh(); void qc.invalidateQueries({ queryKey: ["assignments", "pending"] }); },
    onError,
  });

  if (q.isLoading) return <View style={{ flex: 1, backgroundColor: colors.page }}><Loading /></View>;
  if (q.isError || !q.data) return <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + 60 }}><ErrorView message={apiMessage(q.error)} onRetry={() => void q.refetch()} /></View>;

  const lead = q.data;
  const wa = whatsappUrl(lead.phone);
  const statuses = (lk.data?.statuses ?? []).filter((x) => x.is_active || x.id === lead.status_id);
  const openFu = lead.followups.filter((f) => f.status === "UPCOMING" || f.status === "OVERDUE");
  const canAssign = lead.assigned_user_id ? can("lead.reassign") : can("lead.assign");
  const openDups = ((lead.duplicates ?? []) as DupRow[]).filter((d) => d.status === "OPEN");
  const receivedAt = lead.external_created_at || lead.created_at;
  const overdue = !!lead.next_followup_at && new Date(lead.next_followup_at) < new Date();
  const isMeta = lead.source_type === LEAD_SOURCE_TYPES.META;
  const sourceText = isMeta ? `Meta Ads${lead.campaign_name ? ` · ${lead.campaign_name}` : ""}` : [lead.source, lead.medium !== "none" ? lead.medium : null].filter(Boolean).join(" / ");
  const calls = lead.activities.filter((a) => a.type === "AI_CALL_STARTED" || a.type === "AI_CALL_COMPLETED").length;

  const openTab = (t: Tab) => { setTab(t); requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, tabsY.current - 8), animated: true })); };
  const newFollowup = () => openTab("followups");
  const menu = () => Alert.alert(lead.name || "Lead", undefined, [
    ...(can("lead.edit") ? [{ text: "Edit details", onPress: () => setSheet("edit") }] : []),
    ...(canAssign ? [{ text: lead.assigned_user_id ? "Transfer lead" : "Assign lead", onPress: () => setSheet("assign") }] : []),
    { text: "Copy lead ID", onPress: () => copyText(lead.external_lead_id) },
    ...(can("lead.delete") ? [{ text: "Delete lead", style: "destructive" as const, onPress: () => confirm("Delete this lead?", "This can't be undone.", "Delete", () => remove.mutate()) }] : []),
    { text: "Cancel", style: "cancel" as const },
  ]);
  const fuMenu = (f: Followup) => Alert.alert(formatDateTime(f.due_at), f.notes || undefined, [
    { text: "Mark as done", onPress: () => fuAction.mutate({ fid: f.id, status: "COMPLETED" }) },
    { text: "Reschedule / edit", onPress: () => { setEditingFu(f); setSheet("followup"); } },
    { text: "Cancel follow-up", style: "destructive", onPress: () => fuAction.mutate({ fid: f.id, status: "CANCELLED" }) },
    { text: "Close", style: "cancel" },
  ]);

  const tabs: { key: Tab; label: string; n?: number; alert?: boolean }[] = [
    { key: "overview", label: "Overview" },
    { key: "activity", label: "Activity", n: lead.activities.length },
    { key: "notes", label: "Notes", n: lead.notes.length },
    { key: "followups", label: "Follow-ups", n: openFu.length, alert: overdue },
    ...(can("aicall.view") ? [{ key: "ai" as Tab, label: "AI calls" }] : []),
  ];

  const noteComposer = (
    <View style={{ gap: 8 }}>
      <Input value={note} onChangeText={setNote} placeholder="Log a call, add a note…" multiline maxLength={5000} />
      <Button title="Add note" icon="send" size="sm" onPress={() => addNote.mutate()} loading={addNote.isPending} disabled={!note.trim()} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {/* Header */}
      <View style={[st.top, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={st.round} accessibilityLabel="Back"><Ionicons name="chevron-back" size={21} color={colors.text} /></Pressable>
        <Pressable onPress={() => copyText(lead.external_lead_id)} style={st.idPill} accessibilityLabel="Copy lead ID">
          <Text style={st.idText} numberOfLines={1}>{lead.external_lead_id}</Text>
          <Ionicons name="copy-outline" size={13} color={colors.textMuted} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {can("lead.edit") ? <Pressable onPress={() => setSheet("edit")} hitSlop={10} style={st.round} accessibilityLabel="Edit lead"><Ionicons name="create-outline" size={19} color={colors.text} /></Pressable> : null}
        <Pressable onPress={menu} hitSlop={10} style={st.round} accessibilityLabel="Lead actions"><Ionicons name="ellipsis-horizontal" size={19} color={colors.text} /></Pressable>
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 100, gap: 14 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {/* Identity + stage */}
        <View style={st.hero}>
          <View style={{ flexDirection: "row", gap: 12, padding: 14 }}>
            <Avatar name={lead.name} size={54} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={st.name}>{lead.name || "Unnamed lead"}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <WebsiteBadge code={lead.website_code} />
                <StatusBadge name={lead.status_name} color={lead.status_color} />
                {openDups.length ? <Badge label={`${openDups.length} possible duplicate${openDups.length > 1 ? "s" : ""}`} bg={colors.warningSoft} fg={colors.warning} /> : null}
              </View>
              <Text style={{ fontSize: 12.5, color: colors.textMuted, lineHeight: 18 }}>
                {lead.interest ? <>Interested in <Text style={{ fontWeight: "600", color: colors.text }}>{lead.interest}</Text> · </> : null}
                Received {timeAgo(receivedAt)}{lead.form_type ? <> via <Text style={{ fontWeight: "600", color: colors.text }}>{lead.form_type}</Text></> : null}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textFaint }}>Updated {timeAgo(lead.updated_at)}</Text>
            </View>
          </View>
          {lead.merged_into_lead_id ? (
            <Pressable onPress={() => router.push(`/lead/${lead.merged_into_lead_id}`)} style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
              <Text style={{ fontSize: 13, color: colors.warning }}>This lead was merged into lead #{lead.merged_into_lead_id}. Tap to open.</Text>
            </Pressable>
          ) : null}
          {statuses.length ? (
            <View style={st.stage}>
              <KvLabel style={{ paddingHorizontal: 14, marginBottom: 8 }}>Stage{status.isPending ? " · updating…" : ""}</KvLabel>
              {can("lead.edit")
                ? <StatusStepper statuses={statuses} current={lead.status_id} disabled={status.isPending} onPick={(sid) => status.mutate(sid)} />
                : <View style={{ paddingHorizontal: 14 }}><StatusBadge name={lead.status_name} color={lead.status_color} /></View>}
            </View>
          ) : null}
        </View>

        <AssignmentBanner lead={lead} assignment={lead.assignments?.[0]} userId={me?.user.id} onAck={() => ack.mutate()} acking={ack.isPending} />

        {/* Key facts */}
        <View style={st.tiles}>
          <StatTile icon="hourglass-outline" label="Age" value={ageOf(receivedAt)} sub={formatDateTime(receivedAt)} tone={colors.primary} />
          <StatTile icon="calendar-outline" label="Next follow-up" tone={overdue ? colors.danger : colors.primary}
            value={lead.next_followup_at ? <Text style={[st.tileVal, overdue && { color: colors.danger }]}>{overdue ? "Overdue · " : ""}{formatDateTime(lead.next_followup_at)}</Text> : <Text style={[st.tileVal, { color: colors.textFaint }]}>Not scheduled</Text>} />
          <StatTile icon="person-outline" label="Owner" tone={lead.assigned_user_name ? colors.primary : colors.warning}
            value={<Text style={[st.tileVal, !lead.assigned_user_name && { color: colors.warning }]} numberOfLines={1}>{lead.assigned_user_name || "Unassigned"}</Text>} />
          <StatTile icon="globe-outline" label="Source" value={sourceText || "—"} tone={colors.success} />
          <StatTile icon="alarm-outline" label="Follow-ups" value={`${openFu.length} open · ${lead.followups.length} total`} tone={colors.warning} />
          <StatTile icon="chatbubble-ellipses-outline" label="Notes · calls" value={`${lead.notes.length} notes · ${calls} calls`} tone={colors.textMuted} />
        </View>

        {/* Tabs */}
        <View onLayout={(e) => { tabsY.current = e.nativeEvent.layout.y; }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
            {tabs.map((t) => {
              const on = tab === t.key;
              return (
                <Pressable key={t.key} onPress={() => { tap(); setTab(t.key); }} style={[st.tabBtn, on && st.tabOn]}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: on ? colors.primary : colors.textMuted }}>{t.label}</Text>
                  {t.n ? <View style={[st.count, t.alert ? { backgroundColor: colors.dangerSoft } : on && { backgroundColor: colors.primarySoft }]}><Text style={{ fontSize: 10.5, fontWeight: "700", color: t.alert ? colors.danger : on ? colors.primary : colors.textMuted }}>{t.n}</Text></View> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {tab === "overview" ? (
          <>
            {openDups.length ? (
              <Panel title="Possible duplicates" tone={{ bg: colors.warningSoft, border: `${colors.warning}40` }}>
                {openDups.map((d) => {
                  const reasons = parseJson<string[]>(d.match_reasons, []).join(", ").replace("cross_website", "different website");
                  return (
                    <View key={d.id} style={st.dup}>
                      <Pressable onPress={() => router.push(`/lead/${d.candidate_id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={{ fontWeight: "600", color: colors.text }}>{d.name || "Unnamed"}</Text>
                          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><WebsiteBadge code={d.website_code} /><Text style={{ fontSize: 12, color: colors.textMuted }}>{d.external_lead_id}</Text></View>
                          {reasons ? <Text style={{ fontSize: 12, color: colors.textMuted }}>Matched on {reasons}</Text> : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                      </Pressable>
                      {can("lead.merge") ? (
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Button title="Keep separate" size="sm" variant="outline" style={{ flex: 1 }} onPress={() => resolveDup.mutate({ dupId: d.id, action: "KEEP_SEPARATE" })} />
                          <Button title="Merge here" size="sm" icon="git-merge" style={{ flex: 1 }} onPress={() => confirm("Merge into this lead?", "Both records and their external IDs are kept; the other lead is marked as merged into this one.", "Merge", () => resolveDup.mutate({ dupId: d.id, action: "MERGE", primaryLeadId: lead.id }), false)} />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </Panel>
            ) : null}

            <Panel title="Contact">
              {lead.phone ? (
                <ContactRow icon="call-outline" value={lead.phone} copyLabel="Phone" onPress={() => void Linking.openURL(`tel:${lead.phone}`)}
                  extra={wa ? <Pressable hitSlop={8} accessibilityLabel="WhatsApp" onPress={() => void Linking.openURL(wa)} style={st.waBtn}><Ionicons name="logo-whatsapp" size={17} color={colors.whatsapp} /></Pressable> : null} />
              ) : null}
              {lead.email ? <ContactRow icon="mail-outline" value={lead.email} copyLabel="Email" onPress={() => void Linking.openURL(`mailto:${lead.email}`)} /> : null}
              {lead.location ? <ContactRow icon="location-outline" value={lead.location} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lead.location!)}`)} /> : null}
              {lead.interest ? <ContactRow icon="locate-outline" value={lead.interest} /> : null}
              {!lead.phone && !lead.email && !lead.location ? <Text style={{ color: colors.textFaint, fontSize: 13 }}>No contact details captured.</Text> : null}
              {lead.message ? (
                <View style={st.message}>
                  <KvLabel>Message</KvLabel>
                  <Text selectable style={{ fontSize: 13.5, color: colors.text, lineHeight: 20 }}>{lead.message}</Text>
                </View>
              ) : null}
            </Panel>

            {isMeta ? <MetaSourceCard lead={lead} /> : <SourceCard lead={lead} />}

            <AssignmentCard lead={lead} canAssign={canAssign} onAssign={() => setSheet("assign")} department={lead.department_name} />
          </>
        ) : tab === "activity" ? (
          <Panel>
            {noteComposer}
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 4 }} />
            {lead.activities.length ? <Timeline items={lead.activities} /> : <EmptyState icon="pulse-outline" title="No activity yet" />}
          </Panel>
        ) : tab === "notes" ? (
          <Panel>
            {noteComposer}
            {lead.notes.length === 0 ? <EmptyState icon="chatbubbles-outline" title="No notes yet" text="Log call outcomes, requirements and budget here so the whole team stays in sync." /> : lead.notes.map((n) => (
              <View key={n.id} style={{ flexDirection: "row", gap: 10 }}>
                <Avatar name={n.author} size={30} />
                <View style={st.noteBubble}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text style={{ fontWeight: "600", fontSize: 13, color: colors.text }}>{n.author || "Unknown"}</Text>
                    <Text style={{ fontSize: 11, color: colors.textFaint }}>{timeAgo(n.created_at)}</Text>
                  </View>
                  <Text selectable style={{ fontSize: 13.5, color: colors.text, lineHeight: 20, marginTop: 3 }}>{n.body}</Text>
                </View>
              </View>
            ))}
          </Panel>
        ) : tab === "followups" ? (
          <Panel title="Follow-ups" right={<Text onPress={() => { setEditingFu(null); setSheet("followup"); }} style={{ color: colors.primary, fontWeight: "600", fontSize: 13 }}>Assign to someone</Text>}>
            <FollowupForm onSubmit={(b) => addFollowup.mutate(b)} pending={addFollowup.isPending} />
            {lead.followups.length === 0 ? <EmptyState icon="calendar-outline" title="No follow-ups scheduled" text="Use a quick pick above to book the next call." /> : lead.followups.map((f) => {
              const done = f.status === "COMPLETED";
              const over = f.status === "OVERDUE";
              const open = f.status === "UPCOMING" || over;
              const tone = done ? colors.success : over ? colors.danger : colors.primary;
              return (
                <Pressable key={f.id} disabled={!open} onPress={() => fuMenu(f)} style={[st.fu, over && { borderColor: `${colors.danger}40`, backgroundColor: colors.dangerSoft }]}>
                  <View style={[st.fuIcon, { backgroundColor: `${tone}14` }]}><Ionicons name={done ? "checkmark-circle-outline" : "calendar-outline"} size={16} color={tone} /></View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[{ fontSize: 13.5, fontWeight: "600", color: colors.text }, done && { textDecorationLine: "line-through", color: colors.textMuted }]}>{formatDateTime(f.due_at)}</Text>
                    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                      <Badge label={titleCase(f.status)} bg={`${tone}12`} fg={tone} />
                      <PriorityBadge p={f.priority} />
                    </View>
                    {f.notes ? <Text style={{ fontSize: 13, color: colors.textMuted }}>{f.notes}</Text> : null}
                    {f.owner ? <Text style={{ fontSize: 11, color: colors.textFaint }}>Owner: {f.owner}</Text> : null}
                  </View>
                  {open ? <Button title="Done" size="sm" variant="outline" icon="checkmark" onPress={() => fuAction.mutate({ fid: f.id, status: "COMPLETED" })} /> : null}
                </Pressable>
              );
            })}
          </Panel>
        ) : (
          <AiCallsPanel leadId={lead.id} hasPhone={Boolean(lead.phone)} />
        )}
      </ScrollView>

      {/* Sticky action bar */}
      <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <BarBtn icon="call" label="Call" primary disabled={!lead.phone} onPress={() => void Linking.openURL(`tel:${lead.phone}`)} />
        <BarBtn icon="logo-whatsapp" label="WhatsApp" tone={colors.whatsapp} disabled={!wa} onPress={() => wa && void Linking.openURL(wa)} />
        <BarBtn icon="mail-outline" label="Email" disabled={!lead.email} onPress={() => void Linking.openURL(`mailto:${lead.email}`)} />
        <BarBtn icon="calendar-outline" label="Follow-up" tone={overdue ? colors.danger : undefined} onPress={newFollowup} />
      </View>

      {sheet === "edit" ? <EditLeadSheet lead={lead} open onClose={() => setSheet(null)} /> : null}
      {sheet === "assign" ? <AssignSheet lead={lead} open onClose={() => setSheet(null)} /> : null}
      {sheet === "followup" ? <FollowupSheet leadId={lead.id} followup={editingFu} open onClose={() => { setSheet(null); setEditingFu(null); }} /> : null}
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: colors.page },
  round: { width: 38, height: 38, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  idPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 30, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, maxWidth: 200 },
  idText: { fontSize: 12, fontWeight: "600", color: colors.textMuted, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  hero: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: "hidden", ...shadow.card },
  name: { fontSize: 19, fontWeight: "700", color: colors.text, letterSpacing: -0.3 },
  stage: { paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.page },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tileVal: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: 1 },
  tabs: { gap: 4, padding: 4, backgroundColor: colors.card, borderRadius: radius.lg + 2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tabBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md },
  tabOn: { backgroundColor: colors.primarySoft },
  count: { minWidth: 18, paddingHorizontal: 5, height: 18, borderRadius: 9, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" },
  contact: { flexDirection: "row", alignItems: "center", gap: 6 },
  contactIcon: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" },
  waBtn: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  message: { gap: 4, marginTop: 4, padding: 12, borderRadius: radius.lg, backgroundColor: colors.goldSoft, borderLeftWidth: 3, borderLeftColor: colors.saffron },
  dup: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  noteBubble: { flex: 1, padding: 10, borderRadius: 12, borderTopLeftRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card },
  fu: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card },
  fuIcon: { width: 32, height: 32, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 6, paddingHorizontal: 10, paddingTop: 8, backgroundColor: colors.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, ...shadow.float },
  barBtn: { flex: 1, minHeight: 50, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", gap: 2 },
});

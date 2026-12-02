import { Ionicons } from "@expo/vector-icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/Typography";
import { RangeBar, rangeLabel, todayRange, ymd, type Range } from "@/components/RangeBar";
import { Avatar, EmptyState, ErrorView, StatusBadge, type IconName } from "@/components/ui";
import { MetaFormRow } from "@/components/Meta";
import { AnimatedNumber, Collapsible, Delta, KpiGrid, Panel, SectionHead, SkeletonRows, TONES, st as w, type Kpi, type Tone } from "@/components/dashboard/widgets";
import { api, apiMessage } from "@/lib/api";
import { timeAgo, titleCase } from "@/lib/format";
import { useMetaForms } from "@/lib/meta";
import { usePipelines, type PipelineCounts, type PipelineKey } from "@/lib/pipelines";
import { colors, radius, websiteTone } from "@/lib/theme";
import type { Followup, LeadRow, Paged } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

type Dashboard = {
  mine: {
    leads: { total: number; new_leads: number; converted: number; converted_30d: number };
    followups: { today: number; overdue: number; upcoming: number };
    recent: LeadRow[];
  };
  team: null | {
    leads: { total: number; unassigned: number; new_leads: number; converted_30d: number };
    followups: { due_today: number; overdue: number };
    teamPerformance: { id: number; full_name: string; assigned: number; converted: number; open_leads: number }[];
  };
  activity?: { id: number; type: string; actor: string | null; lead_id: number; lead_name: string | null; external_lead_id?: string; created_at: string }[];
};
type Counts = { counts: Partial<Record<PipelineKey, PipelineCounts>> };
type Trend = { days: (PipelineCounts & { date?: string })[] };
type MetaStatus = { state: string; connection?: { pages?: { name: string }[] } };

const FIELDS: (keyof PipelineCounts)[] = ["total", "new_leads", "today", "unassigned", "overdue", "converted"];
const REGISTER: { f: keyof PipelineCounts; h: string; tone?: string }[] = [
  { f: "total", h: "Leads" }, { f: "new_leads", h: "New", tone: colors.primary }, { f: "today", h: "Today" },
  { f: "unassigned", h: "Unassigned", tone: colors.warning }, { f: "overdue", h: "Overdue", tone: colors.danger }, { f: "converted", h: "Converted", tone: colors.success },
];
const sumCounts = (c?: Partial<Record<string, PipelineCounts>>) => {
  const out = Object.fromEntries(FIELDS.map((f) => [f, 0])) as PipelineCounts;
  Object.values(c ?? {}).forEach((v) => FIELDS.forEach((f) => { out[f] += v?.[f] ?? 0; }));
  return out;
};
const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "—");

/** Same-length window immediately before `r`, for period deltas. */
function previousRange(r: Range) {
  const day = (s: string) => new Date(`${s}T00:00:00`);
  const len = Math.round((day(r.to).getTime() - day(r.from).getTime()) / 864e5) + 1;
  const to = day(r.from); to.setDate(to.getDate() - 1);
  const from = new Date(to); from.setDate(from.getDate() - (len - 1));
  const label = r.preset === "today" ? "yesterday" : r.preset === "yesterday" ? "day before" : len === 1 ? "previous day" : `previous ${len} days`;
  return { from: ymd(from), to: ymd(to), label };
}
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

const leadsHref = (r: Range, extra: Record<string, string> = {}) => ({ pathname: "/leads" as const, params: { from: r.from, to: r.to, preset: r.preset, ...extra } });

export default function Home() {
  const insets = useSafeAreaInsets();
  const { me, can } = useAuth();
  const pipelines = usePipelines();
  const canMeta = can("lead.channel.meta");
  const viewAll = can("lead.view_all");
  const [range, setRange] = useState<Range>(todayRange);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [recvCh, setRecvCh] = useState<"all" | "website" | "meta">("all");
  const rq = `from=${range.from}&to=${range.to}`;
  const prev = previousRange(range);
  const label = rangeLabel(range);
  const live = { placeholderData: keepPreviousData, refetchInterval: 60_000 } as const;

  const dash = useQuery({ queryKey: ["dashboard", range.from, range.to], queryFn: () => api<Dashboard>(`/crm/dashboard?${rq}`), ...live });
  const pipes = useQuery({ queryKey: ["pipelines", "website", range.from, range.to], queryFn: () => api<Counts>(`/crm/pipelines?channel=website&${rq}`), ...live });
  const meta = useQuery({ queryKey: ["pipelines", "meta", range.from, range.to], queryFn: () => api<Counts>(`/crm/pipelines?channel=meta&${rq}`), enabled: canMeta, ...live });
  const metaPrev = useQuery({ queryKey: ["pipelines", "meta", prev.from, prev.to], queryFn: () => api<Counts>(`/crm/pipelines?channel=meta&from=${prev.from}&to=${prev.to}`), enabled: canMeta, staleTime: 5 * 60_000 });
  const trend = useQuery({ queryKey: ["trend", "meta", 7], queryFn: () => api<Trend>("/crm/trend?channel=meta&days=7"), enabled: canMeta, refetchInterval: 5 * 60_000 });
  const received = useQuery({
    queryKey: ["leads", "home", recvCh, range.from, range.to],
    queryFn: () => api<Paged<LeadRow>>(`/crm/leads?${rq}${recvCh !== "all" ? `&channel=${recvCh}` : ""}&limit=10&sort=received_at&dir=desc`),
    ...live,
  });
  const dueToday = useQuery({ queryKey: ["followups", "today", "mine", "home"], queryFn: () => api<Paged<Followup>>("/crm/followups?status=today&scope=mine&limit=5"), refetchInterval: 60_000 });
  const metaForms = useMetaForms(range, canMeta);
  const integ = useQuery({ queryKey: ["meta", "status"], queryFn: () => api<MetaStatus>("/manage/integrations/meta/status"), enabled: can("integration.manage"), staleTime: 60_000 });
  const unread = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => api<{ count?: number; unread?: number } | number>("/crm/notifications/unread-count"),
    refetchInterval: 60_000,
  });
  const badge = typeof unread.data === "number" ? unread.data : unread.data?.count ?? unread.data?.unread ?? 0;

  const d = dash.data;
  const team = viewAll ? d?.team ?? null : null;
  const counts = pipes.data?.counts ?? {};
  const totals = sumCounts(counts);
  const m = sumCounts(meta.data?.counts);
  const mp = metaPrev.data ? sumCounts(metaPrev.data.counts) : undefined;
  const days = trend.data?.days ?? [];
  const series = (f: keyof PipelineCounts) => (days.length ? days.map((x) => x[f] ?? 0) : undefined);
  const yesterdayTotal = days.length > 1 ? days[days.length - 2]!.total : undefined;
  const dashLoading = !d || (dash.isFetching && dash.isPlaceholderData);
  const pipeLoading = !pipes.data || (pipes.isFetching && pipes.isPlaceholderData);
  const first = me?.user.full_name?.split(" ")[0] ?? "there";
  const refreshing = dash.isRefetching && !dash.isPlaceholderData;
  const refetchAll = () => { void dash.refetch(); void pipes.refetch(); void received.refetch(); void dueToday.refetch(); if (canMeta) { void meta.refetch(); void trend.refetch(); } };

  const focus: { key: string; icon: IconName; tone: Tone; value: number; label: string; go: () => void; show?: boolean }[] = [
    { key: "overdue", icon: "alarm-outline", tone: "red", value: d?.mine.followups.overdue ?? 0, label: "Overdue follow-ups", go: () => router.push({ pathname: "/followups", params: { status: "OVERDUE" } }) },
    { key: "today", icon: "calendar-outline", tone: "indigo", value: d?.mine.followups.today ?? 0, label: "Follow-ups due today", go: () => router.push({ pathname: "/followups", params: { status: "today" } }) },
    { key: "unassigned", icon: "person-remove-outline", tone: "amber", value: team?.leads.unassigned ?? 0, label: "Leads waiting for an owner", go: () => router.push(leadsHref(range, { view: "unassigned" })), show: !!team },
    { key: "new", icon: "sparkles-outline", tone: "blue", value: d?.mine.leads.new_leads ?? 0, label: `New leads assigned to you · ${label}`, go: () => router.push(leadsHref(range, { view: "me" })) },
  ];
  const liveFocus = focus.filter((f) => f.show !== false);
  const pending = liveFocus.filter((f) => f.value > 0);

  const myKpis: Kpi[] = d ? [
    { label: `My leads · ${label}`, value: d.mine.leads.total, icon: "people-outline", tone: "blue", onPress: () => router.push(leadsHref(range, { view: "me" })) },
    { label: "New", value: d.mine.leads.new_leads, icon: "sparkles-outline", tone: "sky" },
    { label: "Today's follow-ups", value: d.mine.followups.today, icon: "calendar-outline", tone: "indigo", onPress: () => router.push({ pathname: "/followups", params: { status: "today" } }) },
    { label: "Overdue", value: d.mine.followups.overdue, icon: "alert-circle-outline", tone: "red", onPress: () => router.push({ pathname: "/followups", params: { status: "OVERDUE" } }) },
    { label: "Upcoming", value: d.mine.followups.upcoming, icon: "time-outline", tone: "slate", onPress: () => router.push({ pathname: "/followups", params: { status: "UPCOMING" } }) },
    { label: "Converted (30 days)", value: d.mine.leads.converted_30d, icon: "trending-up-outline", tone: "green" },
  ] : [];
  const teamKpis: Kpi[] = team ? [
    { label: `Team leads · ${label}`, value: team.leads.total, icon: "people-outline", tone: "blue", onPress: () => router.push(leadsHref(range)) },
    { label: "Unassigned", value: team.leads.unassigned, icon: "person-remove-outline", tone: "amber", onPress: () => router.push(leadsHref(range, { view: "unassigned" })) },
    { label: "New", value: team.leads.new_leads, icon: "sparkles-outline", tone: "sky" },
    { label: "Follow-ups due today", value: team.followups.due_today, icon: "calendar-outline", tone: "indigo", onPress: () => router.push({ pathname: "/followups", params: { status: "today", scope: "all" } }) },
    { label: "Overdue follow-ups", value: team.followups.overdue, icon: "alarm-outline", tone: "red", onPress: () => router.push({ pathname: "/followups", params: { status: "OVERDUE", scope: "all" } }) },
    { label: "Converted (30 days)", value: team.leads.converted_30d, icon: "trending-up-outline", tone: "green" },
  ] : [];
  const metaHref = (extra: Record<string, string> = {}) => router.push(leadsHref(range, { view: "mpf", channel: "meta", ...extra }));
  const metaKpis: Kpi[] = [
    { label: "Meta leads", value: m.total, icon: "logo-facebook", tone: "blue", onPress: () => metaHref(), trend: series("total"), delta: <Delta current={m.total} previous={mp?.total} label={prev.label} /> },
    { label: "New", value: m.new_leads, icon: "sparkles-outline", tone: "sky", trend: series("new_leads"), delta: <Delta current={m.new_leads} previous={mp?.new_leads} label={prev.label} /> },
    { label: "Received today", value: m.today, icon: "calendar-outline", tone: "indigo", trend: series("total"), delta: <Delta current={m.today} previous={yesterdayTotal} label="yesterday" /> },
    { label: "Unassigned", value: m.unassigned, icon: "person-outline", tone: "amber", trend: series("unassigned"), delta: <Delta current={m.unassigned} previous={mp?.unassigned} label={prev.label} goodWhenUp={false} /> },
    { label: "Overdue follow-ups", value: m.overdue, icon: "alarm-outline", tone: "red", delta: <Delta current={m.overdue} previous={mp?.overdue} label={prev.label} goodWhenUp={false} /> },
    { label: "Converted", value: m.converted, icon: "trending-up-outline", tone: "green", trend: series("converted"), delta: <Delta current={m.converted} previous={mp?.converted} label={prev.label} /> },
  ];

  const register = (
    <View>
      <SectionHead title={`Pipeline Register · ${label}`} icon="git-branch-outline" action="Open all" onAction={() => router.push(leadsHref(range))} />
      <Panel>
        {pipes.isError ? <ErrorView message={apiMessage(pipes.error)} onRetry={() => void pipes.refetch()} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={pipeLoading && pipes.data ? { opacity: 0.5 } : undefined}>
            <View>
              <View style={[st.tr, st.thead]}>
                <Text style={[st.th, st.tdName]}>Pipeline</Text>
                {REGISTER.map((c) => <Text key={c.f} style={st.th}>{c.h}</Text>)}
                <Text style={st.th}>Conv.</Text>
              </View>
              {!pipes.data ? <SkeletonRows n={pipelines.length || 3} h={28} /> : pipelines.map((p) => {
                const c = counts[p.key];
                return (
                  <Pressable key={p.key} onPress={() => router.push(leadsHref(range, { view: p.key, channel: "website" }))} style={({ pressed }) => [st.tr, pressed && { backgroundColor: colors.page }]}>
                    <View style={[st.tdName, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
                      <View style={st.logo}>{p.logo ? <Image source={p.logo} style={{ width: 18, height: 18 }} resizeMode="contain" /> : <Text style={{ fontSize: 9, fontWeight: "700", color: websiteTone[p.short]?.fg ?? colors.text }}>{p.short}</Text>}</View>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: colors.primary }}>{p.short}</Text>
                    </View>
                    {REGISTER.map((col) => {
                      const v = c?.[col.f] ?? 0;
                      return <View key={col.f} style={st.td}>{v && col.tone ? <View style={[st.pill, { backgroundColor: `${col.tone}14` }]}><AnimatedNumber value={v} style={[st.cell, { color: col.tone }]} /></View> : <AnimatedNumber value={v} style={[st.cell, !v && { color: colors.textFaint }]} />}</View>;
                    })}
                    <Text style={[st.td, st.cell, { color: colors.textMuted, textAlign: "center" }]}>{pct(c?.converted ?? 0, c?.total ?? 0)}</Text>
                  </Pressable>
                );
              })}
              {pipes.data ? (
                <View style={[st.tr, { backgroundColor: colors.page }]}>
                  <Text style={[st.tdName, st.cell, { fontWeight: "700" }]}>Total</Text>
                  {REGISTER.map((col) => <View key={col.f} style={st.td}><AnimatedNumber value={totals[col.f]} style={[st.cell, { fontWeight: "700" }, col.f === "converted" && { color: colors.success }]} /></View>)}
                  <Text style={[st.td, st.cell, { color: colors.textMuted, textAlign: "center" }]}>{pct(totals.converted, totals.total)}</Text>
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}
      </Panel>
    </View>
  );

  const metaSection = canMeta ? (
    <Collapsible title={`Meta leads · ${label}`} icon="logo-facebook" action="Open" onAction={() => metaHref()}>
      <KpiGrid items={metaKpis} loading={!meta.data} />
    </Collapsible>
  ) : null;
  const mySection = (
    <Collapsible title="My work" icon="briefcase-outline">
      {dash.isError ? <Panel><ErrorView message={apiMessage(dash.error)} onRetry={() => void dash.refetch()} /></Panel> : <KpiGrid items={myKpis.length ? myKpis : SKEL} loading={dashLoading} />}
    </Collapsible>
  );
  const teamSection = team ? (
    <Collapsible title="Team" icon="people-circle-outline"><KpiGrid items={teamKpis} loading={dashLoading} /></Collapsible>
  ) : null;

  const metaConnected = !!integ.data && !["NOT_CONNECTED", "NOT_CONFIGURED"].includes(integ.data.state);
  const metaPages = integ.data?.connection?.pages ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.page }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 130, gap: 22 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refetchAll} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      {/* Greeting */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={st.hello} numberOfLines={1}>{greeting()}, {first}</Text>
          <Text style={st.helloSub}>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</Text>
        </View>
        <Pressable onPress={() => router.push("/notifications")} hitSlop={8} style={st.iconBtn} accessibilityLabel="Notifications">
          <Ionicons name="notifications-outline" size={20} color={colors.text} />
          {badge > 0 ? <View style={st.badge}><Text style={st.badgeText}>{badge > 9 ? "9+" : badge}</Text></View> : null}
        </Pressable>
        <Pressable onPress={() => router.push("/profile")}><Avatar name={me?.user.full_name} src={me?.user.avatar} size={38} /></Pressable>
      </View>

      {/* Today's focus */}
      <Panel>
        <View style={{ padding: 14, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="flag-outline" size={16} color={colors.primary} />
          <Text style={[w.headTitle, { flex: 1 }]}>Today&apos;s focus</Text>
          {dash.isFetching ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
        </View>
        {!d ? <SkeletonRows n={2} h={48} /> : pending.length === 0 ? (
          <View style={st.caughtUp}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={{ flex: 1, fontSize: 13, color: colors.success }}><Text style={{ fontWeight: "600", color: colors.success }}>You&apos;re all caught up.</Text> Nothing overdue or waiting on you.</Text>
          </View>
        ) : (
          <View style={{ padding: 10, paddingTop: 4, gap: 8 }}>
            {liveFocus.map((f) => {
              const t = TONES[f.tone];
              const idle = !f.value;
              return (
                <Pressable key={f.key} onPress={f.go} style={({ pressed }) => [st.focus, { borderColor: idle ? colors.border : `${t.fg}40` }, pressed && { backgroundColor: colors.page }]}>
                  <View style={[st.focusIcon, { backgroundColor: idle ? colors.page : t.bg }]}><Ionicons name={f.icon} size={17} color={idle ? colors.textFaint : t.fg} /></View>
                  <AnimatedNumber value={f.value} style={[st.focusNum, idle && { color: colors.textFaint }]} />
                  <Text style={st.focusLabel} numberOfLines={2}>{f.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={idle ? colors.border : t.fg} />
                </Pressable>
              );
            })}
          </View>
        )}
      </Panel>

      {/* Range */}
      <View>
        <Pressable onPress={() => setRangeOpen((o) => !o)} style={st.rangePill}>
          <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
          <Text style={{ color: colors.text, fontWeight: "600", fontSize: 13 }}>{label}</Text>
          <Ionicons name={rangeOpen ? "chevron-up" : "chevron-down"} size={14} color={colors.textMuted} />
          <View style={{ flex: 1 }} />
          {dashLoading || pipeLoading ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={{ fontSize: 11.5, color: colors.textFaint }}>Follow-ups are always live</Text>}
        </Pressable>
        {rangeOpen ? <View style={{ marginTop: 10, marginRight: -16 }}><RangeBar value={range} onChange={(r) => { if (r) setRange(r); setRangeOpen(false); }} /></View> : null}
      </View>

      {team ? <>{register}{metaSection}{teamSection}{mySection}</> : <>{mySection}{register}{metaSection}</>}

      {/* Leads received */}
      <View>
        <SectionHead title={`Leads received · ${label}`} icon="people-outline" action={received.data?.meta.total ? `View all ${received.data.meta.total}` : "View all"}
          onAction={() => router.push(leadsHref(range, recvCh !== "all" ? { channel: recvCh, ...(recvCh === "meta" ? { view: "mpf" } : {}) } : {}))} />
        <Panel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
            {([["all", "All"], ["website", "Website / App"], ...(canMeta ? [["meta", "Meta"]] : [])] as [typeof recvCh, string][]).map(([k, t]) => (
              <Pressable key={k} onPress={() => setRecvCh(k)} style={[st.tab, recvCh === k && st.tabOn]}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: recvCh === k ? colors.primaryText : colors.textMuted }}>{t}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {!received.data || (received.isFetching && received.isPlaceholderData) ? <SkeletonRows n={4} h={44} /> : received.data.rows.length ? (
            received.data.rows.map((l, i) => <LeadRowItem key={l.id} l={l} first={i === 0} />)
          ) : (
            <EmptyState icon="sunny-outline" title={range.preset === "today" ? "No leads yet today" : "No leads in this period"} text="Pick another source or date range." />
          )}
        </Panel>
      </View>

      {/* Follow-ups */}
      <Collapsible title="Follow-ups due today" icon="checkbox-outline" action="Open" onAction={() => router.push("/followups")}>
        <Panel>
          {!dueToday.data ? <SkeletonRows n={2} h={40} /> : dueToday.data.rows.length ? dueToday.data.rows.map((f, i) => (
            <Pressable key={f.id} onPress={() => router.push(`/lead/${f.lead_id}`)} style={({ pressed }) => [st.row, i > 0 && st.rowSep, pressed && { backgroundColor: colors.page }]}>
              <Text style={[st.time, f.status === "OVERDUE" && { color: colors.danger }]}>{new Date(f.due_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</Text>
              <Text style={st.rowTitle} numberOfLines={1}>{f.lead_name || "Unnamed lead"}</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
            </Pressable>
          )) : (
            <Text style={{ padding: 14, fontSize: 13, color: colors.textMuted }}>Nothing due today. {d ? `${d.mine.followups.upcoming} upcoming.` : ""}</Text>
          )}
        </Panel>
      </Collapsible>

      {canMeta && metaForms.data?.length ? (
        <Collapsible title={`Meta lead forms · ${label}`} icon="document-text-outline" defaultOpen={false} action="All Meta leads" onAction={() => metaHref()}>
          <Panel style={{ paddingVertical: 4 }}>
            {metaForms.data.slice(0, 6).map((f) => <MetaFormRow key={f.formId} form={f} onPress={() => metaHref({ formId: f.formId })} />)}
          </Panel>
        </Collapsible>
      ) : null}

      {team?.teamPerformance.length ? (
        <Collapsible title="Team performance" icon="podium-outline" defaultOpen={false}>
          <Panel>
            {team.teamPerformance.slice(0, 10).map((u, i) => (
              <View key={u.id} style={[st.row, i > 0 && st.rowSep]}>
                <Avatar name={u.full_name} size={30} />
                <Text style={st.rowTitle} numberOfLines={1}>{u.full_name}</Text>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontWeight: "700", color: colors.text }}>{u.assigned}</Text>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>{u.open_leads} open · {u.converted} won</Text>
                </View>
              </View>
            ))}
          </Panel>
        </Collapsible>
      ) : null}

      {d?.activity?.length ? (
        <Collapsible title="Recent activity" icon="pulse-outline" defaultOpen={false}>
          <Panel>
            {d.activity.slice(0, 12).map((a, i) => (
              <Pressable key={a.id} onPress={() => router.push(`/lead/${a.lead_id}`)} style={({ pressed }) => [st.row, i > 0 && st.rowSep, pressed && { backgroundColor: colors.page }]}>
                <Text style={{ flex: 1, fontSize: 13, color: colors.textMuted }} numberOfLines={2}>
                  <Text style={{ fontWeight: "600", color: colors.text }}>{a.actor || "System"}</Text> · {titleCase(a.type)} · <Text style={{ color: colors.primary }}>{a.lead_name || a.external_lead_id}</Text>
                </Text>
                <Text style={{ fontSize: 11, color: colors.textFaint }}>{timeAgo(a.created_at)}</Text>
              </Pressable>
            ))}
          </Panel>
        </Collapsible>
      ) : null}

      {integ.data ? (
        <Collapsible title="Integrations" icon="link-outline" defaultOpen={false} action="Manage" onAction={() => router.push("/admin/integrations")}>
          <View style={w.grid}>
            <IntegrationTile icon="logo-facebook" name="Meta" connected={metaConnected} detail={metaPages.length ? metaPages.map((p) => p.name).join(", ") : metaConnected ? "No Page switched on yet" : "Not connected"} />
            <IntegrationTile icon="globe-outline" name="Website" connected detail="Receiving leads" />
          </View>
        </Collapsible>
      ) : null}
    </ScrollView>
  );
}

const SKEL: Kpi[] = Array.from({ length: 6 }, (_, i) => ({ label: `​${" ".repeat(i)}`, icon: "ellipse-outline" as IconName, tone: "slate" as Tone }));

function LeadRowItem({ l, first }: { l: LeadRow; first: boolean }) {
  const meta = l.source_type === "META";
  return (
    <Pressable onPress={() => router.push(`/lead/${l.id}`)} style={({ pressed }) => [st.row, !first && st.rowSep, pressed && { backgroundColor: colors.page }]}>
      <Avatar name={l.name} size={34} tone={meta ? colors.primary : websiteTone[l.website_code ?? ""]?.solid} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={st.rowTitle} numberOfLines={1}>{l.name || "Unnamed lead"}</Text>
          <Text style={{ fontSize: 11, color: colors.textFaint }}>{timeAgo(l.external_created_at || l.created_at)}</Text>
        </View>
        <Text style={{ fontSize: 12, color: l.assigned_user_name ? colors.textMuted : colors.warning }} numberOfLines={1}>
          {[l.website_code, meta ? "Meta" : null, l.interest].filter(Boolean).join(" · ")}{l.assigned_user_name ? "" : " · Unassigned"}
        </Text>
      </View>
      <StatusBadge name={l.status_name} color={l.status_color} />
    </Pressable>
  );
}

function IntegrationTile({ icon, name, connected, detail }: { icon: IconName; name: string; connected: boolean; detail: string }) {
  return (
    <View style={[w.kpi, { flexDirection: "row", alignItems: "center", gap: 10 }]}>
      <View style={[w.kpiIcon, { backgroundColor: colors.primarySoft, width: 34, height: 34 }]}><Ionicons name={icon} size={17} color={colors.primary} /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: colors.text }}>{name}</Text>
        <Text style={{ fontSize: 11, color: connected ? colors.success : colors.textFaint, fontWeight: "500" }}>{connected ? "● Connected" : "○ Not connected"}</Text>
        <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={1}>{detail}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  hello: { fontSize: 22, fontWeight: "700", color: colors.text, letterSpacing: -0.4 },
  helloSub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  iconBtn: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: colors.card },
  badgeText: { color: colors.card, fontSize: 9, fontWeight: "700" },
  caughtUp: { margin: 12, marginTop: 6, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: 12 },
  focus: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 10 },
  focusIcon: { width: 34, height: 34, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  focusNum: { fontSize: 20, fontWeight: "700", color: colors.text, minWidth: 28 },
  focusLabel: { flex: 1, fontSize: 12.5, color: colors.textMuted },
  rangePill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tr: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  thead: { backgroundColor: colors.page, borderTopWidth: 0, minHeight: 34 },
  th: { width: 74, textAlign: "center", fontSize: 10.5, fontWeight: "600", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.4 },
  tdName: { width: 92, textAlign: "left" },
  td: { width: 74, alignItems: "center" },
  cell: { fontSize: 13, color: colors.text, fontWeight: "500" },
  pill: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 2 },
  logo: { width: 26, height: 26, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  tabs: { flexDirection: "row", gap: 6, padding: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tab: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.primarySoft },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowTitle: { flexShrink: 1, flex: 1, fontSize: 13.5, fontWeight: "600", color: colors.text },
  time: { width: 66, fontSize: 13, fontWeight: "600", color: colors.text },
});

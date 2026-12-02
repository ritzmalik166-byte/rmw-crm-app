import { Ionicons } from "@expo/vector-icons";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/Typography";
import { RangeBar, monthRange, todayRange, type Range } from "@/components/RangeBar";
import { MetaFormRow, MetaLogo } from "@/components/Meta";
import { Sheet } from "@/components/kit";
import { LeadFilterSheet, SortSheet } from "@/components/leads/LeadFilterSheet";
import { LeadList } from "@/components/leads/LeadList";
import { Chip, EmptyState, Loading, SearchBar, type IconName } from "@/components/ui";
import { api, apiMessage } from "@/lib/api";
import { useLookups } from "@/lib/hooks";
import { EMPTY_FILTERS, SORTS, activeFilterCount, cleanParams, exportLeadsCsv, usePipelinesData, type LeadFilters, type SortKey } from "@/lib/leadQueries";
import { useMetaForms, type Channel } from "@/lib/meta";
import { PIPELINES, usePipelines, type PipelineCounts, type PipelineKey } from "@/lib/pipelines";
import { colors, radius, shadow } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";

type PipeKey = "all" | PipelineKey | "career";
type ViewKey = "all" | "mine" | "unassigned" | "new" | "duplicates";
type Counts = { counts: Partial<Record<PipelineKey | "career", PipelineCounts>> };

const PIPE_CHIPS: { key: PipeKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "mpf", label: "MPF" },
  { key: "rmw", label: "RMW" },
  { key: "ct", label: "CT" },
  { key: "ctmpl", label: "CTMPL" },
  { key: "career", label: "Careers" },
];
const VIEWS: { key: ViewKey; label: string; icon: IconName; perm?: string }[] = [
  { key: "all", label: "All", icon: "albums-outline" },
  { key: "mine", label: "My leads", icon: "person-outline" },
  { key: "unassigned", label: "Unassigned", icon: "person-add-outline", perm: "lead.view_all" },
  { key: "new", label: "New", icon: "sparkles-outline" },
  { key: "duplicates", label: "Possible duplicates", icon: "copy-outline" },
];

/** Remount when opened from a Home link with a new range/view, so the screen starts from those values. */
export default function Leads() {
  const p = useLocalSearchParams<{ from?: string; to?: string; preset?: Range["preset"]; view?: string; channel?: string; formId?: string; statusId?: string }>();
  const channel = p.channel === "meta" || p.channel === "website" ? p.channel : null;
  const pipe = PIPE_CHIPS.some((c) => c.key === p.view) ? (p.view as PipeKey) : null;
  const view: ViewKey = p.view === "me" ? "mine" : VIEWS.some((v) => v.key === p.view) ? (p.view as ViewKey) : "all";
  return (
    <LeadsScreen
      key={`${p.from}|${p.to}|${p.view}|${p.channel}|${p.formId}|${p.statusId}`}
      initialStatusId={p.statusId || ""}
      initialRange={p.from && p.to ? { preset: p.preset ?? "custom", from: p.from, to: p.to } : monthRange()}
      initialPipe={channel || p.formId ? "mpf" : pipe ?? "all"}
      initialView={view}
      initialChannel={p.formId ? "meta" : channel}
      initialFormId={p.formId || null}
    />
  );
}

/** MPF only: Website / App vs Meta boxes, side by side. */
function ChannelBoxes({ channel, onChange, range }: { channel: Channel | null; onChange: (c: Channel | null) => void; range: Range | null }) {
  const rq = range ? `&from=${range.from}&to=${range.to}` : "";
  const web = useQuery({ queryKey: ["pipelines", "website", range?.from, range?.to], queryFn: () => api<Counts>(`/crm/pipelines?channel=website${rq}`), placeholderData: keepPreviousData });
  const meta = useQuery({ queryKey: ["pipelines", "meta", range?.from, range?.to], queryFn: () => api<Counts>(`/crm/pipelines?channel=meta${rq}`), placeholderData: keepPreviousData });
  const box = (key: Channel, title: string, icon: ReactNode, c?: PipelineCounts) => {
    const active = channel === key;
    return (
      <Pressable key={key} onPress={() => { void Haptics.selectionAsync(); onChange(active ? null : key); }} style={({ pressed }) => [st.box, active && st.boxActive, pressed && { opacity: 0.85 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {icon}
          <Text style={[st.boxTitle, active && { color: colors.primary }]} numberOfLines={2}>{title}</Text>
          {active ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} style={{ marginLeft: "auto" }} /> : null}
        </View>
        <View style={{ flexDirection: "row", gap: 14 }}>
          <View><Text style={st.boxNum}>{c?.total ?? "—"}</Text><Text style={st.boxLbl}>Total</Text></View>
          <View><Text style={[st.boxNum, { color: colors.primary }]}>{c?.new_leads ?? "—"}</Text><Text style={st.boxLbl}>New</Text></View>
          <View><Text style={[st.boxNum, !!c?.unassigned && { color: colors.warning }]}>{c?.unassigned ?? "—"}</Text><Text style={st.boxLbl}>Unassigned</Text></View>
        </View>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {box("website", "Website / App", <View style={st.webIcon}><Ionicons name="globe-outline" size={18} color="#0F766E" /></View>, web.data?.counts.mpf)}
      {box("meta", "Meta Leads", <MetaLogo size={34} />, meta.data?.counts.mpf)}
    </View>
  );
}

function Stat({ label, value, tone, onPress, active }: { label: string; value?: number; tone?: string; onPress?: () => void; active?: boolean }) {
  return (
    <Pressable disabled={!onPress} onPress={() => { void Haptics.selectionAsync(); onPress?.(); }} style={({ pressed }) => [st.stat, active && st.statOn, pressed && { opacity: 0.8 }]}>
      <Text style={[st.statNum, tone ? { color: tone } : null]}>{value === undefined ? "—" : value.toLocaleString("en-IN")}</Text>
      <Text style={st.statLbl}>{label}</Text>
    </Pressable>
  );
}

function ToolBtn({ icon, label, onPress, badge }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable onPress={() => { void Haptics.selectionAsync(); onPress(); }} style={({ pressed }) => [st.tool, !!badge && st.toolOn, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={16} color={badge ? colors.primary : colors.text} />
      <Text style={{ fontSize: 13.5, fontWeight: "600", color: badge ? colors.primary : colors.text }} numberOfLines={1}>{label}</Text>
      {badge ? <View style={st.badge}><Text style={{ color: "#fff", fontSize: 10.5, fontWeight: "700" }}>{badge}</Text></View> : null}
    </Pressable>
  );
}

function HeadBtn({ icon, label, onPress, busy }: { icon: IconName; label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy} hitSlop={6} accessibilityLabel={label} style={({ pressed }) => [st.headBtn, pressed && { opacity: 0.8 }]}>
      {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={icon} size={19} color={colors.text} />}
    </Pressable>
  );
}

function LeadsScreen({ initialStatusId, initialRange, initialPipe, initialView, initialChannel, initialFormId }: {
  initialStatusId: string; initialRange: Range | null; initialPipe: PipeKey; initialView: ViewKey; initialChannel: Channel | null; initialFormId: string | null;
}) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { can } = useAuth();
  const { data: lk } = useLookups();
  const canMeta = can("lead.channel.meta");
  const allowed = usePipelines();

  const [pipe, setPipe] = useState<PipeKey>(initialPipe);
  const [view, setView] = useState<ViewKey>(initialView);
  const [channel, setChannel] = useState<Channel | null>(initialChannel);
  const [formId, setFormId] = useState<string | null>(initialFormId);
  const [filters, setFilters] = useState<LeadFilters>({ ...EMPTY_FILTERS, statusId: initialStatusId });
  const [sort, setSort] = useState<SortKey>("created_at:desc");
  const [range, setRange] = useState<Range | null>(initialRange);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState<number | undefined>();
  const [formsOpen, setFormsOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text]);

  const chips = PIPE_CHIPS.filter((c) => !PIPELINES.some((p) => p.key === c.key) || allowed.some((p) => p.key === c.key));
  const views = VIEWS.filter((v) => !v.perm || can(v.perm));
  const isMpf = pipe === "mpf";
  const forms = useMetaForms(null, canMeta && isMpf);
  const form = formId ? forms.data?.find((f) => f.formId === formId) : null;
  const statuses = lk?.statuses as ({ id: number; name: string; code?: string } & Record<string, unknown>)[] | undefined;
  const newStatusId = statuses?.find((s) => s.code === "NEW" || s.name.toLowerCase() === "new")?.id;
  const convertedStatusId = statuses?.find((s) => s.code === "CONVERTED" || /convert|won/i.test(s.name))?.id;

  const pipes = usePipelinesData(range);
  const formTypes = useMemo(() => {
    const code = PIPELINES.find((p) => p.key === pipe)?.short;
    return (pipes.data?.formTypes ?? []).filter((f) => !code || !f.website || f.website === code);
  }, [pipes.data, pipe]);
  const summary: Partial<PipelineCounts> | undefined = useMemo(() => {
    const c = pipes.data?.counts;
    if (!c) return undefined;
    if (pipe !== "all") return c[pipe];
    if (c.all) return c.all;
    const keys: (keyof PipelineCounts)[] = ["total", "new_leads", "today", "unassigned", "overdue", "converted"];
    const sum: Partial<PipelineCounts> = {};
    for (const p of allowed) for (const k of keys) sum[k] = (sum[k] ?? 0) + (c[p.key]?.[k] ?? 0);
    return sum;
  }, [pipes.data, pipe, allowed]);

  const [sortBy, dir] = sort.split(":") as [string, string];
  const viewParams: Record<string, string | undefined> =
    view === "mine" ? { assignedUserId: "me" } : view === "unassigned" ? { assignedUserId: "unassigned" } : view === "duplicates" ? { duplicates: "true" } : view === "new" ? { statusId: newStatusId ? String(newStatusId) : undefined } : {};
  const params = useMemo(() => cleanParams({
    ...filters,
    websiteId: pipe === "all" ? filters.websiteId : "",
    ...viewParams,
    pipeline: pipe === "all" ? "" : pipe,
    channel: isMpf && channel && (channel !== "meta" || canMeta) ? channel : "",
    formId: isMpf && channel === "meta" ? formId : "",
    search,
    from: range?.from, to: range?.to,
    sort: sortBy, dir,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [filters, pipe, view, newStatusId, isMpf, channel, canMeta, formId, search, range, sortBy, dir]);

  const nFilters = activeFilterCount({ ...filters, websiteId: pipe === "all" ? filters.websiteId : "" });
  const pickPipe = (k: PipeKey) => { setPipe(k); if (k !== "mpf") { setChannel(null); setFormId(null); } };
  const pickChannel = (c: Channel | null) => { setChannel(c); if (c !== "meta") setFormId(null); };
  const clearAll = () => { setFilters(EMPTY_FILTERS); setView("all"); setText(""); setSearch(""); };
  const onTotal = useCallback((n: number | undefined) => setTotal(n), []);

  const doExport = async () => {
    setExporting(true);
    try { await exportLeadsCsv(params, pipe); }
    catch (e) { Alert.alert("Export failed", apiMessage(e)); }
    finally { setExporting(false); }
  };

  const countFor = (k: PipeKey) => (k === "all" ? undefined : pipes.data?.counts[k]?.total);

  const header = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginRight: -16 }}>
        {chips.map((c) => <Chip key={c.key} label={c.label} count={countFor(c.key)} active={pipe === c.key} onPress={() => pickPipe(c.key)} />)}
      </ScrollView>
      {isMpf && canMeta ? <ChannelBoxes channel={channel} onChange={pickChannel} range={range} /> : null}
      {isMpf && canMeta && channel === "meta" ? (
        <Pressable onPress={() => setFormsOpen(true)} style={st.formBtn}>
          <Ionicons name="document-text-outline" size={17} color="#0082FB" />
          <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", color: colors.text }} numberOfLines={1}>{form ? form.name : `All lead forms${forms.data?.length ? ` (${forms.data.length})` : ""}`}</Text>
          {formId ? <Ionicons name="close-circle" size={18} color={colors.textFaint} onPress={() => setFormId(null)} /> : <Ionicons name="chevron-down" size={17} color={colors.textMuted} />}
        </Pressable>
      ) : null}
      <View style={{ marginRight: -16 }}><RangeBar value={range} onChange={setRange} allowAll /></View>

      {summary ? (
        <View style={st.summary}>
          <Stat label="Total" value={summary.total} active={view === "all" && !filters.statusId} onPress={() => { setView("all"); setFilters((f) => ({ ...f, statusId: "" })); }} />
          <Stat label="New" value={summary.new_leads} tone={colors.primary} active={view === "new"} onPress={newStatusId ? () => setView("new") : undefined} />
          <Stat label="Today" value={summary.today} active={range?.preset === "today"} onPress={() => setRange(todayRange())} />
          <Stat label="Unassigned" value={summary.unassigned} tone={summary.unassigned ? colors.warning : undefined} active={view === "unassigned"} onPress={can("lead.view_all") ? () => setView("unassigned") : undefined} />
          <Stat label="Overdue" value={summary.overdue} tone={summary.overdue ? colors.danger : undefined} />
          <Stat label="Converted" value={summary.converted} tone={colors.success} active={!!convertedStatusId && filters.statusId === String(convertedStatusId)}
            onPress={convertedStatusId ? () => { setView("all"); setFilters((f) => ({ ...f, statusId: String(convertedStatusId) })); } : undefined} />
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginRight: -16 }}>
        {views.map((v) => <Chip key={v.key} label={v.label} icon={v.icon} active={view === v.key} onPress={() => setView(v.key)} />)}
      </ScrollView>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ToolBtn icon="options-outline" label="Filters" badge={nFilters} onPress={() => setFilterOpen(true)} />
        <ToolBtn icon="swap-vertical-outline" label={SORTS.find((s) => s.key === sort)!.label} onPress={() => setSortOpen(true)} />
        {nFilters || view !== "all" || search ? (
          <Pressable onPress={() => { void Haptics.selectionAsync(); clearAll(); }} hitSlop={8}><Text style={{ color: colors.primary, fontWeight: "600", fontSize: 13.5 }}>Clear</Text></Pressable>
        ) : null}
        <Text style={{ marginLeft: "auto", fontSize: 12.5, color: colors.textMuted }}>{total !== undefined ? `${total.toLocaleString("en-IN")} leads` : ""}</Text>
      </View>
      <Text style={{ fontSize: 11.5, color: colors.textFaint }}>Long-press a lead to select several.</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={[st.head, { paddingTop: insets.top + 10 }]}>
        <Text style={st.title}>Leads</Text>
        {can("lead.channel.client") ? <HeadBtn icon="briefcase-outline" label="Client leads" onPress={() => router.push("/client-leads")} /> : null}
        {can("lead.export") ? <HeadBtn icon="download-outline" label="Export CSV" busy={exporting} onPress={() => void doExport()} /> : null}
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <SearchBar value={text} onChangeText={setText} placeholder="Search name, phone, email, lead ID" />
      </View>
      <LeadList params={params} header={header} onTotal={onTotal} bottomOffset={Math.max(insets.bottom, 10) + 80}
        emptyText={search ? "Try a different name, number or lead ID." : undefined}
        onRefresh={() => void qc.invalidateQueries({ queryKey: ["pipelines"] })} />

      <LeadFilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} value={filters} onApply={setFilters} showWebsite={pipe === "all"} formTypes={formTypes} />
      <SortSheet open={sortOpen} onClose={() => setSortOpen(false)} value={sort} onChange={setSort} />
      <Sheet open={formsOpen} onClose={() => setFormsOpen(false)} title="Meta lead forms">
        {forms.isLoading ? <Loading /> : !forms.data?.length ? <EmptyState icon="document-text-outline" title="No lead forms yet" text="Forms appear once Meta is connected." /> : (
          <View style={{ backgroundColor: colors.card, borderRadius: radius.card, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
            <Pressable onPress={() => { setFormId(null); setFormsOpen(false); }} style={[st.allForms, !formId && { backgroundColor: colors.primarySoft }]}>
              <Text style={{ flex: 1, fontSize: 14.5, fontWeight: "700", color: colors.text }}>All lead forms</Text>
              {!formId ? <Ionicons name="checkmark-circle" size={18} color={colors.primary} /> : null}
            </Pressable>
            {forms.data.map((f) => <MetaFormRow key={f.formId} form={f} active={f.formId === formId} onPress={() => { setFormId(f.formId); setFormsOpen(false); }} />)}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: colors.page },
  title: { flex: 1, fontSize: 22, fontWeight: "700", color: colors.text, letterSpacing: -0.3 },
  headBtn: { width: 40, height: 40, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  box: { flex: 1, backgroundColor: colors.card, borderRadius: radius.card, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.border, ...shadow.card },
  boxActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  boxTitle: { flexShrink: 1, fontSize: 14, fontWeight: "700", color: colors.text },
  boxNum: { fontSize: 16, fontWeight: "700", color: colors.text },
  boxLbl: { fontSize: 11, color: colors.textMuted },
  webIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: "#E6F7F4", alignItems: "center", justifyContent: "center" },
  formBtn: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.border },
  allForms: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.border },
  summary: { flexDirection: "row", flexWrap: "wrap", backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 6, ...shadow.card },
  stat: { width: "33.33%", paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.lg, gap: 1 },
  statOn: { backgroundColor: colors.primarySoft },
  statNum: { fontSize: 17, fontWeight: "700", color: colors.text },
  statLbl: { fontSize: 11.5, color: colors.textMuted, fontWeight: "500" },
  tool: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 12, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, maxWidth: 170 },
  toolOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
});

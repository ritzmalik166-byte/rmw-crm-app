import { Ionicons } from "@expo/vector-icons";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Avatar, Badge, EmptyState, ErrorView, Header } from "@/components/ui";
import { SkeletonRows } from "@/components/dashboard/widgets";
import { api, apiMessage } from "@/lib/api";
import { titleCase } from "@/lib/format";
import { colors, radius, shadow } from "@/lib/theme";
import type { Followup, Paged } from "@/lib/types";
import { useAuth } from "@/providers/AuthProvider";

const STATUS = [
  { key: "today", label: "Today" },
  { key: "OVERDUE", label: "Overdue" },
  { key: "UPCOMING", label: "Upcoming" },
  { key: "COMPLETED", label: "Done" },
  { key: "all", label: "All" },
] as const;
type StatusKey = (typeof STATUS)[number]["key"];
const LIMIT = 25;

const PRIORITY: Record<string, { bg: string; fg: string }> = {
  LOW: { bg: colors.page, fg: colors.textMuted }, MEDIUM: { bg: colors.primarySoft, fg: colors.primaryText },
  HIGH: { bg: colors.warningSoft, fg: colors.warning }, URGENT: { bg: colors.dangerSoft, fg: colors.danger },
};
const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  OVERDUE: { bg: colors.dangerSoft, fg: colors.danger }, COMPLETED: { bg: colors.successSoft, fg: colors.success },
  UPCOMING: { bg: colors.primarySoft, fg: colors.primaryText }, CANCELLED: { bg: colors.page, fg: colors.textMuted },
};

const timeOf = (v: string) => new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dayKey = (v: string) => new Date(v).toDateString();
const dayLabel = (v: string) => {
  const d = new Date(v);
  const diff = Math.round((new Date(d.toDateString()).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
};
const isValid = (s?: string): s is StatusKey => STATUS.some((x) => x.key === s);

export default function Followups() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canAll = can("lead.view_all");
  const p = useLocalSearchParams<{ status?: string; scope?: string }>();
  const [status, setStatus] = useState<StatusKey>(isValid(p.status) ? p.status : "today");
  const [scope, setScope] = useState<"mine" | "all">(canAll && p.scope === "all" ? "all" : "mine");
  // Re-apply when opened from a Home link with new params.
  useEffect(() => { if (isValid(p.status)) setStatus(p.status); }, [p.status]);
  useEffect(() => { if (p.scope === "all" || p.scope === "mine") setScope(canAll && p.scope === "all" ? "all" : "mine"); }, [p.scope, canAll]);
  const effScope = canAll ? scope : "mine";

  const q = useInfiniteQuery({
    queryKey: ["followups", "list", status, effScope],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Paged<Followup>>(`/crm/followups?${status === "all" ? "" : `status=${status}&`}scope=${effScope}&page=${pageParam}&limit=${LIMIT}`),
    getNextPageParam: (last) => {
      const pages = last.meta.pages ?? Math.ceil(last.meta.total / (last.meta.limit || LIMIT));
      return last.meta.page < pages ? last.meta.page + 1 : undefined;
    },
  });
  const rows = useMemo(() => q.data?.pages.flatMap((pg) => pg.rows) ?? [], [q.data]);
  const total = q.data?.pages[0]?.meta.total;
  const sections = useMemo(() => {
    const out: { key: string; title: string; overdue: boolean; data: Followup[] }[] = [];
    for (const f of rows) {
      const k = dayKey(f.due_at);
      let s = out[out.length - 1];
      if (!s || s.key !== k) { s = { key: k, title: dayLabel(f.due_at), overdue: false, data: [] }; out.push(s); }
      s.data.push(f);
      if (f.status === "OVERDUE") s.overdue = true;
    }
    return out;
  }, [rows]);

  const complete = useMutation({
    mutationFn: (id: number) => api(`/crm/followups/${id}`, { method: "PATCH", body: { status: "COMPLETED" } }),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ["followups"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => Alert.alert("Couldn't update", apiMessage(e)),
  });

  const label = STATUS.find((x) => x.key === status)!.label.toLowerCase();
  const empty = {
    today: ["You're all caught up", "Nothing due today."],
    OVERDUE: ["No overdue follow-ups", "Nice work keeping on top of things."],
    UPCOMING: ["Nothing scheduled", "Schedule follow-ups from a lead's page."],
    COMPLETED: ["Nothing completed yet", undefined],
    all: ["No follow-ups yet", "Schedule follow-ups from a lead's page."],
  }[status];

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header
        title="Tasks"
        subtitle={total != null ? `${total} ${status === "all" ? "" : `${label} `}follow-up${total === 1 ? "" : "s"}${effScope === "all" ? " · team" : ""}` : " "}
        right={canAll ? (
          <View style={st.scopeWrap}>
            {(["mine", "all"] as const).map((s) => (
              <Pressable key={s} onPress={() => { void Haptics.selectionAsync(); setScope(s); }} style={[st.scopeBtn, scope === s && st.scopeOn]}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: scope === s ? colors.primaryText : colors.textMuted }}>{s === "mine" ? "Mine" : "Team"}</Text>
              </Pressable>
            ))}
          </View>
        ) : undefined}
      />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {STATUS.map((x) => {
            const active = status === x.key;
            const danger = x.key === "OVERDUE";
            return (
              <Pressable key={x.key} onPress={() => { void Haptics.selectionAsync(); setStatus(x.key); }}
                style={[st.tab, active && { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft, borderColor: "transparent" }]}>
                <Text style={{ fontWeight: "600", fontSize: 13, color: active ? (danger ? colors.danger : colors.primaryText) : colors.textMuted }}>{x.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      {q.isLoading ? <SkeletonRows n={6} h={72} /> : q.isError ? <ErrorView message={apiMessage(q.error)} onRetry={() => void q.refetch()} /> : (
        <SectionList
          sections={sections}
          keyExtractor={(f) => String(f.id)}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120 }}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.4}
          onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}
          ListEmptyComponent={<EmptyState icon="checkmark-done-outline" title={empty[0]!} text={empty[1]} />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ marginTop: 12 }} color={colors.primary} /> : rows.length && !q.hasNextPage && total && total > LIMIT ? <Text style={st.end}>All {total} loaded</Text> : undefined}
          renderSectionHeader={({ section }) => (
            <View style={st.dayHead}>
              <Text style={[st.dayText, section.overdue && { color: colors.danger }]}>{section.title}</Text>
              <Text style={st.dayCount}>{section.data.length}</Text>
            </View>
          )}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          renderItem={({ item: f }) => {
            const overdue = f.status === "OVERDUE";
            const done = f.status === "COMPLETED" || f.status === "CANCELLED";
            const pr = PRIORITY[f.priority] ?? PRIORITY.MEDIUM!;
            const stt = STATUS_TONE[f.status] ?? STATUS_TONE.UPCOMING!;
            return (
              <Pressable onPress={() => router.push(`/lead/${f.lead_id}`)} style={({ pressed }) => [st.card, overdue && st.cardOverdue, pressed && { opacity: 0.9 }]}>
                <View style={st.when}>
                  <Text style={[st.whenTime, overdue && { color: colors.danger }]}>{timeOf(f.due_at)}</Text>
                  {overdue ? <Text style={{ fontSize: 10.5, fontWeight: "600", color: colors.danger, marginTop: 2 }}>OVERDUE</Text> : null}
                </View>
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Avatar name={f.lead_name} size={24} />
                    <Text style={[st.name, done && { textDecorationLine: "line-through", color: colors.textMuted }]} numberOfLines={1}>{f.lead_name || "Unnamed lead"}</Text>
                  </View>
                  {f.notes ? <Text style={st.notes} numberOfLines={2}>{f.notes}</Text> : null}
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <Badge label={titleCase(f.priority)} bg={pr.bg} fg={pr.fg} />
                    {status === "all" || done ? <Badge label={titleCase(f.status)} bg={stt.bg} fg={stt.fg} /> : null}
                    {effScope === "all" && f.owner ? <Text style={{ color: colors.textMuted, fontSize: 12 }}>· {f.owner}</Text> : null}
                  </View>
                </View>
                {!done ? (
                  <Pressable hitSlop={8} onPress={() => complete.mutate(f.id)} disabled={complete.isPending && complete.variables === f.id} style={st.check} accessibilityLabel="Mark done">
                    {complete.isPending && complete.variables === f.id ? <ActivityIndicator size="small" color={colors.success} /> : <Ionicons name="checkmark" size={20} color={colors.success} />}
                  </Pressable>
                ) : <Ionicons name="checkmark-circle" size={24} color={colors.success} />}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  scopeWrap: { flexDirection: "row", backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 3, marginBottom: 6 },
  scopeBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  scopeOn: { backgroundColor: colors.primarySoft },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.card },
  dayHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 16, paddingBottom: 8 },
  dayText: { fontSize: 13, fontWeight: "600", color: colors.text },
  dayCount: { fontSize: 11, fontWeight: "600", color: colors.textMuted, backgroundColor: colors.card, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: "hidden" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 12, ...shadow.card },
  cardOverdue: { borderColor: colors.danger, borderLeftWidth: 3, backgroundColor: colors.dangerSoft },
  when: { width: 62 },
  whenTime: { fontSize: 14, fontWeight: "700", color: colors.text },
  name: { flex: 1, fontSize: 14.5, fontWeight: "600", color: colors.text },
  notes: { fontSize: 12.5, color: colors.textMuted, lineHeight: 17 },
  check: { width: 38, height: 38, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.success, alignItems: "center", justifyContent: "center", backgroundColor: colors.successSoft },
  end: { textAlign: "center", color: colors.textFaint, fontSize: 12, marginTop: 12 },
});

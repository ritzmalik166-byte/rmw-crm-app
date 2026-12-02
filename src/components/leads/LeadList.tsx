import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { ActivityIndicator, Alert, Animated, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { LeadCard } from "@/components/LeadCard";
import { BulkAssignSheet, StatusPickerSheet } from "@/components/LeadSheets";
import { EmptyState, ErrorView } from "@/components/ui";
import { api, apiMessage } from "@/lib/api";
import { useLeadList, type LeadListRow } from "@/lib/leadQueries";
import { colors, radius, shadow } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";

function SkeletonCard() {
  const [o] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [o]);
  const bar = (w: number | `${number}%`, h = 10) => <View style={{ width: w, height: h, borderRadius: 5, backgroundColor: colors.border }} />;
  return (
    <Animated.View style={[st.skel, { opacity: o }]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.border }} />
      <View style={{ flex: 1, gap: 9 }}>{bar("55%", 13)}{bar("40%")}{bar("70%")}{bar(90, 16)}</View>
    </Animated.View>
  );
}

/** Lead list with infinite scroll, 30s auto-refresh, pull-to-refresh, inline status change and long-press bulk actions. */
export function LeadList({ params, header, emptyText, bottomOffset = 96, onRefresh, onTotal }: {
  params: Record<string, string>;
  header?: ReactElement;
  emptyText?: string;
  /** Space below the bulk bar (tab bar height). */
  bottomOffset?: number;
  onRefresh?: () => void;
  onTotal?: (n: number | undefined) => void;
}) {
  const q = useLeadList(params);
  const qc = useQueryClient();
  const { can } = useAuth();
  const canEdit = can("lead.edit");
  const canAssign = can("lead.assign") || can("lead.reassign");
  const canBulk = canEdit || canAssign;
  const rows = useMemo(() => q.data?.pages.flatMap((p) => p.rows) ?? [], [q.data]);
  const total = q.data?.pages[0]?.meta.total;
  useEffect(() => { onTotal?.(total); }, [total, onTotal]);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [statusLead, setStatusLead] = useState<LeadListRow | null>(null);
  const [bulkStatus, setBulkStatus] = useState(false);
  const [bulkAssign, setBulkAssign] = useState(false);
  const [busy, setBusy] = useState(false);
  const paramsKey = JSON.stringify(params);
  useEffect(() => { setSelected(new Set()); setSelecting(false); }, [paramsKey]);

  const exit = () => { setSelecting(false); setSelected(new Set()); };
  const toggle = useCallback((id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const startSelect = useCallback((id: number) => { setSelecting(true); setSelected((s) => new Set(s).add(id)); }, []);
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const ids = [...selected];

  const invalidate = () => [["leads"], ["pipelines"], ["dashboard"]].forEach((k) => void qc.invalidateQueries({ queryKey: k }));
  const run = async (fn: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    try {
      await fn();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      invalidate();
      after();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("Couldn't complete that", apiMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const renderItem = useCallback(({ item }: { item: LeadListRow }) => (
    <LeadCard lead={item} selecting={selecting} selected={selected.has(item.id)} onToggle={toggle}
      onLongPress={canBulk ? (selecting ? toggle : startSelect) : undefined} onStatusPress={canEdit ? (l) => setStatusLead(l as LeadListRow) : undefined} />
  ), [selecting, selected, toggle, startSelect, canBulk, canEdit]);

  const refresh = () => { void q.refetch(); onRefresh?.(); };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={q.isLoading || q.isError ? [] : rows}
        keyExtractor={(l) => String(l.id)}
        renderItem={renderItem}
        extraData={selected}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: bottomOffset + (selecting ? 90 : 40) }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage && !q.isPlaceholderData} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
        ListEmptyComponent={
          q.isLoading ? <View style={{ gap: 10 }}>{[0, 1, 2, 3, 4].map((i) => <SkeletonCard key={i} />)}</View>
          : q.isError ? <ErrorView message={apiMessage(q.error)} onRetry={() => void q.refetch()} />
          : <EmptyState icon="people-outline" title="No leads found" text={emptyText ?? "Nothing matches these filters. Try widening the date range or clearing filters."} />
        }
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: 16 }} /> : undefined}
      />

      {selecting ? (
        <View style={[st.bar, { bottom: bottomOffset }]}>
          <View style={st.barTop}>
            <Pressable onPress={exit} hitSlop={8} accessibilityLabel="Cancel selection"><Ionicons name="close" size={20} color={colors.textMuted} /></Pressable>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", color: colors.text }}>{selected.size} selected</Text>
            <Pressable onPress={() => { void Haptics.selectionAsync(); setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id))); }} hitSlop={8}>
              <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 13.5 }}>{allOn ? "Clear all" : `Select all (${rows.length})`}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <BarBtn icon="person-add-outline" label="Assign owner" disabled={!selected.size || busy || !canAssign} onPress={() => setBulkAssign(true)} />
            <BarBtn icon="flag-outline" label="Change status" disabled={!selected.size || busy || !canEdit} onPress={() => setBulkStatus(true)} />
          </View>
        </View>
      ) : null}

      <StatusPickerSheet open={!!statusLead} onClose={() => setStatusLead(null)} current={statusLead?.status_id} busy={busy}
        onPick={(statusId) => {
          const lead = statusLead;
          if (!lead || statusId === lead.status_id) { setStatusLead(null); return; }
          void run(() => api(`/crm/leads/${lead.id}`, { method: "PATCH", body: { statusId } }), () => setStatusLead(null));
        }} />
      <StatusPickerSheet open={bulkStatus} onClose={() => setBulkStatus(false)} title={`Status for ${selected.size} lead${selected.size === 1 ? "" : "s"}`} busy={busy}
        onPick={(statusId) => void run(() => api("/crm/leads/bulk", { method: "POST", body: { ids, action: "status", statusId } }), () => { setBulkStatus(false); exit(); })} />
      <BulkAssignSheet ids={ids} open={bulkAssign} onClose={() => setBulkAssign(false)} onDone={() => { setBulkAssign(false); exit(); }} />
    </View>
  );
}

function BarBtn({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [st.barBtn, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={17} color="#fff" />
      <Text style={{ color: "#fff", fontWeight: "600", fontSize: 13.5 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  skel: { flexDirection: "row", gap: 12, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, borderWidth: 1, borderColor: colors.border },
  bar: { position: "absolute", left: 12, right: 12, backgroundColor: colors.card, borderRadius: radius.card, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.border, ...shadow.float },
  barTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  barBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 42, borderRadius: radius.lg, backgroundColor: colors.primary },
});

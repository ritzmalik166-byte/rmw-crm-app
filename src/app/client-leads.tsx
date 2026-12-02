import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/Typography";
import { StackHeader } from "@/components/kit";
import { LeadList } from "@/components/leads/LeadList";
import { EmptyState, SearchBar } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { cleanParams, useClientSources } from "@/lib/leadQueries";
import { colors, radius } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";

/** Leads from client landing pages / client Meta forms, grouped by client (GET /crm/client-sources). */
export default function ClientLeads() {
  const insets = useSafeAreaInsets();
  const { can } = useAuth();
  const sources = useClientSources();
  const [client, setClient] = useState<string>("");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState<number | undefined>();
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  const params = useMemo(() => cleanParams({ channel: "client", clientName: client, search, sort: "created_at", dir: "desc" }), [client, search]);

  if (!can("lead.channel.client")) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <StackHeader title="Client leads" />
        <EmptyState icon="lock-closed-outline" title="No access" text="Ask an admin for Client Leads access." />
      </View>
    );
  }

  const list = sources.data ?? [];
  const header = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginRight: -16 }}>
        <ClientChip title="All clients" sub={`${list.reduce((a, c) => a + (c.total || 0), 0)} leads`} active={!client} onPress={() => setClient("")} />
        {list.map((c) => (
          <ClientChip key={c.client} title={c.clientName || c.client} active={!!c.clientName && client === c.clientName}
            sub={`${c.total} total · ${c.today} today${c.lastLeadAt ? ` · ${timeAgo(c.lastLeadAt)}` : ""}`}
            onPress={c.clientName ? () => setClient(c.clientName!) : undefined} />
        ))}
      </ScrollView>
      <Text style={{ fontSize: 12.5, color: colors.textMuted }}>{total !== undefined ? `${total.toLocaleString("en-IN")} leads` : " "}</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <StackHeader title="Client leads" subtitle="Landing pages and client Meta forms" />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <SearchBar value={text} onChangeText={setText} placeholder="Search name, phone, email, lead ID" />
      </View>
      <LeadList params={params} header={header} onTotal={setTotal} bottomOffset={insets.bottom + 12} onRefresh={() => void sources.refetch()}
        emptyText={client ? "No leads from this client yet." : "Client leads will appear here."} />
    </View>
  );
}

function ClientChip({ title, sub, active, onPress }: { title: string; sub: string; active: boolean; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={() => { void Haptics.selectionAsync(); onPress?.(); }} style={[st.chip, active && st.chipOn, !onPress && { opacity: 0.6 }]}>
      <Text style={{ fontSize: 13.5, fontWeight: "600", color: active ? colors.primary : colors.text }} numberOfLines={1}>{title}</Text>
      <Text style={{ fontSize: 11.5, color: colors.textMuted }} numberOfLines={1}>{sub}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  chip: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 220, gap: 2 },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});

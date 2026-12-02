import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { SelectField, Sheet, type Option } from "@/components/kit";
import { Button, Chip, Input } from "@/components/ui";
import { useLookups } from "@/lib/hooks";
import { CHANNEL_OPTIONS, EMPTY_FILTERS, SORTS, activeFilterCount, type FormTypeRow, type LeadFilters, type SortKey } from "@/lib/leadQueries";
import { colors, radius } from "@/lib/theme";
import { useAuth } from "@/providers/AuthProvider";

function Label({ children }: { children: string }) {
  return <Text style={st.label}>{children}</Text>;
}

export function LeadFilterSheet({ open, onClose, value, onApply, showWebsite, formTypes }: {
  open: boolean; onClose: () => void; value: LeadFilters; onApply: (f: LeadFilters) => void; showWebsite: boolean; formTypes: FormTypeRow[];
}) {
  const { data: lk } = useLookups();
  const { can } = useAuth();
  const [f, setF] = useState<LeadFilters>(value);
  useEffect(() => { if (open) setF(value); }, [open, value]);
  const set = <K extends keyof LeadFilters>(k: K) => (v: LeadFilters[K] | null) => setF((s) => ({ ...s, [k]: (v ?? "") as LeadFilters[K] }));

  const any: Option<string>[] = [{ value: "", label: "Any" }];
  const statuses = any.concat((lk?.statuses ?? []).filter((s) => !!Number(s.is_active)).map((s) => ({ value: String(s.id), label: s.name })));
  const owners = [
    { value: "", label: "Anyone" },
    { value: "me", label: "Me" },
    ...(can("lead.view_all") ? [{ value: "unassigned", label: "Unassigned" }, ...(lk?.users ?? []).map((u) => ({ value: String(u.id), label: u.full_name, sub: u.email }))] : []),
  ];
  const websites = [{ value: "", label: "All websites" }, ...(lk?.websites ?? []).map((w) => ({ value: String(w.id), label: w.name, sub: w.code }))];
  const sources = any.concat((lk?.sources ?? []).map((s) => ({ value: s.name, label: s.name })));
  const channels = any.concat(CHANNEL_OPTIONS.map((c) => ({ value: c.value, label: c.label })));
  const forms = any.concat([...new Set(formTypes.map((t) => t.form_type).filter((t): t is string => !!t))].map((t) => ({ value: t, label: t })));
  const n = activeFilterCount(f);

  return (
    <Sheet open={open} onClose={onClose} title="Filters">
      <SelectField label="Status" icon="flag-outline" value={f.statusId} options={statuses} onChange={set("statusId")} />
      <SelectField label="Owner" icon="person-outline" value={f.assignedUserId} options={owners} onChange={set("assignedUserId")} />
      {showWebsite ? <SelectField label="Website" icon="globe-outline" value={f.websiteId} options={websites} onChange={set("websiteId")} /> : null}
      <SelectField label="Source" icon="link-outline" value={f.source} options={sources} onChange={set("source")} />
      <SelectField label="Channel" icon="git-branch-outline" value={f.sourceType} options={channels} onChange={set("sourceType")} />
      {forms.length > 1 ? <SelectField label="Form type" icon="document-text-outline" value={f.formType} options={forms} onChange={set("formType")} /> : null}
      <Input label="Campaign" icon="megaphone-outline" value={f.campaign} onChangeText={set("campaign")} placeholder="Campaign name" autoCapitalize="none" />
      <Input label="Interest / project / service" icon="home-outline" value={f.interest} onChangeText={set("interest")} placeholder="e.g. 3 BHK, SEO" />
      <View style={{ gap: 8 }}>
        <Label>Lead quality</Label>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Chip label="Genuine" active={f.junk === ""} onPress={() => set("junk")("")} />
          <Chip label="Junk only" active={f.junk === "only"} onPress={() => set("junk")("only")} />
          <Chip label="Include junk" active={f.junk === "all"} onPress={() => set("junk")("all")} />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
        <Button title="Clear" variant="outline" style={{ flex: 1 }} disabled={!n} onPress={() => setF(EMPTY_FILTERS)} />
        <Button title={n ? `Apply (${n})` : "Apply"} style={{ flex: 2 }} onPress={() => { onApply(f); onClose(); }} />
      </View>
    </Sheet>
  );
}

export function SortSheet({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: SortKey; onChange: (s: SortKey) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Sort by">
      <View style={st.group}>
        {SORTS.map((s, i) => {
          const on = s.key === value;
          return (
            <Pressable key={s.key} onPress={() => { void Haptics.selectionAsync(); onChange(s.key); onClose(); }}
              style={({ pressed }) => [st.row, i < SORTS.length - 1 && st.divider, pressed && { backgroundColor: colors.page }]}>
              <Text style={{ flex: 1, fontSize: 14.5, fontWeight: on ? "600" : "400", color: on ? colors.primary : colors.text }}>{s.label}</Text>
              {on ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "600", color: colors.textMuted, marginLeft: 2 },
  group: { backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
});

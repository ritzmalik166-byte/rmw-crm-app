import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { Text } from "@/components/Typography";
import { SelectField, StackHeader } from "@/components/kit";
import { SOURCES, useCreateLead } from "@/components/LeadSheets";
import { KvLabel, Panel } from "@/components/lead/parts";
import { Button, Chip, Input, Screen } from "@/components/ui";
import { useLookups } from "@/lib/hooks";
import { colors } from "@/lib/theme";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FieldError({ msg }: { msg?: string | null }) {
  return msg ? <Text style={{ fontSize: 12.5, color: colors.danger, marginTop: -2, marginLeft: 2 }}>{msg}</Text> : null;
}

export default function NewLead() {
  const { data: lk } = useLookups();
  const [websiteId, setWebsiteId] = useState<number | null>(null);
  const [f, setF] = useState({ name: "", phone: "", email: "", location: "", interest: "", message: "" });
  const [source, setSource] = useState("Phone call");
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const site = websiteId ?? (lk?.websites.length === 1 ? lk.websites[0]!.id : null);
  const create = useCreateLead((id) => router.replace(`/lead/${id}`));

  const digits = f.phone.replace(/\D/g, "");
  const errors = {
    site: !site ? "Choose the website / pipeline." : null,
    name: !f.name.trim() ? "Name is required." : null,
    phone: f.phone.trim() && (digits.length < 10 || digits.length > 13) ? "Enter a valid phone number (10 digits)." : null,
    email: f.email.trim() && !EMAIL.test(f.email.trim()) ? "Enter a valid email address." : null,
    contact: !f.phone.trim() && !f.email.trim() ? "Add at least a phone number or an email." : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);

  const submit = () => {
    setTried(true);
    if (!valid) return;
    create.mutate({ ...f, name: f.name.trim(), phone: f.phone.trim() || null, email: f.email.trim() || null, websiteId: site, source: source.toLowerCase(), medium: "offline" });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <StackHeader title="New lead" subtitle="Add a lead you got offline" />
      <Screen>
        <Panel title="Pipeline">
          <SelectField label="Website / pipeline *" icon="globe-outline" value={site} onChange={setWebsiteId} placeholder="Choose where this lead belongs"
            options={(lk?.websites ?? []).map((w) => ({ value: w.id as number | null, label: w.name || w.code, sub: w.code }))} />
          <FieldError msg={show("site")} />
        </Panel>

        <Panel title="Contact">
          <Input label="Name *" icon="person-outline" value={f.name} onChangeText={set("name")} autoCapitalize="words" autoComplete="name" />
          <FieldError msg={show("name")} />
          <Input label="Phone" icon="call-outline" value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" />
          <FieldError msg={show("phone")} />
          <Input label="Email" icon="mail-outline" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <FieldError msg={show("email") || show("contact")} />
          {!tried ? <Text style={{ fontSize: 12, color: colors.textMuted, marginLeft: 2 }}>Add at least a phone number or an email.</Text> : null}
        </Panel>

        <Panel title="Requirement">
          <Input label="Location" icon="location-outline" value={f.location} onChangeText={set("location")} />
          <Input label="Interested in" icon="home-outline" value={f.interest} onChangeText={set("interest")} placeholder="Project, service or property" />
          <Input label="Notes / requirement" value={f.message} onChangeText={set("message")} multiline placeholder="Budget, timeline, anything they said" />
        </Panel>

        <Panel title="Source">
          <KvLabel>How did they reach you?</KvLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {SOURCES.map((s) => <Chip key={s} label={s} active={source === s} onPress={() => setSource(s)} />)}
          </View>
        </Panel>

        <Button title="Create lead" size="lg" icon="add-circle" loading={create.isPending} disabled={tried && !valid} onPress={submit} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

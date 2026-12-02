import type { IconName } from "@/components/ui";
import { formatDateTime, titleCase } from "@/lib/format";
import { colors } from "@/lib/theme";
import type { LeadDetail } from "@/lib/types";

/** Ported from the web lead page (app/crm/leads/[id]/page.jsx): attribution parsing + activity labels. */

export const parseJson = <T,>(v: unknown, fallback: T): T => {
  if (v == null) return fallback;
  if (typeof v !== "string") return v as T;
  try { return (JSON.parse(v || "null") as T) ?? fallback; } catch { return fallback; }
};

export type Attr = Record<string, string | null | undefined>;

/** Main brand sites; a lead arriving on any other domain came through a dedicated landing page. */
const MAIN_DOMAINS = /(^|\.)(mypropertyfact\.in|ritzmediaworld\.com|creativethinks\.in|creativethinksmedia\.com)$/i;
const hostOf = (u: string) => {
  try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ""); } catch { return ""; }
};

/** "Landing page" only for real landing-page leads; project forms show the project page. */
export function pageKind(a: Attr, lead: Pick<LeadDetail, "form_type">, extra: Record<string, unknown>) {
  const name = `${a.page_name || ""} ${lead.form_type || ""}`.toLowerCase();
  const url = a.landing_page || "";
  const host = hostOf(url);
  if (/landing|lp\b|campaign/.test(name) || (host && !MAIN_DOMAINS.test(host))) return { label: "Landing page", url };
  if (/project/.test(name)) return { label: "Project page", url: (extra.project_link as string) || url };
  return { label: "Form page", url };
}

export const UTM_FIELDS: [string, string][] = [["utm_source", "UTM source"], ["utm_medium", "UTM medium"], ["utm_campaign", "UTM campaign"], ["utm_term", "UTM term"], ["utm_content", "UTM content"]];

export type Channel = { label: string; why?: string; fg: string; bg: string };

/** Explains how the visitor arrived, and why UTM fields may be empty for that kind of traffic. */
export function channelOf(a: Attr): Channel {
  const m = String(a.medium || "").toLowerCase();
  const blue = { fg: colors.primaryText, bg: colors.primarySoft };
  const green = { fg: colors.success, bg: colors.successSoft };
  const amber = { fg: colors.warning, bg: colors.warningSoft };
  const slate = { fg: colors.textMuted, bg: colors.page };
  if (a.utm_source) return { ...blue, label: `Campaign · ${a.utm_source}${a.utm_medium ? ` / ${a.utm_medium}` : ""}` };
  if (a.gclid || a.msclkid) return { ...amber, label: `Paid search · ${a.gclid ? "Google Ads" : "Microsoft Ads"}`, why: "Ad click detected by its click ID. Campaign name is missing because the ad has no UTM tracking template." };
  if (a.fbclid) return { ...amber, label: "Paid social · Meta", why: "Ad click detected by fbclid. Add UTM tags to the ad URL to see the campaign." };
  if (m === "organic") return { ...green, label: `Organic search · ${titleCase(a.source)}`, why: "Free search result. Organic visits never carry UTM tags, so campaign fields stay empty." };
  if (m === "social") return { ...blue, label: `Social · ${titleCase(a.source)}`, why: "Came from a social link without UTM tags." };
  if (m === "referral") return { ...blue, label: `Referral · ${a.source}`, why: "Came from a link on another website." };
  if (!a.landing_page && !a.referrer) return { ...slate, label: "Not tracked", why: "The source website did not send any visit data for this lead." };
  return { ...slate, label: "Direct", why: "Typed URL, bookmark, or app link. There is no referrer or UTM tag." };
}

export const ACTIVITY: Record<string, { label: string; icon: IconName; tone: string }> = {
  LEAD_CREATED: { label: "Lead created", icon: "sparkles-outline", tone: colors.primary },
  LEAD_SYNCED: { label: "Updated from source website", icon: "refresh", tone: colors.primary },
  LEAD_ASSIGNED: { label: "Lead assigned", icon: "person-add-outline", tone: colors.primary },
  LEAD_REASSIGNED: { label: "Lead reassigned", icon: "people-outline", tone: colors.primary },
  ASSIGNMENT_ACKNOWLEDGED: { label: "Assignment acknowledged", icon: "checkmark-circle-outline", tone: colors.success },
  STATUS_CHANGED: { label: "Status changed", icon: "swap-horizontal", tone: colors.warning },
  LEAD_UPDATED: { label: "Lead details updated", icon: "create-outline", tone: colors.textMuted },
  NOTE_ADDED: { label: "Note added", icon: "chatbubble-ellipses-outline", tone: colors.textMuted },
  FOLLOWUP_CREATED: { label: "Follow-up scheduled", icon: "calendar-outline", tone: colors.primary },
  FOLLOWUP_COMPLETED: { label: "Follow-up completed", icon: "checkmark-circle-outline", tone: colors.success },
  CONVERTED: { label: "Converted", icon: "trophy-outline", tone: colors.success },
  LEAD_MERGED: { label: "Merged", icon: "git-merge-outline", tone: colors.warning },
  META_LEAD_RECEIVED: { label: "Lead received from Meta Ads", icon: "megaphone-outline", tone: colors.primary },
  AI_CALL_REQUESTED: { label: "AI call requested", icon: "hardware-chip-outline", tone: colors.primary },
  AI_CALL_STARTED: { label: "AI agent calling", icon: "call-outline", tone: colors.primary },
  AI_CALL_COMPLETED: { label: "AI call completed", icon: "hardware-chip-outline", tone: colors.success },
  AI_CALL_UNANSWERED: { label: "AI call not answered", icon: "call-outline", tone: colors.warning },
  AI_CALL_RESULT: { label: "AI call result", icon: "hardware-chip-outline", tone: colors.primary },
  AI_CALL_FAILED: { label: "AI call not connected", icon: "call-outline", tone: colors.warning },
  AI_CALL_CANCELLED: { label: "AI call cancelled", icon: "ban-outline", tone: colors.textMuted },
  AI_CALL_SKIPPED: { label: "AI call skipped", icon: "ban-outline", tone: colors.textMuted },
};

export const activityMeta = (type: string) => ACTIVITY[type] ?? { label: titleCase(type), icon: "ellipse-outline" as IconName, tone: colors.textMuted };

export function describeActivity(type: string, raw: unknown): string | null {
  const m = parseJson<Record<string, unknown>>(raw, {});
  const s = (k: string) => (m[k] == null ? "" : String(m[k]));
  if (type === "STATUS_CHANGED" || type === "CONVERTED") return `${titleCase(s("from"))} → ${titleCase(s("to"))}`;
  if (type === "LEAD_UPDATED") return (m.fields as string[] | undefined)?.join(", ") || null;
  if (type === "LEAD_CREATED") return [s("website"), s("externalLeadId"), m.source ? `via ${s("source")}` : ""].filter(Boolean).join(" · ") || null;
  if (type === "FOLLOWUP_CREATED" && m.by === "ai_call") return m.dueAt ? `Call back requested on the AI call · due ${formatDateTime(s("dueAt"))}` : null;
  if (type === "FOLLOWUP_CREATED") return m.dueAt ? `Due ${formatDateTime(s("dueAt"))}` : null;
  if (type === "META_LEAD_RECEIVED") return [m.campaign && `Campaign: ${s("campaign")}`, m.form && `Form: ${s("form")}`, m.platform && titleCase(s("platform"))].filter(Boolean).join(" · ") || null;
  if (type === "LEAD_SYNCED" && m.via === "meta") return "Re-delivered by Meta";
  if (type === "AI_CALL_COMPLETED") {
    const ended = ({ USER: "Connected · customer hung up", AGENT: "Connected · agent ended the call", SYSTEM: "Connected · call dropped" } as Record<string, string>)[s("endedBy")] || "Connected";
    return [ended, s("summary")].filter(Boolean).join(" · ");
  }
  if (type === "AI_CALL_STARTED") return `Attempt ${s("attempt") || 1}`;
  if (type === "AI_CALL_UNANSWERED") return [`Attempt ${s("attempt") || 1}: ${m.status === "BUSY" ? "busy" : "no answer"}`, m.retryAt ? `trying again ${formatDateTime(s("retryAt"))}` : m.final ? "no more attempts" : null].filter(Boolean).join(" · ");
  if (type === "AI_CALL_REQUESTED" && m.scheduledAt) return `For ${formatDateTime(s("scheduledAt"))}`;
  if (type === "LEAD_MERGED") return m.mergedExternalId ? `Merged ${s("mergedExternalId")} into this lead` : "Merged into another lead";
  return s("reason") || null;
}

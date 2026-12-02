import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { api, ApiError, CRM_URL } from "@/lib/api";
import type { PipelineCounts, PipelineKey } from "@/lib/pipelines";
import type { LeadRow, Paged } from "@/lib/types";

/** Mirrors the web LEAD_SOURCE_OPTIONS (frontend/lib/leadSources.js). */
export const CHANNEL_OPTIONS = [
  { value: "MANUAL", label: "Manual" },
  { value: "WEBSITE", label: "Website" },
  { value: "META", label: "Meta Ads" },
  { value: "LANDING_PAGE", label: "Client landing page" },
  { value: "META_FORM", label: "Client Meta form" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "OTHER", label: "Other" },
] as const;

export const SORTS = [
  { key: "created_at:desc", label: "Newest first" },
  { key: "created_at:asc", label: "Oldest first" },
  { key: "updated_at:desc", label: "Recently updated" },
  { key: "name:asc", label: "Name (A–Z)" },
  { key: "status:asc", label: "Status" },
] as const;
export type SortKey = (typeof SORTS)[number]["key"];

/** Filters set from the filter sheet. Empty string = not set. */
export type LeadFilters = {
  statusId: string; assignedUserId: string; websiteId: string; source: string; sourceType: string;
  campaign: string; interest: string; formType: string; junk: "" | "only" | "all";
};
export const EMPTY_FILTERS: LeadFilters = { statusId: "", assignedUserId: "", websiteId: "", source: "", sourceType: "", campaign: "", interest: "", formType: "", junk: "" };
export const activeFilterCount = (f: LeadFilters) => (Object.keys(f) as (keyof LeadFilters)[]).filter((k) => !!f[k]).length;

export type LeadListRow = LeadRow & { is_duplicate_suspect?: number | boolean | null; updated_at?: string | null };
export type FormTypeRow = { website?: string | null; form_type: string | null };
export type PipelinesData = { counts: Partial<Record<PipelineKey | "career" | "all", PipelineCounts>>; formTypes?: FormTypeRow[] };

/** Drops empty values so the API never sees `statusId=`. */
export function cleanParams(p: Record<string, string | number | null | undefined | false>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) if (v !== "" && v !== null && v !== undefined && v !== false) out[k] = String(v);
  return out;
}

/** Infinite, auto-refreshing lead list for GET /crm/leads. */
export function useLeadList(params: Record<string, string>) {
  return useInfiniteQuery({
    queryKey: ["leads", "list", params],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Paged<LeadListRow>>(`/crm/leads?${new URLSearchParams({ ...params, page: String(pageParam), limit: "25" })}`),
    getNextPageParam: (last) => (last.meta.page * last.meta.limit < last.meta.total ? last.meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

/** Pipeline counts + form types for the current range (GET /crm/pipelines). */
export function usePipelinesData(range: { from: string; to: string } | null, extra: Record<string, string> = {}) {
  const qs = new URLSearchParams(cleanParams({ from: range?.from, to: range?.to, ...extra })).toString();
  return useQuery({
    queryKey: ["pipelines", "summary", qs],
    queryFn: () => api<PipelinesData>(`/crm/pipelines${qs ? `?${qs}` : ""}`),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export type ClientSource = { client: string; clientName: string | null; projects?: string[] | number | null; total: number; today: number; lastLeadAt: string | null };
export const useClientSources = () =>
  useQuery({ queryKey: ["leads", "client-sources"], queryFn: () => api<ClientSource[]>("/crm/client-sources"), staleTime: 30_000 });

/** Downloads GET /crm/leads/export as CSV (session cookie is sent natively) and opens the share sheet. */
export async function exportLeadsCsv(params: Record<string, string>, name: string) {
  const qs = new URLSearchParams({ ...params, page: "1", limit: "100" });
  const res = await fetch(`${CRM_URL}/api/crm/leads/export?${qs}`, {
    headers: { Accept: "text/csv", Origin: CRM_URL, "X-Client": "rmw-crm-app" },
    credentials: "include",
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(j?.message || `Export failed (${res.status})`, res.status);
  }
  const text = await res.text();
  const file = new File(Paths.cache, `${name}-leads-${new Date().toISOString().slice(0, 10)}.csv`);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Export leads", UTI: "public.comma-separated-values-text" });
}

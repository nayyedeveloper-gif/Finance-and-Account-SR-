"use client";

import { useApi, useApiMutation } from "@/lib/use-api";

const INT_BASE = "/integration";

export interface PodRequestRule {
  id: string;
  section_code: string;
  request_type: string;
  trigger: string;
  is_active: boolean;
}

export interface PodRequestRuleCheck {
  section_code: string;
  allowed: boolean;
  rule: PodRequestRule | null;
}

export interface VoucherType {
  id: string;
  code: string;
  source_module: string;
  label: string;
  creates_gold_movement: boolean;
  is_active: boolean;
}

export interface FaRoutingRule {
  id: string;
  voucher_type_code: string;
  destination: string;
  posting_profile: string | null;
  conditions: Record<string, unknown> | null;
  priority: number;
  is_active: boolean;
}

export interface GoldReconciliation {
  order_section_id: string;
  pod_issued_g: number;
  gs_consumed_g: number;
  gs_returned_g: number;
  variance_g: number;
  balanced: boolean;
}

export interface Paginated<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface PodRequestItem {
  type: "gold" | "stone" | "diamond" | "other";
  name?: string | null;
  weight_g?: number | string | null;
  weight_k?: number | string | null;
  weight_p?: number | string | null;
  weight_y?: number | string | null;
  weight_ct?: number | string | null;
  qty?: number | null;
  notes?: string | null;
}

export interface PodRequest {
  id: string;
  order_section_id: string;
  section_record_id: string | null;
  section_code: string;
  request_type: string;
  status: string;
  grams_requested: string | null;
  items: PodRequestItem[] | null;
  notes: string | null;
  submitted_at: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
  reply_notes: string | null;
  expected_return_date: string | null;
  fulfilled_at: string | null;
  fulfilled_items: PodRequestItem[] | null;
  cancelled_at: string | null;
  created_at: string;
  order_section?: { id: string; order_voucher: string; order_type: string };
}

export interface FaPostingLogEntry {
  id: string;
  destination: string;
  voucher_type_code: string;
  source_module: string;
  source_doc_type: string;
  source_doc_id: string;
  status: string;
  posting_profile: string | null;
  journal_id: string | null;
  message: string | null;
  created_at: string;
}

export function usePodRequestRuleCheck(sectionCode: string | null) {
  return useApi<PodRequestRuleCheck>(
    sectionCode ? `${INT_BASE}/pod-request-rules/check/${sectionCode}` : null
  );
}

export function useIntegrationConfig() {
  const voucherTypes = useApi<VoucherType[]>(`${INT_BASE}/voucher-types`);
  const routingRules = useApi<FaRoutingRule[]>(`${INT_BASE}/fa-routing-rules`);
  const podRules = useApi<PodRequestRule[]>(`${INT_BASE}/pod-request-rules`);
  return { voucherTypes, routingRules, podRules };
}

export function useGoldReconciliation(orderSectionId: string | null) {
  return useApi<GoldReconciliation>(
    orderSectionId ? `${INT_BASE}/gold-movements/reconcile/${orderSectionId}` : null
  );
}

export function usePodRequestMutations() {
  const { mutate, loading } = useApiMutation();
  const create = (body: {
    order_section_id: string;
    section_record_id?: string;
    section_code: string;
    request_type?: string;
    grams_requested?: number;
    items?: PodRequestItem[];
    notes?: string;
  }) => mutate<PodRequest>(`${INT_BASE}/pod-requests`, "POST", body, "POD request created");
  const submit = (id: string) =>
    mutate(`${INT_BASE}/pod-requests/${id}/submit`, "POST", undefined, "POD request submitted");
  const accept = (id: string) =>
    mutate<PodRequest>(`${INT_BASE}/pod-requests/${id}/accept`, "POST", undefined, "POD request accepted");
  const reply = (id: string, body: {
    reply_notes?: string;
    expected_return_date?: string;
    fulfilled_items?: PodRequestItem[];
  }) => mutate<PodRequest>(`${INT_BASE}/pod-requests/${id}/reply`, "POST", body, "POD reply sent");
  const fulfill = (id: string, body: { grams: number; gold_purity_id?: string }) =>
    mutate<PodRequest>(`${INT_BASE}/pod-requests/${id}/fulfill`, "POST", body, "POD request fulfilled");
  const cancel = (id: string) =>
    mutate<PodRequest>(`${INT_BASE}/pod-requests/${id}/cancel`, "POST", undefined, "POD request cancelled");
  return { create, submit, accept, reply, fulfill, cancel, loading };
}

export function usePodRequests(status?: string, sectionCode?: string) {
  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  if (sectionCode) qs.set("section_code", sectionCode);
  qs.set("per_page", "50");
  return useApi<Paginated<PodRequest>>(`${INT_BASE}/pod-requests?${qs.toString()}`);
}

export function usePodRequestsByOrder(orderSectionId: string | null) {
  return useApi<PodRequest[]>(
    orderSectionId ? `${INT_BASE}/pod-requests/by-order/${orderSectionId}` : null
  );
}

export interface IntegrationSidebarSections {
  fa_sr: SidebarSection[];
  pod: SidebarSection[];
}

export interface SidebarSection {
  code: string;
  name: string;
  name_mm: string | null;
  sort_order: number;
}

export function useIntegrationSidebarSections(enabled = true) {
  // Workbench trim: Integration backend module isn't included here —
  // dashboard-shell still calls this for super admins, so always pass
  // null (no fetch -> no 404 toast). Restore the enabled ternary on merge.
  return useApi<IntegrationSidebarSections>(null);
}

export function useFaPostingLog(params?: { destination?: string; posting_profile?: string; section_code?: string }) {
  const qs = new URLSearchParams();
  if (params?.destination) qs.set("destination", params.destination);
  if (params?.posting_profile) qs.set("posting_profile", params.posting_profile);
  if (params?.section_code) qs.set("section_code", params.section_code);
  qs.set("per_page", "50");
  return useApi<Paginated<FaPostingLogEntry>>(`${INT_BASE}/fa-posting-log?${qs.toString()}`);
}

export function usePodRequestRulesAdmin() {
  return useApi<PodRequestRule[]>(`${INT_BASE}/pod-request-rules`);
}

export function usePodRequestRuleAdminMutations() {
  const { mutate, loading } = useApiMutation();
  const create = (body: Partial<PodRequestRule>) =>
    mutate<PodRequestRule>(`${INT_BASE}/pod-request-rules`, "POST", body, "Rule saved");
  const update = (id: string, body: Partial<PodRequestRule>) =>
    mutate<PodRequestRule>(`${INT_BASE}/pod-request-rules/${id}`, "PUT", body, "Rule updated");
  const remove = (id: string) =>
    mutate<void>(`${INT_BASE}/pod-request-rules/${id}`, "DELETE", undefined, "Rule deleted");
  return { create, update, remove, loading };
}

export function useFaRoutingRulesAdmin() {
  return useApi<FaRoutingRule[]>(`${INT_BASE}/fa-routing-rules`);
}

export function useFaRoutingRuleAdminMutations() {
  const { mutate, loading } = useApiMutation();
  const wrap = (body: Record<string, unknown>) => {
    const out = { ...body };
    if (typeof out.condition_section_code === "string" && !out.condition_section_code) {
      out.condition_section_code = null;
    }
    return out;
  };
  const create = (body: Record<string, unknown>) =>
    mutate<FaRoutingRule>(`${INT_BASE}/fa-routing-rules`, "POST", wrap(body), "Routing rule saved");
  const update = (id: string, body: Record<string, unknown>) =>
    mutate<FaRoutingRule>(`${INT_BASE}/fa-routing-rules/${id}`, "PUT", wrap(body), "Routing rule updated");
  const remove = (id: string) =>
    mutate<void>(`${INT_BASE}/fa-routing-rules/${id}`, "DELETE", undefined, "Routing rule deleted");
  return { create, update, remove, loading };
}

export function useVoucherTypes() {
  return useApi<VoucherType[]>(`${INT_BASE}/voucher-types`);
}

// ── ZKTeco Face Devices ──

export interface ZKTecoDevice {
  id: string;
  organization_id: string;
  name: string;
  ip_address: string | null;
  port: number;
  serial_number: string | null;
  model: string | null;
  firmware_version: string | null;
  branch_id: string | null;
  is_active: boolean;
  push_token: string | null;
  last_synced_at: string | null;
  last_sync_status: string | null;
  last_sync_error: string | null;
  last_sync_log_count: number | null;
  created_at: string;
  updated_at: string;
}

export interface ZKTecoDeviceUser {
  id: string;
  device_id: string;
  employee_id: string | null;
  device_uid: number;
  device_userid: string;
  device_name: string | null;
  device_role: number;
  last_synced_at: string | null;
  employee?: {
    id: string;
    employee_code: string;
    name_en: string | null;
    name_mm: string | null;
  } | null;
}

export interface ZKTecoProbeResult {
  ip: string;
  port: number;
  serial_number: string | null;
  model: string | null;
  firmware_version: string | null;
  platform: string | null;
}

export interface ZKTecoSyncResult {
  device: ZKTecoDevice;
  users: { users_total: number; users_upserted: number };
  attendance: { logs_total: number; inserted: number; skipped: number; unmapped: number };
}

export function useZKTecoDevices() {
  return useApi<ZKTecoDevice[]>(`${INT_BASE}/zkteco/devices`);
}

export function useZKTecoDeviceUsers(deviceId: string | null, mapped?: boolean) {
  const qs = new URLSearchParams();
  if (mapped !== undefined) qs.set("mapped", String(mapped));
  return useApi<ZKTecoDeviceUser[]>(
    deviceId ? `${INT_BASE}/zkteco/devices/${deviceId}/users?${qs.toString()}` : null
  );
}

export function useZKTecoMutations() {
  const { mutate, loading } = useApiMutation();

  const create = (body: {
    name: string;
    ip_address?: string | null;
    port?: number;
    serial_number?: string | null;
    branch_id?: string;
  }) => mutate<ZKTecoDevice>(`${INT_BASE}/zkteco/devices`, "POST", body, "Device added");

  const update = (id: string, body: Partial<ZKTecoDevice>) =>
    mutate<ZKTecoDevice>(`${INT_BASE}/zkteco/devices/${id}`, "PUT", body, "Device updated");

  const remove = (id: string) =>
    mutate<void>(`${INT_BASE}/zkteco/devices/${id}`, "DELETE", undefined, "Device removed");

  const probe = (body: { device_id?: string; ip_address?: string; port?: number }) =>
    mutate<ZKTecoProbeResult>(`${INT_BASE}/zkteco/probe`, "POST", body, "Device connected");

  const sync = (id: string) =>
    mutate<ZKTecoSyncResult>(`${INT_BASE}/zkteco/devices/${id}/sync`, "POST", undefined, "Sync complete");

  const removeDeviceUser = (deviceId: string, userId: string) =>
    mutate<void>(
      `${INT_BASE}/zkteco/devices/${deviceId}/users/${userId}`,
      "DELETE",
      undefined,
      "User removed — the device deletes it on its next poll"
    );

  const cloneTo = (id: string, targetId: string) =>
    mutate<{ queued: boolean }>(
      `${INT_BASE}/zkteco/devices/${id}/clone-to/${targetId}`,
      "POST",
      undefined,
      "Clone queued — the device will upload users/faces on its next poll"
    );

  const mapUser = (deviceId: string, body: { device_user_id: string; employee_id: string | null }) =>
    mutate<ZKTecoDeviceUser>(
      `${INT_BASE}/zkteco/devices/${deviceId}/map-user`,
      "POST",
      body,
      "User mapped"
    );

  const autoMap = (id: string) =>
    mutate<{ attempted: number; mapped: number }>(
      `${INT_BASE}/zkteco/devices/${id}/auto-map`,
      "POST",
      undefined,
      "Auto-map complete"
    );

  const generateToken = (id: string) =>
    mutate<{ push_token: string; push_url: string }>(
      `${INT_BASE}/zkteco/devices/${id}/generate-token`,
      "POST",
      undefined,
      "Push token generated"
    );

  return { create, update, remove, probe, sync, cloneTo, removeDeviceUser, mapUser, autoMap, generateToken, loading };
}

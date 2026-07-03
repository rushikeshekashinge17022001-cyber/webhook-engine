import type {
  ActionAttemptStatus,
  AuditLogEntry,
  CreateRuleInput,
  DeadLetterEntry,
  JobExecutionStatus,
  JobReplay,
  JobStatusDetail,
  JobExecutionSummary,
  Rule,
  Tenant,
} from "./types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

/**
 * Carries the API's own correlation id (from the x-correlation-id response
 * header, or the error body HttpExceptionFilter already attaches) so a
 * failure in the UI can be traced back to the exact backend request that
 * produced it — the same id shown throughout the job detail view.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH";
  tenantId?: string;
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.tenantId) {
    headers["X-Tenant-Id"] = options.tenantId;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const correlationId = res.headers.get("x-correlation-id") ?? undefined;

  if (!res.ok) {
    const errorBody: unknown = await res.json().catch(() => undefined);
    const message =
      errorBody && typeof errorBody === "object" && "message" in errorBody
        ? String((errorBody as { message: unknown }).message)
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, correlationId);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

// ---- Tenants (unscoped — bootstrapping/operator surface) ----

export function listTenants(): Promise<Tenant[]> {
  return request<Tenant[]>("/tenants");
}

export function createTenant(input: { name: string; slug: string }): Promise<Tenant> {
  return request<Tenant>("/tenants", { method: "POST", body: input });
}

// ---- Rules ----

export function listRules(tenantId: string): Promise<Rule[]> {
  return request<Rule[]>("/rules", { tenantId });
}

export function getRule(tenantId: string, id: string): Promise<Rule> {
  return request<Rule>(`/rules/${id}`, { tenantId });
}

export function createRule(tenantId: string, input: CreateRuleInput): Promise<Rule> {
  return request<Rule>("/rules", { method: "POST", tenantId, body: input });
}

export function updateRule(tenantId: string, id: string, input: Partial<CreateRuleInput & { active: boolean }>): Promise<Rule> {
  return request<Rule>(`/rules/${id}`, { method: "PATCH", tenantId, body: input });
}

// ---- Jobs ----

export function listJobs(tenantId: string, status?: JobExecutionStatus): Promise<JobExecutionSummary[]> {
  const query = status ? `?status=${status}` : "";
  return request<JobExecutionSummary[]>(`/jobs${query}`, { tenantId });
}

export function getJob(tenantId: string, id: string): Promise<JobStatusDetail> {
  return request<JobStatusDetail>(`/jobs/${id}`, { tenantId });
}

export function listJobReplays(tenantId: string, id: string): Promise<JobReplay[]> {
  return request<JobReplay[]>(`/jobs/${id}/replays`, { tenantId });
}

export function replayJob(tenantId: string, id: string, triggeredBy: string): Promise<JobStatusDetail> {
  return request<JobStatusDetail>(`/jobs/${id}/replay`, { method: "POST", tenantId, body: { triggeredBy } });
}

// ---- Dead letter ----

export function listDeadLetter(tenantId: string): Promise<DeadLetterEntry[]> {
  return request<DeadLetterEntry[]>("/dead-letter", { tenantId });
}

export function reprocessDeadLetter(tenantId: string, id: string, triggeredBy: string): Promise<unknown> {
  return request(`/dead-letter/${id}/reprocess`, { method: "POST", tenantId, body: { triggeredBy } });
}

// ---- Audit log ----

export function listAuditLog(tenantId: string): Promise<AuditLogEntry[]> {
  return request<AuditLogEntry[]>("/audit-log", { tenantId });
}

export const REPLAYABLE_JOB_STATUSES: JobExecutionStatus[] = ["failed", "dead_letter"];
export const TERMINAL_ACTION_STATUSES: ActionAttemptStatus[] = ["succeeded", "failed", "dead_letter"];

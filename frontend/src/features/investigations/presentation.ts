import type { Investigation, InvestigationReport } from "./types";

export const activeRun = (status?: string) => status === "QUEUED" || status === "RUNNING";
export const investigationKeys = {
  all: ["investigations"] as const,
  list: (invoice: string, offset: number) => ["investigations", "invoice", invoice, offset] as const,
  detail: (run: string) => ["investigations", "run", run] as const,
  events: (run: string, after: number) => ["investigations", "events", run, after] as const,
  evidence: (invoice: string, path: string) => ["investigations", "evidence", invoice, path] as const,
};
export function reportIsCurrent(run: Investigation, revision: number) {
  return run.status === "COMPLETED" && run.applicable && run.report?.source_revision === revision;
}
// A server URL is data, not navigation authority. Permit only this invoice's versioned API route.
export function safeEvidencePath(invoice: string, href: string): string | null {
  const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}";
  if (!new RegExp(`^${uuid}$`).test(invoice)) return null;
  const prefix = `/api/v1/invoices/${invoice}/evidence/`;
  if (!href.startsWith(prefix) || !new RegExp(`^${uuid}/versions/[1-9][0-9]*$`).test(href.slice(prefix.length))) return null;
  return href.slice("/api/v1".length);
}
export function reportGaps(report: InvestigationReport): string[] {
  return [...new Set([...(report.missing_evidence || []), ...(report.uncertainties || [])])];
}
export const actionLabel = (action: string) => ({
  REQUEST_CORRECTED_INVOICE: "Request a corrected invoice", REQUEST_EVIDENCE: "Request supporting evidence",
  REVIEW_DUPLICATE: "Review a possible duplicate", REVIEW_SUPPLIER: "Review supplier authorization",
  REVIEW_POLICY: "Review the applicable policy", NO_RECOMMENDATION: "No recommendation available",
}[action] || "Review the investigation with finance");
export function eventMetrics(details: Record<string, unknown>): string {
  const values: string[] = [];
  if (typeof details.tool === "string") values.push(details.tool);
  if (typeof details.latency_ms === "number" && Number.isFinite(details.latency_ms) && details.latency_ms >= 0) values.push(`${details.latency_ms} ms`);
  const usage = details.usage;
  if (usage && typeof usage === "object" && "total_tokens" in usage && typeof usage.total_tokens === "number" && Number.isFinite(usage.total_tokens) && usage.total_tokens >= 0) values.push(`${usage.total_tokens} tokens`);
  if (details.cache_hit === true) values.push("Cached tool result");
  return values.join(" · ");
}

export type RunTone = "active" | "ready" | "error" | "muted";
export type RunStatusView = { tone: RunTone; headline: string; description: string; stage: number | null };
// Mirrors the API's InvestigationView states exactly; nothing here infers progress percentages.
export function runStatusView(run: Pick<Investigation, "status" | "applicable" | "error_code">): RunStatusView {
  switch (run.status) {
    case "QUEUED":
      return run.error_code === "INVESTIGATION_RETRY_SCHEDULED"
        ? { tone: "active", headline: "Investigation retry scheduled", description: "A transient worker error interrupted this run. The worker retries it automatically within the server's attempt limit.", stage: 0 }
        : { tone: "active", headline: "Investigation queued", description: "Waiting for the investigation worker to claim this run. You can leave this page.", stage: 0 };
    case "RUNNING":
      return { tone: "active", headline: "Investigation running", description: "The worker is gathering scoped evidence. Each step is checkpointed; you can leave this page.", stage: 1 };
    case "COMPLETED":
      return run.applicable
        ? { tone: "ready", headline: "Advisory report ready", description: "Bound to the current saved revision, validation run and evidence.", stage: 2 }
        : { tone: "muted", headline: "Report no longer current", description: "The invoice changed after this report. Start a new investigation before relying on it.", stage: null };
    case "FAILED":
      return { tone: "error", headline: "Investigation failed", description: errorCodeLabel(run.error_code), stage: null };
    case "CANCELLED":
      return { tone: "muted", headline: "Investigation cancelled", description: "Cancelled by the requesting operator. No invoice data was changed.", stage: null };
    case "STALE":
      return { tone: "muted", headline: "Investigation out of date", description: "The invoice, its validation or its evidence changed after this run started. Its report is withheld.", stage: null };
    default:
      return { tone: "muted", headline: "Investigation status unknown", description: "The server returned a status this workspace does not recognize.", stage: null };
  }
}
const errorLabels: Record<string, string> = {
  INVESTIGATION_RETRIES_EXHAUSTED: "The worker could not finish after its maximum number of attempts.",
  INVESTIGATION_DEADLINE: "The run exceeded its time budget.",
  INVESTIGATION_STALE: "The invoice changed while the run was in progress.",
  MCP_UNAUTHORIZED: "The operator session that started this run is no longer authorized.",
  INVESTIGATION_INVALID_EVIDENCE_REFERENCES: "The model cited evidence that could not be verified, so the report was withheld.",
  INVESTIGATION_REPEATED_REPAIR: "The model repeated a rejected draft, so the report was withheld.",
  INVESTIGATION_REPAIR_EXHAUSTED: "The draft failed policy review after the allowed repairs, so the report was withheld.",
  INVESTIGATION_FAILED: "The worker stopped without a usable report.",
};
export const errorCodeLabel = (code: string | null | undefined) =>
  (code && errorLabels[code]) || "The worker stopped without a usable report.";
export const findingStatusLabel = (status: string) => ({
  SUPPORTED: "Supported by evidence", CONTRADICTED: "Contradicted by evidence", INSUFFICIENT: "Insufficient evidence",
}[status] || "Unclassified finding");
export const sourceKindLabel = (kind: string) => ({ PO: "Purchase order", RECEIPT: "Goods receipt", EMAIL: "Supplier email" }[kind] || "Supporting document");
// The backend citation identity: source:<uuid>:v<version>:<sha256>.
export function citationFor(report: InvestigationReport, evidenceId: string) {
  return (report.citations || []).find((c) => `source:${c.source_id}:v${c.version}:${c.content_sha256}` === evidenceId) || null;
}

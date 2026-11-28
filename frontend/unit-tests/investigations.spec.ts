import { test, expect } from "@playwright/test";
import { activeRun, actionLabel, citationFor, eventMetrics, findingStatusLabel, investigationKeys, reportGaps, reportIsCurrent, runStatusView, safeEvidencePath, sourceKindLabel } from "../src/features/investigations/presentation";
import type { Investigation, InvestigationReport } from "../src/features/investigations/types";
const id = "00000000-0000-4000-8000-000000000001";
const source = "00000000-0000-4000-8000-000000000002";
const path = `/api/v1/invoices/${id}/evidence/${source}/versions/2`;
test("evidence navigation permits only the exact invoice and versioned authenticated API", () => {
  expect(safeEvidencePath(id, path)).toBe(path.slice(7));
  for (const unsafe of ["javascript:alert(1)", `https://evil.test${path}`, `//evil.test${path}`, path + "?token=secret", path + "#x", path.replace("/2", "/0"), path.replace(`/invoices/${id}/`, `/invoices/${source}/`), path.replace("/versions/2", "/versions/../2")]) expect(safeEvidencePath(id, unsafe)).toBeNull();
  expect(safeEvidencePath(".*", path)).toBeNull();
});
test("a report requires completed, applicable and matching source revision", () => {
  const run = { status: "COMPLETED", applicable: true, report: { source_revision: 3 } } as Investigation;
  expect(reportIsCurrent(run, 3)).toBe(true);
  expect(reportIsCurrent(run, 4)).toBe(false);
  expect(reportIsCurrent({ ...run, applicable: false }, 3)).toBe(false);
  for (const status of ["STALE", "RUNNING", "FAILED", "CANCELLED", "QUEUED"] as const) expect(reportIsCurrent({ ...run, status }, 3)).toBe(false);
});
test("only active statuses poll and keys isolate invoice, run and timeline pages", () => {
  expect(activeRun("QUEUED")).toBe(true); expect(activeRun("RUNNING")).toBe(true);
  for (const status of [undefined, "COMPLETED", "FAILED", "CANCELLED", "STALE", "UNKNOWN"]) expect(activeRun(status)).toBe(false);
  expect(investigationKeys.list(id, 0)).not.toEqual(investigationKeys.list(id, 10));
  expect(investigationKeys.detail(id)).not.toEqual(investigationKeys.detail(source));
  expect(investigationKeys.events(id, 0)).not.toEqual(investigationKeys.events(id, 50));
});
test("unknown recommended actions never turn into financial instructions", () => {
  expect(actionLabel("POST_TO_LEDGER")).toBe("Review the investigation with finance");
  expect(actionLabel("REQUEST_EVIDENCE")).toBe("Request supporting evidence");
  expect(reportGaps({ missing_evidence: ["Original PO"], uncertainties: ["Original PO", "Supplier identity"] } as Investigation["report"] & {})).toEqual(["Original PO", "Supplier identity"]);
});
test("timeline metrics use only known typed telemetry and never prompt data", () => {
  expect(eventMetrics({ tool: "search_evidence", latency_ms: 123, usage: { total_tokens: 50 }, cache_hit: true, prompt: "sensitive source" })).toBe("search_evidence · 123 ms · 50 tokens · Cached tool result");
  expect(eventMetrics({ latency_ms: NaN, usage: { total_tokens: "secret" }, content: "private" })).toBe("");
});
test("run status presentation mirrors the API states without inventing progress", () => {
  const base = { applicable: true, error_code: null };
  expect(runStatusView({ ...base, status: "QUEUED" })).toMatchObject({ tone: "active", headline: "Investigation queued", stage: 0 });
  expect(runStatusView({ ...base, status: "QUEUED", error_code: "INVESTIGATION_RETRY_SCHEDULED" }).headline).toBe("Investigation retry scheduled");
  expect(runStatusView({ ...base, status: "RUNNING" })).toMatchObject({ tone: "active", stage: 1 });
  expect(runStatusView({ ...base, status: "COMPLETED" })).toMatchObject({ tone: "ready", stage: 2 });
  expect(runStatusView({ ...base, status: "COMPLETED", applicable: false })).toMatchObject({ tone: "muted", stage: null });
  expect(runStatusView({ ...base, status: "FAILED", error_code: "INVESTIGATION_DEADLINE" })).toMatchObject({ tone: "error", description: "The run exceeded its time budget.", stage: null });
  expect(runStatusView({ ...base, status: "FAILED", error_code: "SOMETHING_NEW" }).description).toBe("The worker stopped without a usable report.");
  for (const status of ["CANCELLED", "STALE"] as const) expect(runStatusView({ ...base, status })).toMatchObject({ tone: "muted", stage: null });
  expect(runStatusView({ ...base, status: "UNKNOWN" as never }).headline).toBe("Investigation status unknown");
});
test("finding labels and citations resolve only exact captured source identities", () => {
  expect(findingStatusLabel("CONTRADICTED")).toBe("Contradicted by evidence");
  expect(findingStatusLabel("APPROVED")).toBe("Unclassified finding");
  const citation = { source_id: source, version: 2, invoice_id: id, supplier_key: "acme", kind: "PO", content_sha256: "a".repeat(64), excerpt: "x", start: 0, end: 1 };
  const report = { citations: [citation] } as unknown as InvestigationReport;
  expect(citationFor(report, `source:${source}:v2:${"a".repeat(64)}`)).toBe(citation);
  expect(citationFor(report, `source:${source}:v1:${"a".repeat(64)}`)).toBeNull();
  expect(sourceKindLabel("PO")).toBe("Purchase order");
  expect(sourceKindLabel("<script>")).toBe("Supporting document");
});

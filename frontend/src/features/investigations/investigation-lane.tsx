"use client";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Detail } from "@/lib/api";
import { actionLabel, reportGaps, reportIsCurrent, runStatusView } from "./presentation";
import { useInvestigation, useInvestigations } from "./queries";

// Compact advisory status for the invoice summary strip. Shares query keys with the
// Investigation tab, so both views read the same cached server state.
export function InvestigationLane({
  invoice,
  readOnly,
  onOpen,
}: {
  invoice: Detail;
  readOnly: boolean;
  onOpen: () => void;
}) {
  return (
    <div className="decision-lane lane-ai">
      <span className="lane-tag">
        <Sparkles className="size-3.5" aria-hidden />
        AI investigation &middot; advisory
      </span>
      {readOnly ? (
        <>
          <strong>Not available in the public demo</strong>
          <p>Investigations run only in the authenticated workspace.</p>
        </>
      ) : (
        <PrivateLane key={invoice.id} invoice={invoice} onOpen={onOpen} />
      )}
    </div>
  );
}

function PrivateLane({ invoice, onOpen }: { invoice: Detail; onOpen: () => void }) {
  const list = useInvestigations(invoice.id, 0);
  const latest = list.data?.items[0];
  const detail = useInvestigation(latest?.run_id || "", invoice.revision);
  const run = detail.data?.run_id === latest?.run_id ? detail.data : latest;
  const open = (
    <Button type="button" variant="ghost" size="sm" className="lane-action" onClick={onOpen}>
      Open investigation
    </Button>
  );
  if (list.isPending) return <Skeleton className="h-10 w-full" />;
  if (list.error || !list.data)
    return (
      <>
        <strong>Status unavailable</strong>
        <p>Investigation history could not be loaded. Validation and review are unaffected.</p>
        {open}
      </>
    );
  if (!run) {
    const eligible = invoice.status === "NEEDS_REVIEW" && invoice.validated_revision === invoice.revision;
    return (
      <>
        <strong>Not investigated</strong>
        <p>
          {eligible
            ? "Gather scoped evidence and a suggested next step for the blocking checks."
            : "Available for a validated invoice that needs review."}
        </p>
        {eligible && open}
      </>
    );
  }
  const view = runStatusView(run);
  const report = run.report && reportIsCurrent(run, invoice.revision) ? run.report : null;
  const gaps = report ? reportGaps(report).length : 0;
  return (
    <>
      <strong className={`lane-status tone-${view.tone}`}>
        <span className="lane-dot" aria-hidden />
        {view.headline}
      </strong>
      {report ? (
        <p>
          Suggests: <b>{actionLabel(report.proposed_action)}</b>
          <span className="lane-meta">
            {report.findings.length} finding{report.findings.length === 1 ? "" : "s"}
            {gaps ? ` · ${gaps} evidence gap${gaps === 1 ? "" : "s"}` : ""}
            {run.mode === "gemini" ? " · Gemini" : " · Scripted mock"}
          </span>
        </p>
      ) : (
        <p>{view.description}</p>
      )}
      {open}
    </>
  );
}

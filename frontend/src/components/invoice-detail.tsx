"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  MoreHorizontal,
  Code2,
  RefreshCw,
  FileWarning,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useDesk, Badge, Notice } from "./desk";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "./ui/resizable";
import { Button } from "./ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "./ui/dropdown-menu";
import { QueryError, IconAction } from "./shared/controls";
import {
  PausedState,
  ActivitySkeleton,
  InvoiceDetailSkeleton,
  UploadProgress,
} from "./shared/loading";
import { AuditTimeline } from "./evidence/audit-timeline";
import { OriginalExtraction } from "./evidence/original-extraction";
import { ValidationResults } from "./evidence/validation-results";
import {
  useInvoice,
  useInvoiceAudit,
  useInvoiceAction,
  processingPoll,
} from "@/features/invoices/queries";
import { DocumentPreview } from "@/features/invoices/components/document-preview";
import { InvoiceEditor } from "@/features/invoices/components/invoice-editor";
import { InvestigationPanel } from "@/features/investigations/investigation-panel";
import { InvestigationLane } from "@/features/investigations/investigation-lane";
import type { Detail, Event } from "@/lib/api";
import {
  financial,
  nextStep,
  orderedIssues,
  record,
  ruleLabel,
  timestamp,
  validationGroups,
} from "@/lib/presentation";

type Tab = "review" | "original" | "activity" | "investigation";

export function InvoiceDetail() {
  const id = useSearchParams().get("id") || "";
  const { readOnly, inspect } = useDesk();
  const query = useInvoice(id);
  const audit = useInvoiceAudit(id);
  const mutation = useInvoiceAction(id);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>("review");
  if (!/^[a-f0-9-]{36}$/i.test(id))
    return (
      <Notice error>
        Choose an invoice from <Link href="/invoices/">All invoices</Link>.
      </Notice>
    );
  if (query.isPending && !query.error)
    return query.isPaused ? <PausedState /> : <InvoiceDetailSkeleton />;
  if (!query.data)
    return (
      <>
        <Button variant="ghost" asChild>
          <Link href="/invoices/">
            <ArrowLeft />
            All invoices
          </Link>
        </Button>
        <QueryError error={query.error} retry={() => query.refetch()} />
      </>
    );
  const invoice = query.data;
  const events = audit.data || [];
  const processing = ["RECEIVED", "EXTRACTING", "EXTRACTION_FAILED"].includes(
    invoice.status,
  );
  const corrected = events.some(
    (e) =>
      e.event_type === "INVOICE_CORRECTED" &&
      record(e.details).revision === invoice.revision,
  );
  const back = invoice.status === "NEEDS_REVIEW" ? "/exceptions/" : "/invoices/";
  function show(next: Tab, anchor?: string) {
    setTab(next);
    if (anchor)
      requestAnimationFrame(() =>
        document
          .getElementById(anchor)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
  }
  return (
    <>
      <div className="invoice-heading">
        <div className="invoice-heading-left">
          <Button asChild variant="outline" size="icon-sm" className="shrink-0">
            <Link
              href={back}
              aria-label={
                back === "/exceptions/"
                  ? "Back to exception queue"
                  : "Back to invoices"
              }
            >
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1>
                {invoice.current_data?.vendor_name ||
                  invoice.current_data?.invoice_number ||
                  invoice.filename}
              </h1>
              <Badge status={invoice.status} />
            </div>
            <p>
              {invoice.current_data?.vendor_name
                ? `Invoice ${invoice.current_data?.invoice_number || "number not provided"}`
                : "Awaiting extraction"}
              {" · "}Revision {invoice.revision}
              {dirty ? " · Unsaved edits" : corrected ? " · Corrected" : ""}
              {" · "}Received {timestamp(invoice.created_at)}
            </p>
          </div>
        </div>
        <div className="heading-actions">
          {invoice.current_data && (
            <div className="heading-amount">
              <span>Invoice amount</span>
              <strong>
                {financial(
                  invoice.current_data.total,
                  invoice.current_data.currency,
                )}
              </strong>
            </div>
          )}
          <IconAction
            icon={RefreshCw}
            label="Refresh invoice"
            loading={query.isFetching}
            disabled={mutation.isPending}
            onClick={() => {
              void query.refetch();
              void audit.refetch();
            }}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Invoice options"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() =>
                  inspect("Invoice technical details", {
                    invoice,
                    audit: audit.data ?? null,
                  })
                }
              >
                <Code2 className="size-4" />
                Technical details
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {query.error && (
        <QueryError error={query.error} retry={() => query.refetch()} />
      )}
      <section className="decision-strip" aria-label="Information provenance">
        <RulesLane
          invoice={invoice}
          onOpen={() => show("review", "validation-checks")}
        />
        <InvestigationLane
          invoice={invoice}
          readOnly={readOnly}
          onOpen={() => show("investigation")}
        />
        <HumanLane
          invoice={invoice}
          events={events}
          dirty={dirty}
          readOnly={readOnly}
        />
      </section>
      <ResizablePanelGroup
        orientation="horizontal"
        className="review-workspace"
      >
        <ResizablePanel
          defaultSize="44%"
          minSize="30%"
          className="source-panel"
        >
          <DocumentPreview key={id} invoice={invoice} />
        </ResizablePanel>
        <ResizableHandle
          withHandle
          aria-label="Resize document and review panels"
          className="review-resize-handle"
        />
        <ResizablePanel
          defaultSize="56%"
          minSize="35%"
          className="fields-panel"
        >
          <section className="review-pane surface">
            <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
              <div className="review-tabs">
                <TabsList variant="line" aria-label="Invoice detail">
                  <TabsTrigger value="review">Review invoice</TabsTrigger>
                  <TabsTrigger value="investigation" className="ai-tab">
                    Investigation
                  </TabsTrigger>
                  <TabsTrigger value="original">
                    Original extraction
                  </TabsTrigger>
                  <TabsTrigger value="activity">Activity history</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent
                value="review"
                forceMount
                className="m-0 data-[state=inactive]:hidden"
              >
                {processing && (
                  <section className="processing-panel">
                    <FileWarning className="size-6 text-muted-foreground" />
                    <h2>
                      {invoice.status === "EXTRACTION_FAILED"
                        ? "Extraction needs attention"
                        : invoice.status === "RECEIVED"
                          ? "Document ready for extraction"
                          : "Extraction in progress"}
                    </h2>
                    <p>
                      {invoice.status === "EXTRACTING" &&
                      processingPoll(invoice.status, invoice.updated_at)
                        ? "Checking for a completed extraction. You can leave this page safely."
                        : "Review the source document before starting a processing attempt."}
                    </p>
                    {mutation.isPending && (
                      <UploadProgress label="Processing document" />
                    )}
                    {mutation.error && <QueryError error={mutation.error} />}
                    <div className="space-y-1 text-xs text-muted-foreground">
                      {invoice.processing_attempts.map((attempt) => (
                        <p key={attempt.ordinal}>
                          Attempt {attempt.ordinal}: {attempt.status}
                          {attempt.error_code ? ` · ${attempt.error_code}` : ""}
                        </p>
                      ))}
                    </div>
                    {!readOnly && (
                      <Button
                        loading={mutation.isPending}
                        onClick={() =>
                          mutation.mutate({
                            action:
                              invoice.status === "RECEIVED"
                                ? "process"
                                : "retry",
                            revision: invoice.revision,
                          })
                        }
                      >
                        {invoice.status === "RECEIVED"
                          ? "Extract document"
                          : "Retry extraction"}
                      </Button>
                    )}
                  </section>
                )}
                {invoice.current_data && !processing && (
                  <>
                    <ValidationResults
                      rules={invoice.validations}
                      currency={invoice.current_data.currency}
                      revision={invoice.revision}
                      checked={invoice.validated_revision === invoice.revision}
                    />
                    <InvoiceEditor
                      key={id}
                      invoice={invoice}
                      refreshing={query.isFetching || !!query.error}
                      onDirty={setDirty}
                    />
                  </>
                )}
              </TabsContent>
              <TabsContent value="original" className="m-0">
                <OriginalExtraction
                  original={invoice.extracted_data}
                  current={invoice.current_data}
                />
              </TabsContent>
              <TabsContent value="investigation" className="m-0">
                <InvestigationPanel invoice={invoice} dirty={dirty} />
              </TabsContent>
              <TabsContent value="activity" className="m-0">
                {audit.isPending ? (
                  audit.isPaused ? (
                    <PausedState />
                  ) : (
                    <ActivitySkeleton />
                  )
                ) : audit.error ? (
                  <QueryError
                    error={audit.error}
                    retry={() => audit.refetch()}
                  />
                ) : (
                  <AuditTimeline events={events} />
                )}
              </TabsContent>
            </Tabs>
          </section>
        </ResizablePanel>
      </ResizablePanelGroup>
    </>
  );
}

function RulesLane({ invoice, onOpen }: { invoice: Detail; onOpen: () => void }) {
  const groups = validationGroups(invoice.validations);
  const checked = invoice.validated_revision === invoice.revision;
  const blocking = orderedIssues(
    groups.failed.filter((r) => r.severity === "BLOCKER").map((r) => r.rule_code),
  );
  let tone = "ok";
  let headline: string;
  let detail: string;
  if (!invoice.current_data) {
    tone = invoice.status === "EXTRACTION_FAILED" ? "blocked" : "pending";
    headline =
      invoice.status === "EXTRACTION_FAILED"
        ? "Extraction failed"
        : "Awaiting extraction";
    detail = "Checks run after fields are extracted from the document.";
  } else if (!checked) {
    tone = "pending";
    headline = "Revalidation required";
    detail = `Revision ${invoice.revision} has not been checked yet.`;
  } else if (blocking.length) {
    tone = "blocked";
    headline = `${blocking.length} blocking check${blocking.length === 1 ? "" : "s"}`;
    detail = "Posting is blocked until these pass on a saved revision.";
  } else if (groups.warnings) {
    tone = "warning";
    headline = `${groups.warnings} warning${groups.warnings === 1 ? "" : "s"}`;
    detail = "No check blocks posting.";
  } else {
    headline = groups.passed.length
      ? `All ${groups.passed.length} checks passed`
      : "No checks recorded";
    detail = "Passing checks do not establish authenticity or approval.";
  }
  return (
    <div className={`decision-lane lane-rules tone-${tone}`}>
      <span className="lane-tag">
        {tone === "ok" ? (
          <ShieldCheck className="size-3.5" aria-hidden />
        ) : (
          <ShieldAlert className="size-3.5" aria-hidden />
        )}
        Rule checks &middot; deterministic
      </span>
      <strong>{headline}</strong>
      {blocking.length > 0 && checked ? (
        <ul className="lane-issues">
          {blocking.slice(0, 3).map((code) => (
            <li key={code}>{ruleLabel(code)}</li>
          ))}
          {blocking.length > 3 && <li>+{blocking.length - 3} more</li>}
        </ul>
      ) : (
        <p>{detail}</p>
      )}
      {invoice.current_data && invoice.validations.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="lane-action"
          onClick={onOpen}
        >
          Review checks
        </Button>
      )}
    </div>
  );
}

function HumanLane({
  invoice,
  events,
  dirty,
  readOnly,
}: {
  invoice: Detail;
  events: Event[];
  dirty: boolean;
  readOnly: boolean;
}) {
  const current = invoice.reviews.filter((r) => r.revision === invoice.revision);
  const approval = current.find((r) => r.decision === "APPROVE");
  const rejection = current.find((r) => r.decision === "REJECT");
  const posted = events.find((e) => e.event_type === "LEDGER_POSTED");
  const step = nextStep(invoice, dirty);
  const headline =
    invoice.status === "POSTED"
      ? "Posted to ledger"
      : invoice.status === "REJECTED"
        ? "Rejected"
        : approval
          ? `Approved revision ${invoice.revision}`
          : invoice.review_required
            ? "Not approved for this revision"
            : "Approval not required";
  const by =
    invoice.status === "POSTED" && posted
      ? `by ${posted.actor}`
      : rejection && invoice.status === "REJECTED"
        ? `by ${rejection.reviewer}`
        : approval
          ? `by ${approval.reviewer}`
          : null;
  return (
    <div
      className={`decision-lane lane-human ${step.done ? "tone-done" : ""}`}
    >
      <span className="lane-tag">
        <UserCheck className="size-3.5" aria-hidden />
        Human decision
      </span>
      <strong>
        {headline}
        {by && <span className="lane-by"> {by}</span>}
      </strong>
      {readOnly ? (
        <p>Read-only view. No decisions can be recorded here.</p>
      ) : (
        <p>
          <b>Next: {step.label}.</b> {step.detail}
        </p>
      )}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpRight, Copy, Ellipsis, FileText } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/desk";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  financial,
  issueKind,
  orderedIssues,
  ruleLabel,
} from "@/lib/presentation";
import type { Invoice } from "@/lib/api";
export const invoiceHref = (row: Invoice) => `/invoices/detail/?id=${row.id}`;
// Reasons are deterministic rule results from the list API, ordered for scanning.
export function IssueChips({
  codes,
  max = 2,
}: {
  codes: readonly string[];
  max?: number;
}) {
  const ordered = orderedIssues(codes);
  if (!ordered.length)
    return (
      <span className="text-xs text-muted-foreground">
        No current exceptions
      </span>
    );
  return (
    <span className="issue-chips">
      {ordered.slice(0, max).map((code) => (
        <span key={code} className={`issue-chip ${issueKind(code)}`}>
          {ruleLabel(code)}
        </span>
      ))}
      {ordered.length > max && (
        <span
          className="issue-more"
          title={ordered.slice(max).map(ruleLabel).join(", ")}
        >
          +{ordered.length - max} more
        </span>
      )}
    </span>
  );
}
const received = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
};
const exceptionColumns: ColumnDef<Invoice>[] = [
  {
    id: "supplier",
    header: "Supplier / Invoice",
    size: 260,
    cell: ({ row }) => {
      const i = row.original;
      return (
        <div className="queue-identity">
          <Link href={invoiceHref(i)} className="invoice-link">
            {i.current_data?.vendor_name || "Supplier not extracted"}
          </Link>
          <span className="cell-secondary">
            {i.current_data?.invoice_number
              ? `Invoice ${i.current_data.invoice_number}`
              : i.filename}
          </span>
        </div>
      );
    },
  },
  {
    id: "reason",
    header: "Why it is held",
    size: 300,
    cell: ({ row }) => <IssueChips codes={row.original.issue_codes} />,
  },
  {
    id: "amount",
    header: "Amount",
    meta: { numeric: true },
    cell: ({ row }) => (
      <span className="financial-amount queue-amount">
        {financial(
          row.original.current_data?.total,
          row.original.current_data?.currency,
        )}
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <Badge status={row.original.status} />,
  },
  {
    id: "received",
    header: "Received",
    cell: ({ row }) => (
      <span className="cell-date">{received(row.original.created_at)}</span>
    ),
  },
];
export function InvoiceTable({
  items,
  loading,
  paused,
  fetching,
  previous,
  compact = false,
  filtered = false,
  readOnly = false,
  variant = "default",
}: {
  items: Invoice[];
  loading?: boolean;
  paused?: boolean;
  fetching?: boolean;
  previous?: boolean;
  compact?: boolean;
  filtered?: boolean;
  readOnly?: boolean;
  variant?: "default" | "exceptions";
}) {
  const columns = useMemo<ColumnDef<Invoice>[]>(
    () => [
      ...(variant === "exceptions"
        ? exceptionColumns
        : [
            {
              id: "invoice",
              header: "Invoice / Supplier",
              size: 280,
              cell: ({ row }: { row: { original: Invoice } }) => {
                const i = row.original;
                return (
                  <div className="invoice-identity">
                    <span className="file-avatar">
                      <FileText className="size-4" />
                    </span>
                    <div>
                      <Link href={invoiceHref(i)} className="invoice-link">
                        {i.current_data?.invoice_number || i.filename}
                      </Link>
                      <span className="cell-secondary">
                        {i.current_data?.vendor_name || "Awaiting extraction"}
                      </span>
                    </div>
                  </div>
                );
              },
            },
            {
              id: "date",
              header: "Invoice date",
              cell: ({ row }: { row: { original: Invoice } }) => (
                <span className="cell-date">
                  {row.original.current_data?.invoice_date || "Not provided"}
                </span>
              ),
            },
            {
              id: "amount",
              header: "Amount",
              meta: { numeric: true },
              cell: ({ row }: { row: { original: Invoice } }) => (
                <span className="financial-amount">
                  {financial(
                    row.original.current_data?.total,
                    row.original.current_data?.currency,
                  )}
                </span>
              ),
            },
            {
              id: "status",
              header: "Status",
              cell: ({ row }: { row: { original: Invoice } }) => (
                <Badge status={row.original.status} />
              ),
            },
            ...(!compact
              ? [
                  {
                    id: "issues",
                    header: "Exceptions",
                    cell: ({ row }: { row: { original: Invoice } }) => (
                      <IssueChips codes={row.original.issue_codes} max={1} />
                    ),
                  },
                ]
              : []),
          ]),
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        size: 48,
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${row.original.current_data?.invoice_number || row.original.filename}`}
              >
                <Ellipsis className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={invoiceHref(row.original)}>
                  <ArrowUpRight className="size-4" />
                  Open invoice
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      row.original.current_data?.invoice_number ||
                        row.original.filename,
                    );
                    toast.success("Invoice reference copied.");
                  } catch {
                    toast.error("Clipboard access is unavailable.");
                  }
                }}
              >
                <Copy className="size-4" />
                Copy invoice reference
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [compact, variant],
  );
  return (
    <DataTable
      columns={columns}
      data={items}
      loading={loading}
      paused={paused}
      fetching={fetching}
      previous={previous}
      href={invoiceHref}
      rowId={(row) => row.id}
      emptyTitle={filtered ? "No invoices match" : "No invoices here"}
      emptyDescription={
        filtered
          ? "Try another search or clear your filters."
          : readOnly
            ? "This snapshot has no records in this view."
            : "Upload an invoice to begin, or choose another view."
      }
    />
  );
}

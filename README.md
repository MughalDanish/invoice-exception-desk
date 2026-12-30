# AI Invoice Exception Desk

Catches invoice mistakes before they reach the ledger. AI reads the invoice, fixed rules check the money, and a person makes the decision.

**Built with** Python, FastAPI, PostgreSQL, Next.js, TypeScript, Gemini, LangGraph, MCP, n8n and Docker.

A personal project that uses made-up invoices only. [Read the case study](https://muhammaddanish.is-a.dev/projects/invoice-exception-desk).

## How it works

```mermaid
flowchart LR
    A["Invoice arrives<br/>upload or Gmail"] --> B["AI reads it<br/>Gemini"]
    B --> C{"Rules check<br/>the money"}
    C -->|"all pass"| F["Person posts it"]
    C -->|"problem found"| D["Held for review"]
    D -.->|"optional"| E["AI investigator<br/>gathers evidence"]
    E -.-> D
    D --> G["Person corrects<br/>and approves, or rejects"]
    G -->|"approved"| F
    F --> H["Checked again,<br/>then saved to ledger"]
```

**Example:** an invoice has a subtotal of $2,000 and tax of $300, but its total says $2,500. The total should be $2,300, so the app holds the invoice and shows both numbers. Approving it doesn't get past the problem: someone has to correct the total and run the checks again first.

The checks also catch duplicate invoices, unknown suppliers, missing fields, wrong tax and wrong line totals.

## Design decisions

**AI never approves or posts anything.** Gemini reads the document, and its answer must match a strict schema. Plain backend rules, using exact decimal maths, decide whether the numbers are right.

**The AI investigator can only read.** It has seven tools, such as looking up a supplier's policy or finding possible duplicates. None of them can change data, and each run is limited to the one invoice it was started for.

**A failed investigation can pick up where it stopped.** Investigations run in a separate worker, with jobs and checkpoints stored in PostgreSQL. Model calls, tool calls, tokens and time all have limits, and those limits survive a restart.

**Everything is checked again before posting.** An approval belongs to one exact version of an invoice, so any later edit cancels it. Posting reruns the rules inside the database transaction, and retrying it can't create a second ledger entry.

## Run the demo

You need Docker. This starts a read-only version with sample invoices, and needs no API keys:

```sh
docker compose -f infrastructure/compose.public.yml up -d --build
```

Then open http://localhost:3002.

To run the full version, where you can upload, correct and post invoices, follow the [setup guide](docs/reference.md#local-setup-with-docker). It uses mock AI by default; Gemini is optional.

## Tests

The backend tests cover the rules, simultaneous edits and posts, worker recovery, and prompt injection. The last full run with no failures was 340 tests. After the live Gemini work, a larger run had 392 passes, 4 failures and 5 database setup errors. The 4 failures passed when rerun, but the full suite hasn't been run again since. [Details](docs/day-13-progress.md).

## Limits

- It isn't deployed publicly, and it doesn't make payments or connect to accounting software.
- How accurately Gemini reads invoices hasn't been measured. The [benchmark](docs/benchmark.md) uses mock AI, so it tests the rules and workflow.
- The live AI investigator has completed an accepted run, but it still needs [wider testing](docs/investigation-verification-2026-11-19.md).

## Where things are

| Folder | What's inside |
| --- | --- |
| `backend/` | API, rules, AI investigator, database migrations and tests |
| `frontend/` | Review dashboard |
| `n8n/` | Gmail intake and Slack notifications |
| `docs/` | [Technical reference](docs/reference.md), [architecture](docs/architecture.md) and progress notes |

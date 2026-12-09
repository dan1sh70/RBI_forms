# ForexFlow — MERN Billing & Document Management Platform

A production-oriented MERN stack platform for managing customers, foreign exchange invoices, RBI/FEMA declarations, dynamic forms, and exact 4-page A4 PDF generation.

## Architecture
- `backend/`: Express.js, Mongoose, JWT (HTTP-only cookies), Argon2/bcrypt, `pdf-lib`, `fontkit`, `sharp`, Zod validation, modular services.
- `frontend/`: React + Vite + Tailwind CSS + React Router + Axios + React Hook Form + Zod + Lucide React + PDF.js (`pdfjs-dist`).

## Setup
1. Configure `backend/.env` (see `backend/.env.example`).
2. Run `npm run install:all`.
3. Start backend: `npm run dev:backend`
4. Start frontend: `npm run dev:frontend`

## Phase 1: core billing (branch `phase1-core-billing`)
- **Stock ledger** (`backend/src/models/StockLedger.js`): every issued bill, branch transfer, opening entry and reversal posts here, per branch, currency and instrument (notes, card, TC). Balances come only from the ledger. On first start, each currency's old `stockBalance` becomes an opening entry.
- **All buy and sell types**: dealing with the public, AD/FFMC, RMC, franchisee or a foreign correspondent; several currencies on one bill; commission per line; buy and sell rates per currency.
- **GST** on the value of supply from CGST Rule 32(2)(b) plus commission, at 18% (CGST + SGST, or IGST across states).
- **TCS** on sales to the public above the yearly per-PAN threshold, by purpose; rules are editable under Settings > TCS Rules.
- **Full pax KYC** with PAN, payer PAN, mobile, DOB, PIN and passport checks; Aadhaar seeding status; TCS exemption with remarks; risk category.
- **Reversal** of issued bills (admin only) with a reason, and **cancel** for drafts.
- New screen: **Currency Stock**. New API: `POST /api/invoices/preview`, `POST /api/invoices/:id/reverse`, `POST /api/invoices/:id/cancel`, `/api/stock/*`, `/api/tcs-rules`.
- Tests: `npm --prefix backend test`.

## Phase 2: RBI reports
- **RBI Reports** screen (`/reports`), built from the stock ledger and bills:
  - **FLM 1** Daily Summary and Balance Book (Annex IV layout), per instrument
  - **Registers** of purchases and sales, with the public or with ADs/FFMCs/franchisees/abroad; detail, summary by currency, or purpose-wise
  - **FLM 8** monthly consolidated statement (due to RBI via APConnect by the 10th)
  - **75% ratio** of notes sold to the public vs bought from ADs/FFMCs (RBI para 12(i)), by quarter
  - Branch-wise or consolidated (leave branch blank); Excel and PDF export of every report
- **Day-end close**: locks a branch's day (no issuing, reversing or stock moves dated that day); admin reopens with a reason. Closing stock is snapshotted.
- Reversed bills net out of FLM totals and are listed, struck through, in the registers.
- API: `/api/reports/flm1`, `/api/reports/flm8`, `/api/reports/register`, `/api/reports/sales-purchase-ratio` (add `export=xlsx|pdf`), `/api/day-close`.

## Phase 3: branches and controls
- **Branch master** (Settings > Branches) with counters per branch. Every branch code used in bills and stock must exist. On first start, branches are created for codes already in use.
- **Switch branch / counter** from the top bar. Users may switch to the branches listed for them (admins: any). Bills record the branch and counter.
- **Roles and permissions** (`backend/src/services/permissions.js`): Administrator, Branch Manager, Counter Staff, Vendor/Agent. Managers reverse bills, issue for high-risk customers and reopen days, in their own branch only. Managers see all bills of their branch.
- **Financial-year lock** (Settings > Financial Years): nothing dated in a locked year can be issued, reversed or moved; unlocking needs a reason.
- **RBI cash limits** (Settings > Cash Limits): customer cash for a journey must be below ₹50,000 (same-day bills for the PAN are added up); cash paid to a resident seller up to USD 1,000, to a foreign visitor/NRI up to USD 3,000. A payment split on the bill (cash, card, cheque, transfer); blank means all cash.
- **Risk category**: high-risk customers' bills need a manager or admin to issue; staff save them as drafts. Warnings for Nepal/Bhutan travel, missing or expired ID, and PAN not linked to Aadhaar.

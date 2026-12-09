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

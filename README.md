# HoldOnn — MERN Billing & Document Management Platform

A production-oriented MERN stack platform for managing customers, foreign exchange invoices, RBI/FEMA declarations, dynamic forms, and exact 4-page A4 PDF generation.

## Architecture
- `backend/`: Express.js, Mongoose, JWT (HTTP-only cookies), bcrypt, `pdf-lib`, `fontkit`, `sharp`, `tesseract.js`, Zod validation, modular services.
- `frontend/`: React + Vite + Tailwind CSS + React Router + Axios + React Hook Form + Zod + Lucide React + PDF.js (`pdfjs-dist`). Installable as an app (PWA).

## Setup
Needs Node.js 22 (the version CI and the Docker images use).

1. Copy `backend/.env.example` to `backend/.env` and fill it in. Never commit `.env`.
2. Run `npm run install:all`.
3. Start backend: `npm run dev:backend` (port 5081)
4. Start frontend: `npm run dev:frontend`, then open http://localhost:5180

If MongoDB is not reachable at `MONGODB_URI`, the backend starts an embedded one that keeps its data in `backend/.mongodb-data`.

Tests: `npm --prefix backend test`. Frontend build: `npm run build:frontend`. CI runs both on every push and pull request to `main`.

`docker-compose.yml` runs MongoDB, the backend and the frontend (nginx) together. Bills (PDFs) and the database are kept in volumes.

## Going live

Every push to `main` that passes the tests goes live on holdonn.com (`.github/workflows/ci.yml`, job *Deploy to holdonn.com*). The job asks Coolify to deploy and waits until the new version answers. It does nothing until these two repository secrets exist (Settings > Secrets and variables > Actions):

- `COOLIFY_WEBHOOK`: the app's *Deploy Webhook* address, from its Webhooks page in Coolify.
- `COOLIFY_TOKEN`: a Coolify API token with only the *deploy* permission.

Keep Coolify's own deploy on push off for this app, or code would go live without waiting for the tests.

## Phase 1: core billing (branch `phase1-core-billing`)
- **Stock ledger** (`backend/src/models/StockLedger.js`): every issued bill, branch transfer, opening entry and reversal posts here, per branch, currency and instrument (notes, card, TC). Balances come only from the ledger. On first start, each currency's old `stockBalance` becomes an opening entry.
- **All buy and sell types**: dealing with the public, AD/FFMC, RMC, franchisee or a foreign correspondent; several currencies on one bill; commission per line; buy and sell rates per currency.
- **GST** on the value of supply from CGST Rule 32(2)(b) plus commission, at 18% (CGST + SGST, or IGST across states).
- **TCS** on sales to the public above the yearly per-PAN threshold, by purpose; rules are editable under Settings > TCS Rules.
- **Full pax KYC** with PAN, payer PAN, mobile, DOB, PIN and passport checks; Aadhaar seeding status; TCS exemption with remarks; risk category.
- **Reversal** of issued bills (admin, or a manager in their own branch) with a reason, and **cancel** for drafts.
- New screen: **Currency Stock**. New API: `POST /api/invoices/preview`, `POST /api/invoices/:id/reverse`, `POST /api/invoices/:id/cancel`, `/api/stock/*`, `/api/tcs-rules`.

## Phase 2: RBI reports
- **RBI Reports** screen (`/reports`), built from the stock ledger and bills:
  - **FLM 1** Daily Summary and Balance Book (Annex IV layout), per instrument
  - **FLM 2 to FLM 7**: encashed TC balance, public purchase, bulk purchase, retail sales by passenger, bulk sale, surrender statement
  - **Registers** of purchases and sales, with the public or with ADs/FFMCs/franchisees/abroad; detail, summary by currency, or purpose-wise
  - **FLM 8** monthly consolidated statement (due to RBI via APConnect by the 10th), also in the new CN format, and a **quarterly CN summary**
  - **Transactions above a USD amount** you choose
  - **75% ratio** of notes sold to the public vs bought from ADs/FFMCs (RBI para 12(i)), by quarter
  - Branch-wise or consolidated (leave branch blank); Excel and PDF export of every report
- **Day-end close**: locks a branch's day (no issuing, reversing or stock moves dated that day); admin reopens with a reason. Closing stock is snapshotted.
- Reversed bills net out of FLM totals and are listed, struck through, in the registers.
- API: `/api/reports/flm` (list), `/api/reports/flm/:id`, `/api/reports/flm1`, `/api/reports/flm8`, `/api/reports/register`, `/api/reports/sales-purchase-ratio` (add `export=xlsx|pdf`), `/api/day-close`.

## Phase 3: branches and controls
- **Branch master** (Settings > Branches) with counters per branch. Every branch code used in bills and stock must exist. On first start, branches are created for codes already in use.
- **Switch branch / counter** from the top bar. Users may switch to the branches listed for them (admins: any). Bills record the branch and counter.
- **Roles and permissions** (`backend/src/services/permissions.js`): Administrator, Branch Manager, Counter Staff, Vendor/Agent. Managers reverse bills, issue for high-risk customers and reopen days, in their own branch only. Managers see all bills of their branch. Only administrators see every branch; everyone else sees the branch they are working at.
- **Financial-year lock** (Settings > Financial Years): nothing dated in a locked year can be issued, reversed or moved; unlocking needs a reason.
- **RBI cash limits** (Settings > Limits & E-invoice): customer cash for a journey must be below ₹50,000 (same-day bills for the PAN are added up); cash paid to a resident seller up to USD 1,000, to a foreign visitor/NRI up to USD 3,000. A payment split on the bill (cash, card, cheque, transfer); blank means all cash.
- **Risk category**: high-risk customers' bills need a manager or admin to issue; staff save them as drafts. Warnings for Nepal/Bhutan travel, no ID on file, and PAN not linked to Aadhaar.
- **Expired ID** (`backend/src/services/idValidity.js`): no bill can be issued on a passport or other ID that has expired by the bill date, and an expired date cannot be entered on a customer. An ID is valid up to and including its expiry date.
- **PAN and passport numbers**: a new customer's PAN must have a valid holder-type letter and must not have 0000 as its digits. Passport numbers are not checked for a format, because real ones were being refused.
- **75-day passport limit** (`checkPassport75DayLimit` in `backend/src/services/complianceService.js`): a new bill is refused when the same passport already has a bill in the last 75 days and the total with the new one reaches ₹50,000. Drafts and reversed bills count; cancelled ones do not. The first bill in the 75 days is not limited by this rule.
- **Draft editing lock**: `PUT /api/invoices/:id` is refused unless `billEditUnlocked` is on in the company's settings. It is off by default and no screen changes it yet. Drafts can still be issued or cancelled.
- **Chartered Accountant role** (`ca`), not finished: the role and `GET /api/reports/audit-gst` exist, but no screen can give a user this role yet, and the endpoint returns the sales register, not a GST summary. For GST figures use the GST & TCS reports.

## Phase 4: going beyond

- **GST e-invoice.** B2B bills (customer has a GSTIN) get an IRN, ack number and signed QR code when issued; the QR and IRN print on page 1. Reversing within 24 hours cancels the IRN; after that the bill is flagged "credit note needed". A failed IRN never blocks the bill: retry it from All Bills.
  - `EINVOICE_MODE=sandbox` (default): IRN worked out locally exactly as the IRP does, QR not signed by NIC, marked SANDBOX on the bill.
  - `EINVOICE_MODE=irp`: real NIC IRP or a GSP with the same API. Needs `IRP_BASE_URL`, `IRP_CLIENT_ID`, `IRP_CLIENT_SECRET`, `IRP_GSTIN`, `IRP_USERNAME`, `IRP_PASSWORD`, `IRP_PUBLIC_KEY_PATH`. Switch it off per company in Settings → Limits & E-invoice.
- **Scan Passport / Scan Passport Back / Scan PAN.** Three buttons on Create Bill take a photo (tablet camera or upload), in colour or black and white. OCR runs on the server with tesseract.js and two bundled models (general English, and one for passport code lines in `backend/assets/ocr`), so no image leaves the machine. Each document is read several times from differently cleaned pictures. A passport value is filled in only when its MRZ check digit matches and a second source agrees; a PAN (which has no public check digit) only when the readings agree. The back page gives the address: the PIN code and the state must fit each other, the GST state code is never filled in, and an address already on the form is not replaced without asking. Anything doubtful, or different from what the form already has, is shown in a review box and is not filled in until staff accept it.
- **LRS limit.** Each sale to a resident is converted to USD at the reference rate; the bill summary shows the PAN's use this financial year and blocks a bill that crosses the limit (USD 250,000, editable).
- **Dashboard.** Sold and bought today, 14-day chart, live stock by branch from the ledger, low-stock flags, day-close status, failed e-invoices.
- **Send bills** by email (any SMTP server: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) or WhatsApp (Meta Cloud API: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` for an approved utility template with a document header and body variables name, bill number, amount). Until set, the Send dialog lists what is missing. Every send is logged on the bill.
- Tablet layout (1024px) checked on every page; Create Bill keeps the total pinned at the bottom on tablets.

## GST, FIU-IND / CIMS and accounts reports

Three more tabs on the Reports screen (`backend/src/services/businessReports.js`), built from issued bills and the stock ledger, each with Excel, PDF and print:

- **GST & TCS**: monthly GST summary in GSTR-1 tables (4A B2B, 7 B2C by place of supply, 8 exempt Bill of Supply) with the GSTR-3B 3.1(a)/(c) figures; bill-wise GST register with GSTIN, place of supply and IRN; TCS collected register for Form 27EQ.
- **FIU-IND & CIMS**: LRS daily return (FFMCs file it on RBI CIMS themselves from 1 January 2026, nil return when empty); cash transaction report under PMLA Rule 3 (cash above Rs 10 lakh, or a PAN's month total above it, due on FINnet by the 15th); red flags for the Principal Officer (split same-day cash bills, cash just under Rs 50,000, high-risk customer, third-party payer, no PAN, reversed or late bills). STRs are due within 7 working days of concluding a deal is suspicious.
- **FINnet 2.0 upload files** (`backend/src/services/finnetExport.js`, admins only): the CTR screen's *FINnet upload file* and the red-flag list's *Prepare STR* make the zip FIU-IND's FINGate 2.0 portal takes under Bulk Data Upload, for a money changer filing as "FI/NBFC/Others". CTR = KCS1 / KCS2 + TC2; STR = KCS1 / KCS2 + GT1 + GS1 (grounds of suspicion typed in by the Principal Officer). Field names and formats follow FIU-IND's *User Manual - FINGate 2.0 - Reports* v1.6, section 12. Walk-in customers go in as non-customers with simplified KYC, which needs none of FIU's code lists. FIU REID and Principal Officer are under Settings > Company.
- **Accounts**: cash book and bank book with running balance, journal (one balanced voucher per bill), trial balance, and currency-wise profit and loss with stock at weighted average cost plus commission, less expenses, down to net profit. Expense register.
- **Cash Book and Expenses** (`/cash-book`, `/expenses`): cash in and cash out that no bill covers (opening balance, bank deposit or withdrawal, owner's money, loans, count differences) and the running costs of the business. Voucher series CI, CO and EX per financial year. Entries are never edited, only cancelled with a reason by a manager or admin, and follow day-end close and financial year locks. They feed every Accounts report (`backend/src/services/cashEntryService.js`).
- API: `GET /api/reports/business` (list), `GET /api/reports/business/:id` with `date`, `month` or `from`/`to`, `branchCode`, and `export=xlsx|pdf`.

## Back-dated bills (late entries)

For a deal that really happened on an earlier day, for example when the system was down. Off by default; an administrator turns it on in Settings > Back-dated bills, and chooses who may make them, how far back they may go (never before the current financial year) and whether they take the next number or a separate series (`INV/2026-27/L0001`).

- A reason of at least 10 characters is required. The bill is marked as a late entry and audited with the real entry time and user.
- Closed days and locked financial years stay locked, and the stock must have been there on the bill's date.
- Screen: **Back-dated Bills** (`/bills/backdated`). Rules: `backend/src/services/backdateService.js`; API: `/api/backdate/policy`, `/api/backdate/register`.

## Printed bill layout

The 4-page bill (Tax Invoice - Cash Memo, Form A2, Annexure, FEMA declaration) is drawn as vector pages in `backend/src/services/billLayout.js`, laid out like the money changer's existing printed bill. No template PDFs are needed. It adds what the paper form leaves blank: one receipt row per payment mode (cash, card, cheque, bank transfer), a tick on the chosen purpose code, the customer's earlier LRS purchases this year on the FEMA page, and the e-invoice QR for B2B bills.

- **One retail layout, Modern**, previewed under Bill Template (`/advanced/bill-template`). The old Classic layout was removed; companies saved with it print as Modern.
- **Logo and stamp** (Settings > Company): the logo prints at 50% to 200% of its normal size; the stamp has a position, a size, and a choice of first page or all pages.

## Bulk billing (Bill of Supply to other dealers)

Called "bulk" on the screens and "corporate" in the code and web addresses.

- **Banks & Parties** (`/corporate/parties`): master of FFMCs, AD Cat-I/II banks, RMCs, franchisees and foreign correspondents (code, type, GSTIN, PAN, state code, address, contact, RBI licence, bank). Typing a GSTIN fills the PAN, state code and state.
- **New Bulk Bill** (`/corporate/bills/new`): sale to or purchase from a party, several currencies (CN / card / TC), rate to 6 decimals, manual bill ref, place of supply, NEFT/RTGS or cheque reference. Stock moves through the same ledger and the bill lands in the dealer registers.
- **No GST**: inter se sale/purchase of foreign currency amongst authorised dealers is exempt (Notification 12/2017-CT(Rate), Sl. No. 27), so no tax, no TCS, no LRS and no e-invoice.
- **Printed bill**: one A4 "BANKNOTES SELL / PURCHASE MEMO" (a Bill of Supply) laid out like the memo used by AD Cat-II dealers, with the company logo watermark. Licence category, RBI location and CIN for the header and footer are set in Settings > Company.
- **Bulk Bills** (`/corporate/bills`): the All Bills list filtered to bulk bills, with issue, PDF, send and reverse.
- API: `/api/corporate-parties`; `POST /api/invoices` with `partyId` instead of `customerId`; `GET /api/invoices?billKind=bill_of_supply`.

## Licence renewal reminder

Settings > Company has the renewal date of the company's FFMC / AD licence. From 3 months before it (calendar months, Indian time) every user of that company sees a strip at the top of every screen; it turns red in the last 30 days and stays after the date until an administrator enters the new one. It can be hidden for the day, but not once the date has passed. Rules: `backend/src/services/licenceReminder.js`; API: `GET /api/licence-reminder`.

## Selling HoldOnn to several companies (superadmin portal)

Each forex company is a separate *company* (tenant). Its bills, customers, stock, branches,
users and settings are only ever visible to its own users. The superadmin portal at
`/platform` controls who has access:

- create companies (with their own Head Office branch, all currencies and an admin login),
- put them on a plan (user and branch limits), start a free trial or a paid subscription,
- renew or extend by hand (amount and payment reference are recorded), set an end date,
- suspend and re-activate a company, add users, reset passwords, change roles,
- see every superadmin action and each company's activity in the audit log,
- add organisations (agencies) inside a company, each with its own owner login, staff and logo (`/platform/organisations`). Branches can be listed and added through `/api/platform/organisations/:id/branches`; they belong to the whole company, not only the agency, and there is no screen for this yet.

When a subscription ends or a company is suspended, its users see an "Access paused"
message at sign-in and inside the app. Nothing is deleted. Trials and subscriptions close
to their end show a banner in the company's app.

On first start the data that already existed becomes the first company (code `DEFAULT`,
no end date) and a superadmin is created from `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD`
(without a password set, a random one is printed once in the server log). It must be changed
at the first sign-in.

### Sign-in security

- Anyone can change their password or sign out other devices from "My security". Passwords set
  by a superadmin are temporary: the user picks their own at first sign-in.
- "Forgot password" emails a 30-minute link. It needs the SMTP settings and `APP_URL`.
- Superadmins can turn on two-step sign-in with an authenticator app, and get ten recovery codes.
- Five wrong attempts lock an account for 15 minutes. Failed sign-ins are in the audit log.
- A superadmin can deactivate another one, reset their password or turn off their two-step sign-in.
- If no superadmin can sign in: `npm run superadmin:reset -- email@example.com` on the server.

## Public pages and search (SEO)

The public pages (`/`, `/features`, `/features/*`, `/faq`) and all their tags come from one file, `frontend/src/seo/site.js`.
To change the wording or add a page, edit that file and set its `updated` date. `npm run build` then writes
(`frontend/seo-plugin.js`) each page as ready HTML, plus `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`.

- Only describe what the app really does, and never add ratings or reviews that do not exist.
- `contactEmail` and `contactPhone` at the top of the file are blank. Fill them in to show them on the site.
- Sign-in and every app screen are served as `app.html` and marked `noindex`.
- On a device where someone has signed in before, `/` opens sign-in, not the public home page. Use a private window to see it.

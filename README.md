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

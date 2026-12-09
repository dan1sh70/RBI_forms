import crypto from 'crypto';
import fs from 'fs';
import CompanySettings from '../models/CompanySettings.js';
import { getFinancialYear } from './invoiceNumberService.js';

/**
 * GST e-invoicing (IRN + signed QR code) for B2B bills.
 *
 * EINVOICE_MODE
 *   sandbox (default) - IRN is worked out locally exactly as the IRP does (SHA-256), the QR code
 *                        carries the same fields but is not signed by NIC. Marked "SANDBOX" on the bill.
 *   irp               - calls the NIC IRP (or a GSP that exposes the same API) using the settings below.
 *   off               - never generate.
 *
 * IRP settings (only for EINVOICE_MODE=irp):
 *   IRP_BASE_URL        e.g. https://einv-apisandbox.nic.in (NIC sandbox) or your GSP's URL
 *   IRP_CLIENT_ID       API client id from the e-invoice portal / GSP
 *   IRP_CLIENT_SECRET   API client secret
 *   IRP_GSTIN           your GSTIN registered for API access
 *   IRP_USERNAME        API user created on the e-invoice portal
 *   IRP_PASSWORD        that user's password
 *   IRP_PUBLIC_KEY_PATH path to the NIC public key (.pem) used to encrypt the login request
 */
export const IRP_SETTINGS = ['IRP_BASE_URL', 'IRP_CLIENT_ID', 'IRP_CLIENT_SECRET', 'IRP_GSTIN', 'IRP_USERNAME', 'IRP_PASSWORD', 'IRP_PUBLIC_KEY_PATH'];
export const einvoiceMode = () => (process.env.EINVOICE_MODE || 'sandbox').toLowerCase();
export const missingIrpSettings = () => IRP_SETTINGS.filter((k) => !process.env[k]);

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

const ddmmyyyy = (d) => {
  const dt = new Date(d);
  const ist = new Date(dt.getTime() + 5.5 * 3600 * 1000);
  return `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}/${ist.getUTCFullYear()}`;
};
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// IRN = SHA-256 of supplier GSTIN + financial year (YYYY-YY) + document type + document number.
export const computeIrn = ({ gstin, financialYear, docType = 'INV', docNo }) =>
  crypto.createHash('sha256').update(`${gstin}${financialYear}${docType}${docNo}`.toUpperCase()).digest('hex');

/** An e-invoice is needed when e-invoicing is on and the customer gave a valid GSTIN (B2B). */
export const isEinvoiceApplicable = (invoice, company = {}) =>
  company.eInvoiceEnabled !== false &&
  einvoiceMode() !== 'off' &&
  invoice.status === 'issued' &&
  GSTIN_RE.test(String(invoice.customerSnapshot?.gstinUin || '').toUpperCase());

/** The invoice in the NIC e-invoice JSON schema (v1.1). Money changing is a service: SAC 997157. */
export const buildEinvoicePayload = (invoice, company = {}) => {
  const taxes = invoice.taxes || [];
  const amt = (name) => r2(taxes.filter((t) => new RegExp(name, 'i').test(t.name || '')).reduce((s, t) => s + Number(t.amount || 0), 0));
  const igst = amt('IGST');
  const cgst = amt('CGST');
  const sgst = amt('SGST');
  const assessable = r2(invoice.gstTaxableValue);
  const cust = invoice.customerSnapshot || {};
  const buyerGstin = String(cust.gstinUin || '').toUpperCase();
  const otherCharges = r2(Number(invoice.totalOtherCharges || 0) + Number(invoice.tcs?.amount || 0));
  const itemTotal = r2(assessable + igst + cgst + sgst);
  return {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
    DocDtls: { Typ: 'INV', No: invoice.invoiceNumber, Dt: ddmmyyyy(invoice.invoiceDate) },
    SellerDtls: {
      Gstin: company.gstinNo,
      LglNm: company.companyName,
      Addr1: String(company.address || '').slice(0, 100) || 'NA',
      Loc: company.ffmcPlace || 'NA',
      Pin: Number(String(company.address || '').match(/\b\d{6}\b/)?.[0] || 0) || undefined,
      Stcd: company.stateCode,
      Em: company.emailId || undefined
    },
    BuyerDtls: {
      Gstin: buyerGstin,
      LglNm: cust.fullName,
      Pos: buyerGstin.slice(0, 2),
      Addr1: String(cust.residentialAddress || 'NA').slice(0, 100),
      Loc: 'NA',
      Stcd: buyerGstin.slice(0, 2),
      Ph: cust.mobile || undefined,
      Em: cust.email || undefined
    },
    ItemList: [
      {
        SlNo: '1',
        PrdDesc: `Purchase or sale of foreign currency (${(invoice.items || []).map((i) => `${i.currency} ${i.peAmount}`).join(', ')})`,
        IsServc: 'Y',
        HsnCd: company.sacCode || '997157',
        Qty: 1,
        Unit: 'OTH',
        UnitPrice: assessable,
        TotAmt: assessable,
        AssAmt: assessable,
        GstRt: 18,
        IgstAmt: igst,
        CgstAmt: cgst,
        SgstAmt: sgst,
        TotItemVal: itemTotal
      }
    ],
    ValDtls: {
      AssVal: assessable,
      CgstVal: cgst,
      SgstVal: sgst,
      IgstVal: igst,
      OthChrg: otherCharges,
      RndOffAmt: r2(invoice.roundOff),
      TotInvVal: r2(invoice.totalInvoiceValue)
    }
  };
};

// The QR content the IRP signs. In sandbox mode it is the same claims in an unsigned JWT.
const sandboxQr = (payload, irn, ackDate) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const claims = {
    data: JSON.stringify({
      SellerGstin: payload.SellerDtls.Gstin,
      BuyerGstin: payload.BuyerDtls.Gstin,
      DocNo: payload.DocDtls.No,
      DocTyp: payload.DocDtls.Typ,
      DocDt: payload.DocDtls.Dt,
      TotInvVal: payload.ValDtls.TotInvVal,
      ItemCnt: payload.ItemList.length,
      MainHsnCode: payload.ItemList[0].HsnCd,
      Irn: irn,
      IrnDt: ackDate.toISOString().replace('T', ' ').slice(0, 19)
    }),
    iss: 'SANDBOX (not signed by NIC)'
  };
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
};

// ---- NIC IRP client (EINVOICE_MODE=irp) ----
const aesEcb = (key, data, decrypt = false) => {
  const c = decrypt ? crypto.createDecipheriv('aes-256-ecb', key, null) : crypto.createCipheriv('aes-256-ecb', key, null);
  return Buffer.concat([c.update(data), c.final()]);
};

let tokenCache = null; // { authToken, sek, expires }

const irpHeaders = (extra = {}) => ({
  'Content-Type': 'application/json',
  client_id: process.env.IRP_CLIENT_ID,
  client_secret: process.env.IRP_CLIENT_SECRET,
  Gstin: process.env.IRP_GSTIN,
  ...extra
});

const irpAuth = async () => {
  if (tokenCache && tokenCache.expires > Date.now() + 60000) return tokenCache;
  const appKey = crypto.randomBytes(32);
  const publicKey = fs.readFileSync(process.env.IRP_PUBLIC_KEY_PATH, 'utf8');
  const login = Buffer.from(
    JSON.stringify({ UserName: process.env.IRP_USERNAME, Password: process.env.IRP_PASSWORD, AppKey: appKey.toString('base64'), ForceRefreshAccessToken: true })
  ).toString('base64');
  const Data = crypto.publicEncrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(login)).toString('base64');
  const res = await fetch(`${process.env.IRP_BASE_URL}/eivital/v1.04/auth`, { method: 'POST', headers: irpHeaders(), body: JSON.stringify({ Data }) });
  const json = await res.json();
  if (String(json.Status) !== '1') throw new Error(`IRP login failed: ${JSON.stringify(json.ErrorDetails || json)}`);
  const sek = aesEcb(appKey, Buffer.from(json.Data.Sek, 'base64'), true);
  tokenCache = { authToken: json.Data.AuthToken, sek, expires: new Date(json.Data.TokenExpiry).getTime() || Date.now() + 3600000 };
  return tokenCache;
};

const irpCall = async (path, body) => {
  const { authToken, sek } = await irpAuth();
  const Data = aesEcb(sek, Buffer.from(JSON.stringify(body))).toString('base64');
  const res = await fetch(`${process.env.IRP_BASE_URL}${path}`, {
    method: 'POST',
    headers: irpHeaders({ user_name: process.env.IRP_USERNAME, AuthToken: authToken }),
    body: JSON.stringify({ Data })
  });
  const json = await res.json();
  if (String(json.Status) !== '1') {
    const msg = (json.ErrorDetails || []).map((e) => `${e.ErrorCode}: ${e.ErrorMessage}`).join('; ') || JSON.stringify(json);
    throw new Error(`IRP error: ${msg}`);
  }
  return JSON.parse(aesEcb(sek, Buffer.from(json.Data, 'base64'), true).toString('utf8'));
};

/**
 * Generate the IRN for an issued B2B bill and store it on the invoice (not saved here).
 * Never throws: a failure is kept on the bill so it can be retried, and the bill stays issued.
 */
export const generateEinvoice = async (invoice) => {
  const company = (await CompanySettings.findOne()) || {};
  if (!isEinvoiceApplicable(invoice, company)) {
    invoice.einvoice = { status: 'not_applicable' };
    return invoice.einvoice;
  }
  const mode = einvoiceMode();
  const payload = buildEinvoicePayload(invoice, company);
  try {
    if (mode === 'irp') {
      const missing = missingIrpSettings();
      if (missing.length) throw new Error(`E-invoice portal not configured. Set: ${missing.join(', ')}`);
      const r = await irpCall('/eicore/v1.03/Invoice', payload);
      invoice.einvoice = { status: 'generated', mode, irn: r.Irn, ackNo: String(r.AckNo), ackDate: new Date(r.AckDt), signedQrCode: r.SignedQRCode, error: '' };
    } else {
      const ackDate = new Date();
      const irn = computeIrn({ gstin: company.gstinNo, financialYear: invoice.financialYear || getFinancialYear(invoice.invoiceDate), docType: 'INV', docNo: invoice.invoiceNumber });
      const ackNo = `1${String(Date.now()).slice(-11)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
      invoice.einvoice = { status: 'generated', mode: 'sandbox', irn, ackNo, ackDate, signedQrCode: sandboxQr(payload, irn, ackDate), error: '' };
    }
  } catch (err) {
    invoice.einvoice = { status: 'failed', mode, error: err.message };
  }
  return invoice.einvoice;
};

/** Cancel the IRN when a bill is reversed. The IRP only allows this within 24 hours. */
export const cancelEinvoice = async (invoice, reason) => {
  const e = invoice.einvoice || {};
  if (e.status !== 'generated') return e;
  if (!e.ackDate || Date.now() - new Date(e.ackDate).getTime() > CANCEL_WINDOW_MS) {
    invoice.einvoice.status = 'cancel_window_passed';
    invoice.einvoice.error = 'More than 24 hours since the IRN: issue a GST credit note for this reversal.';
    return invoice.einvoice;
  }
  try {
    if (e.mode === 'irp') {
      // CnlRsn: 1 duplicate, 2 data entry mistake, 3 order cancelled, 4 other
      await irpCall('/eicore/v1.03/Invoice/Cancel', { Irn: e.irn, CnlRsn: '4', CnlRem: String(reason).slice(0, 100) });
    }
    invoice.einvoice.status = 'cancelled';
    invoice.einvoice.cancelledAt = new Date();
    invoice.einvoice.cancelReason = reason;
  } catch (err) {
    invoice.einvoice.error = `Cancel failed: ${err.message}`;
  }
  return invoice.einvoice;
};

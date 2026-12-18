import nodemailer from 'nodemailer';
import { AppError } from '../utils/AppError.js';

/**
 * Send a bill's PDF to the customer.
 *
 * Email (any SMTP server: Gmail/Google Workspace, Zoho, Microsoft 365, Amazon SES, ...)
 *   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS, SMTP_FROM ("Name <bills@yourdomain>")
 *   SMTP_SECURE=true for port 465 (optional)
 *
 * WhatsApp (Meta WhatsApp Business Cloud API)
 *   WHATSAPP_TOKEN            permanent system-user access token
 *   WHATSAPP_PHONE_NUMBER_ID  the sending number's id from WhatsApp Manager
 *   WHATSAPP_TEMPLATE_NAME    an approved "utility" template with a DOCUMENT header and 3 body
 *                             variables: {{1}} customer name, {{2}} bill number, {{3}} amount
 *   WHATSAPP_TEMPLATE_LANG    template language code (default en)
 *   WHATSAPP_API_VERSION      Graph API version (default v23.0)
 */
export const EMAIL_SETTINGS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
export const WHATSAPP_SETTINGS = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_NAME'];

const missing = (keys) => keys.filter((k) => !process.env[k]);
export const deliveryStatus = () => ({
  email: { configured: missing(EMAIL_SETTINGS).length === 0, missing: missing(EMAIL_SETTINGS) },
  whatsapp: { configured: missing(WHATSAPP_SETTINGS).length === 0, missing: missing(WHATSAPP_SETTINGS) }
});

const notConfigured = (channel, keys) =>
  new AppError(`${channel} is not set up yet. Ask your administrator to add these settings to the server's .env file: ${keys.join(', ')}`, 503, { missingSettings: keys });

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Indian mobiles without a country code get +91. WhatsApp wants digits only.
export const normaliseMobile = (m) => {
  const d = String(m || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`;
  return d;
};

let transporter = null;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      secure: process.env.SMTP_SECURE === 'true' || Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return transporter;
};

/** A plain message from HoldOnn itself, such as a password link. */
export const sendSystemEmail = async ({ to, subject, text }) => {
  const keys = missing(EMAIL_SETTINGS);
  if (keys.length) throw notConfigured('Email', keys);
  await getTransporter().sendMail({ from: process.env.SMTP_FROM, to, subject, text });
};

export const sendInvoiceEmail = async ({ invoice, company, to, pdfBytes, fileName }) => {
  const keys = missing(EMAIL_SETTINGS);
  if (keys.length) throw notConfigured('Email', keys);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to || '')) throw new AppError('Enter a valid email address', 400);
  const name = invoice.customerSnapshot?.fullName || 'Customer';
  const info = await getTransporter().sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: `Your ${invoice.transactionType === 'Purchase' ? 'purchase' : 'forex'} bill ${invoice.invoiceNumber} from ${company.companyName}`,
    text: [
      `Dear ${name},`,
      '',
      `Thank you for your business. Your bill ${invoice.invoiceNumber} for ${inr(invoice.totalInvoiceValue)} is attached as a PDF.`,
      '',
      `${company.companyName}`,
      `${company.address || ''}`,
      `${company.contactNo || ''}`,
      `RBI licence ${company.rbiLicenseNo || ''} · GSTIN ${company.gstinNo || ''}`
    ].join('\n'),
    attachments: [{ filename: fileName, content: Buffer.from(pdfBytes), contentType: 'application/pdf' }]
  });
  return { providerId: info.messageId };
};

export const sendInvoiceWhatsApp = async ({ invoice, to, pdfBytes, fileName }) => {
  const keys = missing(WHATSAPP_SETTINGS);
  if (keys.length) throw notConfigured('WhatsApp', keys);
  const number = normaliseMobile(to);
  if (number.length < 11 || number.length > 15) throw new AppError('Enter a valid mobile number with country code', 400);
  const base = `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v23.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;
  const auth = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };

  // 1. Upload the PDF to get a media id
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([Buffer.from(pdfBytes)], { type: 'application/pdf' }), fileName);
  const up = await fetch(`${base}/media`, { method: 'POST', headers: auth, body: form });
  const upJson = await up.json();
  if (!up.ok || !upJson.id) throw new AppError(`WhatsApp upload failed: ${upJson.error?.message || up.status}`, 502);

  // 2. Send the approved template with the PDF as its header
  const body = {
    messaging_product: 'whatsapp',
    to: number,
    type: 'template',
    template: {
      name: process.env.WHATSAPP_TEMPLATE_NAME,
      language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
      components: [
        { type: 'header', parameters: [{ type: 'document', document: { id: upJson.id, filename: fileName } }] },
        {
          type: 'body',
          parameters: [
            { type: 'text', text: invoice.customerSnapshot?.fullName || 'Customer' },
            { type: 'text', text: invoice.invoiceNumber },
            { type: 'text', text: inr(invoice.totalInvoiceValue) }
          ]
        }
      ]
    }
  };
  const res = await fetch(`${base}/messages`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new AppError(`WhatsApp send failed: ${json.error?.message || res.status}`, 502);
  return { providerId: json.messages?.[0]?.id || '' };
};

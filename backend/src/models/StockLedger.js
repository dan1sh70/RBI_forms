import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

// Every movement of foreign currency stock. Balances are always derived from this ledger.
export const STOCK_CATEGORIES = [
  'opening', // opening stock / adjustment entered by an admin
  'purchase_public',
  'purchase_ad_ffmc',
  'purchase_rmc',
  'purchase_franchisee',
  'import', // bought from a foreign correspondent
  'transfer_in',
  'sale_public',
  'sale_ad_ffmc',
  'sale_rmc',
  'sale_franchisee',
  'export', // sold to a foreign correspondent
  'transfer_out',
  'reversal'
];

const stockLedgerSchema = new mongoose.Schema(
  {
    branchCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    currencyCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    instrument: { type: String, enum: ['CN', 'CARD', 'TC'], default: 'CN', index: true },
    entryDate: { type: Date, required: true, index: true },
    category: { type: String, enum: STOCK_CATEGORIES, required: true },
    qtyIn: { type: Number, default: 0, min: 0 },
    qtyOut: { type: Number, default: 0, min: 0 },
    rate: { type: Number, default: 0 },
    inrValue: { type: Number, default: 0 },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', index: true },
    transferId: { type: String, index: true },
    narration: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

stockLedgerSchema.index({ branchCode: 1, currencyCode: 1, instrument: 1, entryDate: 1 });

stockLedgerSchema.plugin(tenantPlugin);

export default mongoose.model('StockLedger', stockLedgerSchema);

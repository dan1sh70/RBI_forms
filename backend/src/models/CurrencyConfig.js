import mongoose from 'mongoose';
import tenantPlugin from '../tenancy/tenantPlugin.js';

const currencyConfigSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true, match: [/^[A-Z]{3}$/, 'Currency code must be 3 letters'] },
    name: { type: String, required: true, trim: true },
    symbol: { type: String, default: '' },
    decimals: { type: Number, default: 2, min: 0, max: 4 }, // ISO 4217 minor units
    exchangeRate: { type: Number, default: 0, min: 0 }, // reference (RBI/FBIL) rate; 0 until an admin sets it
    buyRate: { type: Number, default: 0, min: 0 }, // what we pay the customer
    sellRate: { type: Number, default: 0, min: 0 }, // what the customer pays us
    per: { type: Number, default: 1, min: 1 }, // e.g. 100 for JPY
    rateDate: { type: Date, default: Date.now },
    // Cached total across branches and instruments; the stock ledger is the source of truth.
    stockBalance: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 2000, min: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

currencyConfigSchema.index({ tenantId: 1, code: 1 }, { unique: true });
currencyConfigSchema.plugin(tenantPlugin);

export default mongoose.model('CurrencyConfig', currencyConfigSchema);

import mongoose from 'mongoose';

const currencyConfigSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    symbol: { type: String, default: '' },
    exchangeRate: { type: Number, required: true, min: 0 }, // reference (RBI/FBIL) rate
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

export default mongoose.model('CurrencyConfig', currencyConfigSchema);

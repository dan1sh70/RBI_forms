import mongoose from 'mongoose';

const currencyConfigSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    symbol: { type: String, default: '' },
    exchangeRate: { type: Number, required: true, min: 0 },
    rateDate: { type: Date, default: Date.now },
    stockBalance: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 2000, min: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('CurrencyConfig', currencyConfigSchema);

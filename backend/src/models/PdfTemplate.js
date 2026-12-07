import mongoose from 'mongoose';

const pdfTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    version: { type: String, default: '1.0' },
    pageCount: { type: Number, default: 4 },
    templatePath: { type: String, required: true },
    coordinateConfig: { type: mongoose.Schema.Types.Mixed, required: true },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('PdfTemplate', pdfTemplateSchema);

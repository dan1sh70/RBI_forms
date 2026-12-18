import mongoose from 'mongoose';

// Keys the server makes for itself. Never sent to any screen.
const systemSecretSchema = new mongoose.Schema({ name: { type: String, unique: true, required: true }, value: { type: String, required: true } }, { timestamps: true });

export default mongoose.model('SystemSecret', systemSecretSchema);

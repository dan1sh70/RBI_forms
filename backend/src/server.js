import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { connectDB } from './config/db.js';
import { seedDefaults } from './config/seed.js';
import authRoutes from './routes/authRoutes.js';
import apiRoutes from './routes/apiRoutes.js';
import backdateRoutes from './routes/backdateRoutes.js';
import billTemplateRoutes from './routes/billTemplateRoutes.js';
import platformRoutes from './routes/platformRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { initTokenSecret } from './services/tokenService.js';

const app = express();
// Behind nginx every request seems to come from nginx. Trusting proxies on private addresses
// (Docker, same machine) gives each visitor's real address; a visitor can't fake it.
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal');
// 5081 rather than 5000: macOS uses port 5000 for AirPlay, and other dev projects often take it.
const PORT = process.env.PORT || 5081;

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (process.env.CLIENT_URL || 'http://localhost:5180,http://localhost:5182').split(',').map((o) => o.trim()),
    credentials: true
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(morgan('dev'));

app.use('/api', apiLimiter);

// startedAt changes when a new version starts: the deploy step in CI waits for that.
const startedAt = new Date().toISOString();
app.get('/api/health', (req, res) => {
  res.json({ success: true, status: 'ok', startedAt, timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/platform', platformRoutes);
app.use('/api/backdate', backdateRoutes);
app.use('/api/bill-templates', billTemplateRoutes);
app.use('/api', apiRoutes);
app.use(errorHandler);

const start = async () => {
  await connectDB();
  await initTokenSecret();
  await seedDefaults();
  app.listen(PORT, () => {
    console.log(`HoldOnn Backend running on http://localhost:${PORT}`);
  });
};

start();

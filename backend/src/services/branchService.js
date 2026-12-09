import Branch from '../models/Branch.js';
import { AppError } from '../utils/AppError.js';

// Once any branch is set up, every branch code used must be a known, active branch.
export const assertBranchExists = async (code) => {
  const c = String(code || '').toUpperCase();
  if (!c) throw new AppError('Branch is required', 400);
  if ((await Branch.estimatedDocumentCount()) === 0) return;
  const b = await Branch.findOne({ code: c });
  if (!b) throw new AppError(`Unknown branch ${c}. Add it under Settings > Branches first.`, 400);
  if (!b.isActive) throw new AppError(`Branch ${c} is inactive`, 400);
};

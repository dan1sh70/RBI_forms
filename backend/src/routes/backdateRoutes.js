import { Router } from 'express';
import { protect, companyUsersOnly } from '../middleware/auth.js';
import { backdatePolicy, lateEntryRegister } from '../controllers/backdateController.js';

// Back-dated bills (late entries). Making one goes through POST /api/invoices with a `backdate` block.
const router = Router();
router.use(protect, companyUsersOnly);
router.get('/policy', backdatePolicy);
router.get('/register', lateEntryRegister);

export default router;

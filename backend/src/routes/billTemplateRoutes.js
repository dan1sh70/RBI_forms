import { Router } from 'express';
import { protect, companyUsersOnly } from '../middleware/auth.js';
import { listBillTemplates, previewBillTemplate } from '../controllers/billTemplateController.js';

// Bill templates (Advanced, Bill template). The choice itself is saved with PUT /api/settings/company.
const router = Router();
router.use(protect, companyUsersOnly);
router.get('/', listBillTemplates);
router.get('/:kind/:id/preview', previewBillTemplate);

export default router;

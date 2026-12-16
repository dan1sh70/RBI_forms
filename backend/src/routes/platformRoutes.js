import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import {
  overview,
  listTenants,
  getTenant,
  createTenant,
  updateTenant,
  suspendTenant,
  activateTenant,
  updateSubscription,
  createTenantUser,
  updateTenantUser,
  listPlans,
  upsertPlan,
  listPlatformAudit,
  listSuperadmins,
  createSuperadmin
} from '../controllers/platformController.js';

// The superadmin portal: companies, subscriptions, plans and the platform audit log.
const router = Router();
router.use(protect, authorize('superadmin'));

router.get('/overview', overview);
router.get('/tenants', listTenants);
router.post('/tenants', createTenant);
router.get('/tenants/:id', getTenant);
router.put('/tenants/:id', updateTenant);
router.post('/tenants/:id/suspend', suspendTenant);
router.post('/tenants/:id/activate', activateTenant);
router.post('/tenants/:id/subscription', updateSubscription);
router.post('/tenants/:id/users', createTenantUser);
router.put('/tenants/:id/users/:userId', updateTenantUser);
router.get('/plans', listPlans);
router.post('/plans', upsertPlan);
router.put('/plans/:id', upsertPlan);
router.get('/audit-logs', listPlatformAudit);
router.get('/superadmins', listSuperadmins);
router.post('/superadmins', createSuperadmin);

export default router;

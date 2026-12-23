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
  createSuperadmin,
  updateSuperadmin
} from '../controllers/platformController.js';
import {
  listOrganisations,
  createOrganisation,
  updateOrganisation,
  listOrganisationEmployees,
  createOrganisationEmployee,
  listOrganisationBranches,
  createOrganisationBranch
} from '../controllers/organisationController.js';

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
router.get('/organisations', listOrganisations);
router.post('/organisations', createOrganisation);
router.put('/organisations/:id', updateOrganisation);
router.get('/organisations/:id/employees', listOrganisationEmployees);
router.post('/organisations/:id/employees', createOrganisationEmployee);
router.get('/organisations/:id/branches', listOrganisationBranches);
router.post('/organisations/:id/branches', createOrganisationBranch);
router.get('/plans', listPlans);
router.post('/plans', upsertPlan);
router.put('/plans/:id', upsertPlan);
router.get('/audit-logs', listPlatformAudit);
router.get('/superadmins', listSuperadmins);
router.post('/superadmins', createSuperadmin);
router.put('/superadmins/:id', updateSuperadmin);

export default router;

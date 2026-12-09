import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/access.js';
import { calculationsPage, switchCalculations } from '../controllers/calculations.controller.js';

const router = Router();
const masterOnly = [requireAuth, requireRole('MASTER')];

router.get('/settings/calculations', ...masterOnly, calculationsPage);
router.post('/settings/calculations/switch', ...masterOnly, switchCalculations);

export default router;

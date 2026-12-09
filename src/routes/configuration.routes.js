import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/access.js';
import {
  addOption,
  configurationPage,
  editOption,
  removeOption,
  replaceOption,
  reorderOption,
  toggleOption
} from '../controllers/configuration.controller.js';

const router = Router();
const masterOnly = [requireAuth, requireRole('MASTER')];

router.get('/settings/configuration', ...masterOnly, configurationPage);
router.post('/settings/configuration/:listKey/options', ...masterOnly, addOption);
router.post('/settings/configuration/:listKey/options/:optionId/update', ...masterOnly, editOption);
router.post('/settings/configuration/:listKey/options/:optionId/active', ...masterOnly, toggleOption);
router.post('/settings/configuration/:listKey/options/:optionId/move', ...masterOnly, reorderOption);
router.post('/settings/configuration/:listKey/options/:optionId/delete', ...masterOnly, removeOption);
router.post('/settings/configuration/:listKey/options/:optionId/replace', ...masterOnly, replaceOption);

export default router;

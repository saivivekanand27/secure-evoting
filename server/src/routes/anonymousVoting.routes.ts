import { Router } from 'express';
import { cast } from '../controllers/anonymousVoting.controller.js';

const router = Router();
router.post('/', cast);

export default router;

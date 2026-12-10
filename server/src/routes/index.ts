import { Router } from 'express';
import authRoutes from './auth.routes.js';
import voterRoutes from './voter.routes.js';
import adminRoutes from './admin.routes.js';
import healthRoutes from './health.routes.js';
import adminElectionRoutes from './adminElection.routes.js';
import adminCandidateRoutes from './adminCandidate.routes.js';
import adminEligibilityRoutes from './adminEligibility.routes.js';
import voterElectionRoutes from './voterElection.routes.js';
import candidatePhotoRoutes from './candidatePhoto.routes.js';
import faceRoutes from './face.routes.js';
import securityRoutes from './security.routes.js';
import adminSecurityRoutes from './adminSecurity.routes.js';
import votingRoutes from './voting.routes.js';
import blockchainStatusRoutes from './blockchainStatus.routes.js';

const router = Router();

router.use('/api/auth', authRoutes);
router.use('/api/voter', voterRoutes);
router.use('/api/admin', adminRoutes);
router.use('/api/health', healthRoutes);
router.use('/api/admin/elections', adminElectionRoutes);
router.use('/api/admin/elections', adminCandidateRoutes);
router.use('/api/admin/elections', adminEligibilityRoutes);
router.use('/api/voter', voterElectionRoutes);
router.use(candidatePhotoRoutes);
router.use('/api/face', faceRoutes);
router.use('/api/security', securityRoutes);
router.use('/api/admin', adminSecurityRoutes);
router.use('/api/voting', votingRoutes);
router.use('/api/admin/blockchain', blockchainStatusRoutes);

export default router;

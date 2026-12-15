import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui/Spinner';
import { PublicLayout } from '@/layouts/PublicLayout';
import { VoterLayout } from '@/layouts/VoterLayout';
import { AdminLayout } from '@/layouts/AdminLayout';
import { ProtectedRoute } from './ProtectedRoute';

const Landing = lazy(() => import('@/pages/Landing'));
const Register = lazy(() => import('@/pages/voter/Register'));
const VoterLogin = lazy(() => import('@/pages/voter/Login'));
const VoterDashboard = lazy(() => import('@/pages/voter/Dashboard'));
const AdminLogin = lazy(() => import('@/pages/admin/Login'));
const AdminDashboard = lazy(() => import('@/pages/admin/Dashboard'));
const NotFound = lazy(() => import('@/pages/NotFound'));
const ElectionsAdmin = lazy(() => import('@/pages/admin/Elections'));
const ElectionForm = lazy(() => import('@/pages/admin/ElectionForm'));
const ElectionDetailAdmin = lazy(() => import('@/pages/admin/ElectionDetail'));
const AdminVoters = lazy(() => import('@/pages/admin/Voters'));
const AdminAudit = lazy(() => import('@/pages/admin/AuditLog'));
const ElectionsVoter = lazy(() => import('@/pages/voter/Elections'));
const ElectionDetailVoter = lazy(() => import('@/pages/voter/ElectionDetail'));
const FaceEnroll = lazy(() => import('@/pages/voter/FaceEnroll'));
const FaceVerify = lazy(() => import('@/pages/voter/FaceVerify'));
const FaceSecurity = lazy(() => import('@/pages/voter/FaceSecurity'));
const FaceAttempts = lazy(() => import('@/pages/admin/FaceAttempts'));
const Authentication = lazy(() => import('@/pages/voter/Authentication'));
const AdminSecurity = lazy(() => import('@/pages/admin/Security'));
const Vote = lazy(() => import('@/pages/voter/Vote'));
const Receipts = lazy(() => import('@/pages/voter/Receipts'));
const VoterResults = lazy(() => import('@/pages/voter/Results'));
const VerifyReceipt = lazy(() => import('@/pages/VerifyReceipt'));

function PageLoader() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center">
      <Spinner size="lg" label="Loading page" />
    </div>
  );
}

function GuestRoute({ children, redirectTo }: { children: React.ReactNode; redirectTo: string }) {
  const { isAuthenticated, user, isLoading } = useAuth();

  if (isLoading) return <PageLoader />;

  if (isAuthenticated && user) {
    const dashboard = user.role === 'ADMIN' ? '/admin/dashboard' : '/voter/dashboard';
    return <Navigate to={redirectTo || dashboard} replace />;
  }

  return <>{children}</>;
}

export function AppRouter() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/verify-receipt" element={<VerifyReceipt />} />
          <Route path="/verify-receipt/:ballotReference" element={<VerifyReceipt />} />
          <Route
            path="/voter/register"
            element={
              <GuestRoute redirectTo="/voter/authentication">
                <Register />
              </GuestRoute>
            }
          />
          <Route
            path="/voter/login"
            element={
              <GuestRoute redirectTo="/voter/authentication">
                <VoterLogin />
              </GuestRoute>
            }
          />
          <Route
            path="/admin/login"
            element={
              <GuestRoute redirectTo="/admin/dashboard">
                <AdminLogin />
              </GuestRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Voter protected routes */}
        <Route element={<ProtectedRoute allowedRoles={['VOTER']} />}>
          <Route element={<VoterLayout />}>
            <Route path="/voter/dashboard" element={<VoterDashboard />} />
            <Route path="/voter/elections" element={<ElectionsVoter />} />
            <Route path="/voter/elections/:id" element={<ElectionDetailVoter />} />
            <Route path="/voter/elections/:id/vote" element={<Vote />} />
            <Route path="/voter/elections/:id/results" element={<VoterResults />} />
            <Route path="/voter/receipts" element={<Receipts />} />
            <Route path="/voter/face/enroll" element={<FaceEnroll />} />
            <Route path="/voter/face/verify" element={<FaceVerify />} />
            <Route path="/voter/security" element={<FaceSecurity />} />
            <Route path="/voter/authentication" element={<Authentication />} />
          </Route>
        </Route>

        {/* Admin protected routes */}
        <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="/admin/elections" element={<ElectionsAdmin />} />
            <Route path="/admin/elections/create" element={<ElectionForm />} />
            <Route path="/admin/elections/:id" element={<ElectionDetailAdmin />} />
            <Route path="/admin/elections/:id/edit" element={<ElectionForm />} />
            <Route path="/admin/voters" element={<AdminVoters />} />
            <Route path="/admin/audit" element={<AdminAudit />} />
            <Route path="/admin/face-attempts" element={<FaceAttempts />} />
            <Route path="/admin/security" element={<AdminSecurity />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}

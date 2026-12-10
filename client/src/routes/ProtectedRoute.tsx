import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui/Spinner';

interface ProtectedRouteProps {
  allowedRoles: Array<'VOTER' | 'ADMIN'>;
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner size="lg" label="Checking authentication" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    const loginPath = allowedRoles.includes('ADMIN') ? '/admin/login' : '/voter/login';
    return <Navigate to={loginPath} state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const dashboard = user.role === 'ADMIN' ? '/admin/dashboard' : '/voter/dashboard';
    return <Navigate to={dashboard} replace />;
  }

  return <Outlet />;
}

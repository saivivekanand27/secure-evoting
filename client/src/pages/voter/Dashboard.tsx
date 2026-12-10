import { useState, useEffect } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/context/AuthContext';
import api from '@/services/api';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { useQuery } from '@tanstack/react-query';
import { phase2Api } from '@/services/phase2';
import { faceApi } from '@/services/face';
import { authPhase4Api } from '@/services/authPhase4';

interface VoterProfile {
  id: string;
  fullName: string;
  voterId: string;
  email: string;
  status: string;
  createdAt: string;
}

export default function VoterDashboard() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const [profile, setProfile] = useState<VoterProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const electionsQuery = useQuery({ queryKey: ['voter-elections-dashboard'], queryFn: phase2Api.voterElections.list });
  const faceQuery = useQuery({ queryKey: ['face-status'], queryFn: faceApi.status });
  const assuranceQuery = useQuery({ queryKey: ['assurance'], queryFn: authPhase4Api.assurance });

  useEffect(() => {
    async function fetchProfile() {
      try {
        const { data: res } = await api.get('/api/voter/dashboard-summary');
        if (res.success) setProfile(res.data as VoterProfile);
      } catch {
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    }
    fetchProfile();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner size="lg" label="Loading dashboard" />
      </div>
    );
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  if (!profile) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Welcome back, {user?.fullName ?? profile.fullName}</h1>
        <p className="text-sm text-slate-500 mt-1">Your voter dashboard</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card padding="lg">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">Profile Information</h2>
          <dl className="space-y-4">
            <div>
              <dt className="text-xs text-slate-400">Full Name</dt>
              <dd className="text-sm font-medium text-slate-900">{profile.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Voter ID</dt>
              <dd className="text-sm font-mono font-medium text-primary-700 bg-primary-50 inline-block px-2 py-0.5 rounded">{profile.voterId}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Email</dt>
              <dd className="text-sm text-slate-900">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Status</dt>
              <dd><Badge variant={profile.status === 'ACTIVE' ? 'success' : 'danger'} dot>{profile.status}</Badge></dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Member Since</dt>
              <dd className="text-sm text-slate-900">{new Date(profile.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</dd>
            </div>
          </dl>
        </Card>

        <Card padding="lg">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">Account Security</h2>
          <div className="space-y-3">
            <div className="flex items-center gap-3 p-3 bg-accent-50 rounded-lg">
              <div className="w-8 h-8 rounded-full bg-accent-100 flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent-600"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
              <div><p className="text-sm font-medium text-accent-800">Password Authentication</p><p className="text-xs text-accent-600">Active</p></div>
            </div>
            {faceQuery.isLoading && <p className="text-sm text-slate-500">Loading face security status...</p>}
            {faceQuery.isError && <p className="text-sm text-red-600">Face security status is unavailable.</p>}
            {faceQuery.data && <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg"><div><p className="text-sm font-medium text-slate-800">Face Recognition</p><p className="text-xs text-slate-500">{faceQuery.data.enrolled ? 'Registered' : 'Not registered'}{faceQuery.data.verification.valid && faceQuery.data.verification.expiresAt ? ` · Verified until ${new Date(faceQuery.data.verification.expiresAt).toLocaleTimeString()}` : ''}</p></div></div>}
            {assuranceQuery.data && (
              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-semibold text-slate-800">Authentication Checklist</p>
                <p className="text-xs text-slate-600">Password: {assuranceQuery.data.passwordVerified ? 'Verified' : 'Required'}</p>
                <p className="text-xs text-slate-600">Face: {assuranceQuery.data.faceStatus === 'VERIFIED' ? 'Verified' : 'Required'}</p>
                <p className="text-xs text-slate-600">OTP: {assuranceQuery.data.otpStatus === 'VERIFIED' ? 'Verified' : 'Required'}</p>
                <p className="text-xs text-slate-600">Grant: {assuranceQuery.data.grantValid ? `Valid until ${new Date(assuranceQuery.data.grantExpiresAt!).toLocaleTimeString()}` : 'Not active'}</p>
                <a href="/voter/authentication" className="inline-block text-sm font-medium text-primary-700 hover:underline">Open authentication</a>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card padding="lg">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Eligible Elections</h2><a href="/voter/elections" className="text-sm font-medium text-primary-700 hover:underline">View all</a></div>
        {electionsQuery.isLoading && <p className="text-sm text-slate-500">Loading elections...</p>}
        {electionsQuery.isError && <Alert variant="error">Failed to load elections</Alert>}
        {!electionsQuery.isLoading && !electionsQuery.isError && (electionsQuery.data?.length ?? 0) === 0 && <p className="text-sm text-slate-500">No eligible elections are currently available.</p>}
        {!electionsQuery.isLoading && (electionsQuery.data?.length ?? 0) > 0 && <div className="grid gap-3 md:grid-cols-2">{electionsQuery.data?.slice(0, 4).map((election) => <a key={election.id} href={`/voter/elections/${election.id}`} className="rounded-md border border-slate-200 p-4 hover:border-primary-300"><p className="font-semibold text-slate-900">{election.title}</p><p className="mt-1 text-xs text-slate-500">{election.effectiveStatus} · {new Date(election.startTime).toLocaleString()}</p></a>)}</div>}
      </Card>
    </div>
  );
}

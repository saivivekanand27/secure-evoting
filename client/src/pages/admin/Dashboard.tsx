import { useState, useEffect, type ReactNode } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/context/AuthContext';
import api from '@/services/api';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';

interface DashboardData {
  totalVoters: number;
  activeVoters: number;
  suspendedVoters: number;
  elections: { draft: number; scheduled: number; active: number; closed: number };
  totalEligibilityAssignments: number;
  faceEnrolled: number;
  faceEnrollmentCoverage: number;
  faceVerificationPassed24h: number;
  faceVerificationFailed24h: number;
  activeBlocks: number;
  failedLogins24h: number;
  failedFace24h: number;
  failedOtp24h: number;
  suspiciousEvents24h: number;
  riskDistribution24h: Record<string, number>;
  credentialsIssued: number;
  ballotsRecorded: number;
  turnout: { ballots: number; eligible: number; percentage: number };
  anchoredBallots: number;
  pendingBallots: number;
  chainConnected: boolean;
  talliesStored: number;
}

export default function AdminDashboard() {
  useDocumentTitle('Admin Dashboard');
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchData() {
      try {
        const { data: res } = await api.get('/api/admin/dashboard-summary');
        if (res.success) setData(res.data as DashboardData);
      } catch {
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Spinner size="lg" label="Loading dashboard" /></div>;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  if (!data) return null;

  const stats: Array<{ label: string; value: ReactNode; icon: ReactNode; bgColor: string; borderColor: string }> = [
    {
      label: 'Total Registered Voters',
      value: data.totalVoters,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-primary-600"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
      ),
      bgColor: 'bg-primary-50',
      borderColor: 'border-primary-200',
    },
    {
      label: 'Active Voters',
      value: data.activeVoters,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent-600"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      ),
      bgColor: 'bg-accent-50',
      borderColor: 'border-accent-200',
    },
    {
      label: 'Suspended Voters',
      value: data.suspendedVoters,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-highlight-600"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      ),
      bgColor: 'bg-amber-50',
      borderColor: 'border-amber-200',
    },
  ];

  stats.push(
    { label: 'Draft Elections', value: data.elections.draft, icon: <span className="text-primary-600">D</span>, bgColor: 'bg-slate-50', borderColor: 'border-slate-200' },
    { label: 'Scheduled Elections', value: data.elections.scheduled, icon: <span className="text-blue-600">S</span>, bgColor: 'bg-blue-50', borderColor: 'border-blue-200' },
    { label: 'Active Elections', value: data.elections.active, icon: <span className="text-green-600">A</span>, bgColor: 'bg-green-50', borderColor: 'border-green-200' },
    { label: 'Closed Elections', value: data.elections.closed, icon: <span className="text-slate-600">C</span>, bgColor: 'bg-slate-50', borderColor: 'border-slate-200' },
    { label: 'Eligibility Assignments', value: data.totalEligibilityAssignments, icon: <span className="text-highlight-600">E</span>, bgColor: 'bg-highlight-50', borderColor: 'border-highlight-200' },
    { label: 'Face Enrolled', value: data.faceEnrolled, icon: <span className="text-accent-600">F</span>, bgColor: 'bg-accent-50', borderColor: 'border-accent-200' },
    { label: 'Enrollment Coverage (%)', value: Math.round(data.faceEnrollmentCoverage * 100), icon: <span className="text-primary-600">%</span>, bgColor: 'bg-primary-50', borderColor: 'border-primary-200' },
    { label: 'Face Passed / 24h', value: data.faceVerificationPassed24h, icon: <span className="text-green-600">P</span>, bgColor: 'bg-green-50', borderColor: 'border-green-200' },
    { label: 'Face Failed / 24h', value: data.faceVerificationFailed24h, icon: <span className="text-red-600">X</span>, bgColor: 'bg-red-50', borderColor: 'border-red-200' },
    { label: 'Active Security Blocks', value: data.activeBlocks, icon: <span className="text-red-600">B</span>, bgColor: 'bg-red-50', borderColor: 'border-red-200' },
    { label: 'Failed Logins / 24h', value: data.failedLogins24h, icon: <span className="text-amber-600">L</span>, bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
    { label: 'Failed OTP / 24h', value: data.failedOtp24h, icon: <span className="text-amber-600">O</span>, bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
    { label: 'Suspicious Events / 24h', value: data.suspiciousEvents24h, icon: <span className="text-red-600">!</span>, bgColor: 'bg-red-50', borderColor: 'border-red-200' },
    { label: 'Risk LOW / 24h', value: data.riskDistribution24h?.LOW ?? 0, icon: <span className="text-green-600">L</span>, bgColor: 'bg-green-50', borderColor: 'border-green-200' },
    { label: 'Risk MEDIUM / 24h', value: data.riskDistribution24h?.MEDIUM ?? 0, icon: <span className="text-amber-600">M</span>, bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
    { label: 'Risk HIGH / 24h', value: data.riskDistribution24h?.HIGH ?? 0, icon: <span className="text-red-600">H</span>, bgColor: 'bg-red-50', borderColor: 'border-red-200' },
    { label: 'Voting Credentials Issued', value: data.credentialsIssued, icon: <span className="text-primary-600">C</span>, bgColor: 'bg-primary-50', borderColor: 'border-primary-200' },
    { label: 'Anonymous Ballots Recorded', value: data.ballotsRecorded, icon: <span className="text-accent-600">V</span>, bgColor: 'bg-accent-50', borderColor: 'border-accent-200' },
    { label: 'Turnout', value: `${data.turnout.percentage.toFixed(1)}% (${data.turnout.ballots}/${data.turnout.eligible})`, icon: <span className="text-primary-600">%</span>, bgColor: 'bg-primary-50', borderColor: 'border-primary-200' },
    { label: 'Anchored Ballots', value: data.anchoredBallots, icon: <span className="text-green-600">A</span>, bgColor: 'bg-green-50', borderColor: 'border-green-200' },
    { label: 'Pending Anchoring', value: data.pendingBallots, icon: <span className="text-amber-600">P</span>, bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
    { label: 'Blockchain Connection', value: data.chainConnected ? 'Connected' : 'Unavailable', icon: <span className={data.chainConnected ? 'text-green-600' : 'text-red-600'}>{data.chainConnected ? '✓' : '!'}</span>, bgColor: data.chainConnected ? 'bg-green-50' : 'bg-red-50', borderColor: data.chainConnected ? 'border-green-200' : 'border-red-200' },
    { label: 'Stored Tallies', value: data.talliesStored, icon: <span className="text-green-600">T</span>, bgColor: 'bg-green-50', borderColor: 'border-green-200' },
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="text-sm text-slate-500 mt-1">Welcome, {user?.fullName}. System overview below.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        {stats.map((stat) => (
          <Card key={stat.label} padding="lg" className={`border ${stat.borderColor}`}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-slate-500">{stat.label}</p>
                <p className="text-3xl font-bold text-slate-900 mt-2">{stat.value}</p>
              </div>
              <div className={`p-3 rounded-xl ${stat.bgColor}`}>{stat.icon}</div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

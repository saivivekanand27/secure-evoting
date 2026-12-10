import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/Phase2Controls';
import { phase2Api, type Election } from '@/services/phase2';

export default function Elections() {
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['voter-elections'], queryFn: phase2Api.voterElections.list });
  return (
    <div className="space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Elections</h1><p className="mt-1 text-sm text-slate-500">Eligible elections available to you.</p></div><Card padding="lg"><DataTable<Election> columns={[{ key: 'title', header: 'Election', render: (item) => <button className="text-left font-semibold text-primary-700 hover:underline" onClick={() => navigate(`/voter/elections/${item.id}`)}>{item.title}</button>},{ key: 'status', header: 'Status', render: (item) => <StatusBadge status={item.effectiveStatus} />},{ key: 'schedule', header: 'Schedule', render: (item) => <span>{new Date(item.startTime).toLocaleString()} - {new Date(item.endTime).toLocaleString()}</span>},{ key: 'candidates', header: 'Candidates', render: (item) => item.candidateCount }]} items={query.data ?? []} loading={query.isLoading} error={query.isError ? 'Failed to load elections' : undefined} emptyMessage="No elections are available to you." /></Card></div>
  );
}

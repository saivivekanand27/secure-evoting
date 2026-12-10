import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput, Select, StatusBadge } from '@/components/ui/Phase2Controls';
import { phase2Api, type Election } from '@/services/phase2';

export default function Elections() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const query = useQuery({
    queryKey: ['admin-elections', { page, search, status }],
    queryFn: () => phase2Api.elections.list({ page, pageSize: 20, search: search || undefined, status: status || undefined, sort: 'createdAt', order: 'desc' }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold text-slate-900">Elections</h1><p className="mt-1 text-sm text-slate-500">Create and manage election lifecycles.</p></div>
        <Button onClick={() => navigate('/admin/elections/create')}>Create Election</Button>
      </div>
      <Card padding="lg">
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px]">
          <SearchInput aria-label="Search elections" placeholder="Search title or description" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          <Select aria-label="Filter election status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option><option>DRAFT</option><option>SCHEDULED</option><option>ACTIVE</option><option>CLOSED</option></Select>
        </div>
        <DataTable<Election>
          columns={[
            { key: 'title', header: 'Election', render: (item) => <button className="text-left font-semibold text-primary-700 hover:underline" onClick={() => navigate(`/admin/elections/${item.id}`)}>{item.title}</button> },
            { key: 'status', header: 'Status', render: (item) => <StatusBadge status={item.effectiveStatus} /> },
            { key: 'schedule', header: 'Schedule', render: (item) => <span>{new Date(item.startTime).toLocaleString()} - {new Date(item.endTime).toLocaleString()}</span> },
            { key: 'counts', header: 'Candidates / Voters', render: (item) => <span>{item.candidateCount} / {item.eligibleVoterCount}</span> },
          ]}
          items={query.data?.items ?? []}
          loading={query.isLoading}
          error={query.isError ? 'Failed to load elections' : undefined}
          emptyMessage="No elections match this view."
        />
        {query.data && <div className="mt-4"><Pagination page={query.data.pagination.page} totalPages={query.data.pagination.totalPages} onPageChange={setPage} /></div>}
      </Card>
    </div>
  );
}

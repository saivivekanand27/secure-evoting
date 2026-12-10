import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput, Select } from '@/components/ui/Phase2Controls';
import { faceApi } from '@/services/face';

export default function FaceAttempts() {
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState('');
  const [outcome, setOutcome] = useState('');
  const [voter, setVoter] = useState('');
  const query = useQuery({
    queryKey: ['face-attempts', { page, kind, outcome, voter }],
    queryFn: () =>
      faceApi.adminAttempts({
        page,
        pageSize: 20,
        kind: kind || undefined,
        outcome: outcome || undefined,
        voter: voter || undefined,
      }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Face Attempts</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enrollment and verification monitoring without similarity scores or images.
          LIVENESS_FAILED is a legacy outcome; liveness is deferred.
        </p>
      </div>
      <Card padding="lg">
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Select
            aria-label="Attempt kind"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All kinds</option>
            <option>ENROLLMENT</option>
            <option>VERIFICATION</option>
          </Select>
          <Select
            aria-label="Attempt outcome"
            value={outcome}
            onChange={(event) => {
              setOutcome(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All outcomes</option>
            {[
              'PASSED',
              'NO_FACE',
              'MULTIPLE_FACES',
              'LOW_QUALITY',
              'LIVENESS_FAILED',
              'NOT_MATCHED',
              'DUPLICATE_FACE',
              'SERVICE_ERROR',
            ].map((item) => (
              <option key={item} value={item}>
                {item === 'LIVENESS_FAILED' ? 'LIVENESS_FAILED (legacy)' : item}
              </option>
            ))}
          </Select>
          <SearchInput
            aria-label="Search voter"
            placeholder="Voter name or ID"
            value={voter}
            onChange={(event) => {
              setVoter(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <DataTable
          columns={[
            {
              key: 'time',
              header: 'Time',
              render: (item: { createdAt: string }) => new Date(item.createdAt).toLocaleString(),
            },
            {
              key: 'voter',
              header: 'Voter',
              render: (item: { voter: { voterId: string; fullName: string } }) =>
                `${item.voter.fullName} · ${item.voter.voterId}`,
            },
            { key: 'kind', header: 'Kind', render: (item: { kind: string }) => item.kind },
            {
              key: 'outcome',
              header: 'Outcome',
              render: (item: { outcome: string; matchedVoter: { voterId: string } | null }) =>
                item.outcome === 'DUPLICATE_FACE' && item.matchedVoter
                  ? `${item.outcome} · ${item.matchedVoter.voterId}`
                  : item.outcome === 'LIVENESS_FAILED'
                    ? 'LIVENESS_FAILED (legacy)'
                    : item.outcome,
            },
            {
              key: 'detail',
              header: 'Detail',
              render: (item: { detail: string | null }) => item.detail ?? '—',
            },
          ]}
          items={query.data?.items ?? []}
          loading={query.isLoading}
          error={query.isError ? 'Failed to load face attempts' : undefined}
          emptyMessage="No face attempts match this view."
        />
        {query.data && (
          <div className="mt-4">
            <Pagination
              page={query.data.pagination.page}
              totalPages={query.data.pagination.totalPages}
              onPageChange={setPage}
            />
          </div>
        )}
      </Card>
    </div>
  );
}

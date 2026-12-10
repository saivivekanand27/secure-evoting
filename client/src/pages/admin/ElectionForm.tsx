import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Alert';
import { Input } from '@/components/ui/Input';
import { DateTimeInput, Textarea } from '@/components/ui/Phase2Controls';
import { useToast } from '@/components/providers/ToastProvider';
import { phase2Api } from '@/services/phase2';

function toLocalInput(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function ElectionForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const existing = useQuery({ queryKey: ['admin-election', id], queryFn: () => phase2Api.elections.get(id!), enabled: Boolean(id) });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (existing.data) {
      setTitle(existing.data.title);
      setDescription(existing.data.description ?? '');
      setStartTime(toLocalInput(existing.data.startTime));
      setEndTime(toLocalInput(existing.data.endTime));
    }
  }, [existing.data]);

  const mutation = useMutation({
    mutationFn: () => {
      const body = { title, description: description || undefined, startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString() };
      return id ? phase2Api.elections.update(id, body) : phase2Api.elections.create(body);
    },
    onSuccess: (result) => { queryClient.invalidateQueries({ queryKey: ['admin-elections'] }); toast(id ? 'Election updated' : 'Election created', 'success'); navigate(`/admin/elections/${result.id}`); },
    onError: (err: unknown) => setError((err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ?? 'Failed to save election'),
  });

  const validateAndSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (title.trim().length < 3) { setError('Title must be at least 3 characters'); return; }
    const start = new Date(startTime);
    const end = new Date(endTime);
    if (!startTime || !endTime || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) { setError('Choose valid start and end times'); return; }
    if (end <= start) { setError('End time must be after start time'); return; }
    const duration = end.getTime() - start.getTime();
    if (duration < 10 * 60 * 1000) { setError('Election duration must be at least 10 minutes'); return; }
    if (duration > 30 * 24 * 60 * 60 * 1000) { setError('Election duration cannot exceed 30 days'); return; }
    mutation.mutate();
  };

  if (id && existing.isLoading) return <div className="py-12 text-sm text-slate-500">Loading election...</div>;
  if (id && existing.isError) return <Alert variant="error">Failed to load election</Alert>;

  return (
    <Card padding="lg">
      <form onSubmit={validateAndSubmit} className="space-y-5">
        <div><h1 className="text-2xl font-bold text-slate-900">{id ? 'Edit Election' : 'Create Election'}</h1><p className="mt-1 text-sm text-slate-500">Times are stored in UTC and displayed locally.</p></div>
        {error && <Alert variant="error">{error}</Alert>}
        <Input label="Title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required />
        <label className="block text-sm font-medium text-slate-700">Description</label>
        <Textarea aria-label="Description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} placeholder="Describe the election" />
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">Start time ({Intl.DateTimeFormat().resolvedOptions().timeZone})<DateTimeInput aria-label="Start time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label>
          <label className="block text-sm font-medium text-slate-700">End time ({Intl.DateTimeFormat().resolvedOptions().timeZone})<DateTimeInput aria-label="End time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label>
        </div>
        <div className="flex gap-3"><Button type="button" variant="secondary" onClick={() => navigate(id ? `/admin/elections/${id}` : '/admin/elections')}>Cancel</Button><Button type="submit" isLoading={mutation.isPending}>{id ? 'Save changes' : 'Create election'}</Button></div>
      </form>
    </Card>
  );
}

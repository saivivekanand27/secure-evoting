import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { faceApi } from '@/services/face';

export default function FaceSecurity() {
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['face-status'], queryFn: faceApi.status });
  const removeMutation = useMutation({ mutationFn: () => faceApi.delete(password), onSuccess: () => { setConfirmDelete(false); setPassword(''); queryClient.invalidateQueries({ queryKey: ['face-status'] }); } });

  if (status.isLoading) return <div className="py-12 text-sm text-slate-500">Loading face security...</div>;
  if (status.isError) return <Alert variant="error">Face security status is unavailable</Alert>;
  const data = status.data!;

  return (
    <div className="mx-auto max-w-3xl space-y-6"><div><h1 className="text-2xl font-bold text-slate-900">Face Security</h1><p className="mt-1 text-sm text-slate-500">Manage your biometric template and temporary verification.</p></div><Card padding="lg"><div className="grid gap-4 sm:grid-cols-2"><div><p className="text-xs uppercase text-slate-400">Enrollment</p><div className="mt-2"><Badge variant={data.enrolled ? 'success' : 'neutral'} dot>{data.enrolled ? 'Registered' : 'Not registered'}</Badge></div>{data.enrolledAt && <p className="mt-2 text-xs text-slate-500">{new Date(data.enrolledAt).toLocaleString()}</p>}</div><div><p className="text-xs uppercase text-slate-400">Verification</p><div className="mt-2"><Badge variant={data.verification.valid ? 'success' : 'neutral'} dot>{data.verification.valid ? 'Verified' : 'Not verified'}</Badge></div>{data.verification.valid && data.verification.expiresAt && <p className="mt-2 text-xs text-slate-500">Until {new Date(data.verification.expiresAt).toLocaleString()}</p>}</div></div><div className="mt-6 flex flex-wrap gap-3"><Link to="/voter/face/enroll"><Button variant="secondary">{data.enrolled ? 'Re-enroll face' : 'Enroll face'}</Button></Link>{data.enrolled && <Link to="/voter/face/verify"><Button>Verify face</Button></Link>}</div></Card><Card padding="lg"><h2 className="text-base font-semibold text-slate-900">Delete face profile</h2><p className="mt-2 text-sm text-slate-600">Password confirmation is required. This removes your encrypted template; no enrollment or verification data is retained as an image.</p>{data.enrolled && <div className="mt-4 max-w-sm space-y-3"><Input label="Current password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /><Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={password.length < 8}>Delete face profile</Button></div>}</Card>{removeMutation.isError && <Alert variant="error">Password confirmation failed or the profile could not be deleted.</Alert>}<ConfirmDialog isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete face profile" description="This permanently removes the encrypted face template and cannot be undone." destructive confirmLabel="Delete" loading={removeMutation.isPending} onConfirm={() => removeMutation.mutate()} /></div>
  );
}

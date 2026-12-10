import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth, getApiErrorMessage } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { voterLoginSchema } from '@/lib/validation';

export default function VoterLogin() {
  useDocumentTitle('Voter Login');
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');

    const result = voterLoginSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Partial<Record<string, string>> = {};
      result.error.issues.forEach((issue) => {
        const field = issue.path[0] as string;
        if (!fieldErrors[field]) fieldErrors[field] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await login(form.identifier, form.password, 'voter');
      navigate('/voter/authentication', { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center py-12 px-4">
      <Card className="w-full max-w-md animate-fade-in" padding="lg">
        <div className="text-center mb-8">
          <div className="mx-auto w-12 h-12 rounded-xl gradient-primary flex items-center justify-center mb-4 shadow-glow">
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Voter Login</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in with your email or voter ID</p>
        </div>

        {serverError && (
          <Alert variant="error" dismissible onDismiss={() => setServerError('')}>
            {serverError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 mt-4" noValidate>
          <Input label="Email or Voter ID" id="identifier" required value={form.identifier} onChange={handleChange('identifier')} error={errors.identifier} placeholder="Enter email or voter ID" />
          <Input label="Password" id="password" type="password" required value={form.password} onChange={handleChange('password')} error={errors.password} placeholder="Enter your password" />

          <Button type="submit" fullWidth isLoading={isSubmitting} disabled={isSubmitting}>
            Sign In
          </Button>
        </form>

        <div className="mt-6 space-y-2 text-center text-sm">
          <p className="text-slate-500">
            Don&apos;t have an account?{' '}
            <Link to="/voter/register" className="text-primary-600 hover:text-primary-700 font-medium">Register</Link>
          </p>
          <p className="text-slate-400">
            <Link to="/admin/login" className="hover:text-slate-600">Admin? Login here</Link>
          </p>
        </div>
      </Card>
    </div>
  );
}

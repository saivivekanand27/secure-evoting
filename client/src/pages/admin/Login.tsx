import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth, getApiErrorMessage } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { adminLoginSchema } from '@/lib/validation';

export default function AdminLogin() {
  useDocumentTitle('Admin Login');
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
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

    const result = adminLoginSchema.safeParse(form);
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
      await login(form.email, form.password, 'admin');
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setServerError(getApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center py-12 px-4">
      <Card className="w-full max-w-md animate-fade-in border-primary-900/10" padding="lg">
        <div className="text-center mb-8">
          <div className="mx-auto w-14 h-14 rounded-xl bg-primary-950 flex items-center justify-center mb-4 shadow-lg">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10" stroke="#fbbf24"/></svg>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Login</h1>
          <p className="text-sm text-slate-500 mt-1">Authorized personnel only</p>
        </div>

        {serverError && (
          <Alert variant="error" dismissible onDismiss={() => setServerError('')}>
            {serverError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 mt-4" noValidate>
          <Input label="Email" id="admin-email" type="email" required value={form.email} onChange={handleChange('email')} error={errors.email} placeholder="admin@evoting.com" />
          <Input label="Password" id="admin-password" type="password" required value={form.password} onChange={handleChange('password')} error={errors.password} placeholder="Enter admin password" />

          <Button type="submit" fullWidth isLoading={isSubmitting} disabled={isSubmitting} className="bg-primary-900 hover:bg-primary-950">
            Sign In as Admin
          </Button>
        </form>

        <p className="text-center text-sm text-slate-400 mt-6">
          <Link to="/voter/login" className="hover:text-slate-600">Voter? Login here</Link>
        </p>
      </Card>
    </div>
  );
}

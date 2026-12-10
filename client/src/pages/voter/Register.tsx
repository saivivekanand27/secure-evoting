import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth, getApiErrorMessage } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import {
  registerSchema,
  getPasswordStrength,
  getPasswordStrengthLabel,
  type RegisterFormData,
} from '@/lib/validation';

export default function Register() {
  useDocumentTitle('Register');
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ fullName: '', voterId: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterFormData, string>>>({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const strength = getPasswordStrength(form.password);
  const strengthInfo = getPasswordStrengthLabel(strength);

  const handleChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    setServerError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');

    const result = registerSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Partial<Record<keyof RegisterFormData, string>> = {};
      result.error.issues.forEach((issue) => {
        const field = issue.path[0] as keyof RegisterFormData;
        if (!fieldErrors[field]) fieldErrors[field] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await register({ fullName: form.fullName, voterId: form.voterId, email: form.email, password: form.password });
      setSuccess(true);
      setTimeout(() => navigate('/voter/login'), 2000);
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
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Create Voter Account</h1>
          <p className="text-sm text-slate-500 mt-1">Register to participate in secure elections</p>
        </div>

        {success && (
          <Alert variant="success" title="Registration successful!">
            Redirecting to login page...
          </Alert>
        )}

        {serverError && (
          <Alert variant="error" dismissible onDismiss={() => setServerError('')}>
            {serverError}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 mt-4" noValidate>
          <Input label="Full Name" id="fullName" required value={form.fullName} onChange={handleChange('fullName')} error={errors.fullName} placeholder="Enter your full name" />
          <Input label="Voter ID" id="voterId" required value={form.voterId} onChange={handleChange('voterId')} error={errors.voterId} placeholder="e.g., VOT-123456" helperText="6-20 characters: letters, numbers, hyphens" />
          <Input label="Email" id="email" type="email" required value={form.email} onChange={handleChange('email')} error={errors.email} placeholder="you@example.com" />
          <div>
            <Input label="Password" id="password" type="password" required value={form.password} onChange={handleChange('password')} error={errors.password} placeholder="Min 8 chars with upper, lower, digit, symbol" />
            {form.password.length > 0 && (
              <div className="mt-2">
                <div className="flex gap-1 mb-1">
                  {[1, 2, 3, 4].map((level) => (
                    <div key={level} className={`h-1.5 flex-1 rounded-full ${strength >= level ? strengthInfo.color : 'bg-slate-200'} btn-transition`} />
                  ))}
                </div>
                <p className="text-xs text-slate-500">{strengthInfo.label}</p>
              </div>
            )}
          </div>
          <Input label="Confirm Password" id="confirmPassword" type="password" required value={form.confirmPassword} onChange={handleChange('confirmPassword')} error={errors.confirmPassword} placeholder="Re-enter your password" />

          <Button type="submit" fullWidth isLoading={isSubmitting} disabled={isSubmitting || success}>
            Create Account
          </Button>
        </form>

        <p className="text-center text-sm text-slate-500 mt-6">
          Already have an account?{' '}
          <Link to="/voter/login" className="text-primary-600 hover:text-primary-700 font-medium">
            Login
          </Link>
        </p>
      </Card>
    </div>
  );
}

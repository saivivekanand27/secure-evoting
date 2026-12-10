import type { ReactNode } from 'react';

type Variant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface BadgeProps {
  variant?: Variant;
  children: ReactNode;
  dot?: boolean;
}

const variantClasses: Record<Variant, string> = {
  success: 'bg-accent-100 text-accent-800',
  warning: 'bg-amber-100 text-amber-800',
  danger: 'bg-danger-100 text-danger-700',
  info: 'bg-primary-100 text-primary-800',
  neutral: 'bg-slate-100 text-slate-700',
};

const dotColors: Record<Variant, string> = {
  success: 'bg-accent-500',
  warning: 'bg-amber-500',
  danger: 'bg-danger-500',
  info: 'bg-primary-500',
  neutral: 'bg-slate-500',
};

export function Badge({ variant = 'neutral', children, dot = false }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${variantClasses[variant]}`}
    >
      {dot && (
        <span className={`h-1.5 w-1.5 rounded-full ${dotColors[variant]} animate-pulse`} />
      )}
      {children}
    </span>
  );
}

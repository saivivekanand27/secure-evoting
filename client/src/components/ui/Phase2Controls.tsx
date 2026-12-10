import type { HTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:bg-slate-100 ${props.className ?? ''}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 ${props.className ?? ''}`} />;
}

export function DateTimeInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="datetime-local" {...props} className={`h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 ${props.className ?? ''}`} />;
}

export function SearchInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="search" {...props} className={`h-10 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 ${className ?? ''}`} />;
}

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> { status: string }
export function StatusBadge({ status, className, ...props }: StatusBadgeProps) {
  const styles: Record<string, string> = {
    DRAFT: 'border-slate-200 bg-slate-100 text-slate-700',
    SCHEDULED: 'border-blue-200 bg-blue-50 text-blue-700',
    ACTIVE: 'border-green-200 bg-green-50 text-green-700',
    CLOSED: 'border-red-200 bg-red-50 text-red-700',
  };
  const label = styles[status] ? status : status;
  return <span {...props} className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[status] ?? 'border-slate-200 bg-slate-100 text-slate-700'} ${className ?? ''}`}>{label}</span>;
}

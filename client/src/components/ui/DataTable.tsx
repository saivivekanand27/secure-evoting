import type { ReactNode } from 'react';
import { Spinner } from './Spinner';
import { Alert } from './Alert';

interface Column<T> { key: string; header: string; render: (item: T) => ReactNode }
interface DataTableProps<T> { columns: Column<T>[]; items: T[]; loading?: boolean; error?: string; emptyMessage?: string }

export function DataTable<T>({ columns, items, loading, error, emptyMessage = 'No records found.' }: DataTableProps<T>) {
  if (loading) return <div className="flex min-h-40 items-center justify-center"><Spinner size="lg" label="Loading" /></div>;
  if (error) return <Alert variant="error">{error}</Alert>;
  if (items.length === 0) return <div className="rounded-md border border-slate-200 py-12 text-center text-sm text-slate-500">{emptyMessage}</div>;

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200">
        <thead className="bg-slate-50"><tr>{columns.map((column) => <th key={column.key} scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">{column.header}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100 bg-white">{items.map((item, index) => <tr key={index} className="hover:bg-slate-50">{columns.map((column) => <td key={column.key} className="px-4 py-3 text-sm text-slate-700">{column.render(item)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/Card';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { listDeviceReceipts } from '@/lib/receipts';

export default function Receipts() {
  useDocumentTitle('My Device Receipts');
  const { user } = useAuth();
  const receipts = user ? listDeviceReceipts(user.id) : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Receipts on this device</h1>
        <p className="mt-2 text-sm text-slate-600">Receipts are stored only in this browser. The server cannot recover them if they are cleared or this device is lost.</p>
      </div>
      {receipts.length === 0 ? (
        <Card padding="lg"><p className="text-sm text-slate-600">No receipts are saved for this account on this device.</p></Card>
      ) : (
        <ul className="space-y-4">
          {receipts.map((receipt) => (
            <li key={receipt.electionId}>
              <Card padding="lg" className="space-y-2">
                <h2 className="font-semibold text-slate-900">{receipt.electionTitle}</h2>
                <p className="text-sm text-slate-600">Status: {receipt.status}</p>
                <p className="text-sm text-slate-600">Device time: {new Date(receipt.deviceSubmittedAt).toLocaleString()}</p>
                <code className="block break-all rounded bg-slate-100 p-3 text-xs">{receipt.ballotReference}</code>
                <Link className="text-sm font-semibold text-primary-700 underline" to={`/verify-receipt/${receipt.ballotReference}`}>Verify this receipt publicly</Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

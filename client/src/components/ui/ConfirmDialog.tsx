import { Modal } from './Modal';
import { Button } from './Button';

export function ConfirmDialog({ isOpen, title, description, confirmLabel = 'Confirm', onConfirm, onClose, destructive = false, loading = false }: {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm" footer={
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
        <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} isLoading={loading}>{confirmLabel}</Button>
      </div>
    }>
      <p className="text-sm text-slate-600">{description}</p>
    </Modal>
  );
}

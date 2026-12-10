import { useRef, useState, type ChangeEvent } from 'react';
import { Button } from './Button';

export function ImageUpload({ onFile, disabled = false, previewUrl }: { onFile: (file: File) => void; disabled?: boolean; previewUrl?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(previewUrl);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, and WebP images are accepted');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Image must be no larger than 2 MB');
      return;
    }
    setError('');
    setPreview(URL.createObjectURL(file));
    onFile(file);
  };

  return (
    <div className="space-y-3">
      {preview ? <img src={preview} alt="Candidate photo preview" className="h-32 w-32 rounded-md object-cover ring-1 ring-slate-200" /> : <div className="flex h-32 w-32 items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-400">No photo</div>}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleChange} disabled={disabled} />
      <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={disabled}>Choose image</Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

import { CheckCircle2, FileUp, Loader2, ShieldAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ApiErrorDetail } from '@bijliwala/contracts';
import { apiErrorText } from '@/components/forms/api-error-alert';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

/**
 * The three-step presigned upload flow (ARCHITECTURE §6.7):
 *   1. requestIntent -> server validates type/size/ownership, returns a presigned PUT URL;
 *   2. browser PUTs the file straight to private object storage;
 *   3. complete -> server queues the virus/type scan.
 * The API calls are injected so the component is reusable for every document owner type.
 */
export interface UploadIntent {
  documentId: string;
  uploadUrl: string;
  headers: Record<string, string>;
}

export interface FileUploadApi {
  requestIntent: (file: File) => Promise<UploadIntent>;
  complete: (documentId: string) => Promise<void>;
  /** Defaults to fetch(PUT). Injectable for tests and progress-capable implementations. */
  putFile?: (intent: UploadIntent, file: File) => Promise<void>;
}

type Phase = 'idle' | 'uploading' | 'scanning' | 'error';

async function defaultPut(intent: UploadIntent, file: File): Promise<void> {
  const res = await fetch(intent.uploadUrl, { method: 'PUT', headers: intent.headers, body: file });
  if (res.ok) return;
  // Our own storage endpoint answers with the standard error envelope; object storage may not.
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: string; message?: string; details?: ApiErrorDetail[] };
    requestId?: string;
  } | null;
  if (body?.error?.message)
    throw new ApiError(
      res.status,
      body.error.code ?? 'HTTP_ERROR',
      body.error.message,
      body.error.details ?? [],
      body.requestId,
    );
  throw new Error(`Upload failed (HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}).`);
}

const MIME_NAMES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
};
const mimeName = (m: string) => MIME_NAMES[m] ?? m.split('/').pop()?.toUpperCase() ?? m;

export function FileUpload({
  accept,
  maxSizeBytes,
  api,
  onUploaded,
  label = 'Choose a file',
  hint = 'PDF or image files',
  disabled,
  compact = false,
}: {
  accept: string[];
  maxSizeBytes: number;
  api: FileUploadApi;
  onUploaded: (documentId: string, file: File) => void;
  label?: string;
  /** Text shown before a file is chosen. */
  hint?: string;
  disabled?: boolean;
  /** A one-line picker (dark button + status text) for use inside a card that has its own frame. */
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setFileName(file.name);
    // Client-side checks are for UX only; the server re-validates (type by magic bytes, size, AV scan).
    if (accept.length > 0 && !accept.includes(file.type)) {
      setPhase('error');
      setError(
        `"${file.name}" is a ${file.type ? mimeName(file.type) : 'unknown type of'} file, which is not allowed here. ` +
          `Allowed: ${[...new Set(accept.map(mimeName))].join(', ')}.`,
      );
      return;
    }
    if (file.size > maxSizeBytes) {
      setPhase('error');
      setError(
        `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. ` +
          `Maximum size is ${(maxSizeBytes / (1024 * 1024)).toFixed(1)} MB.`,
      );
      return;
    }
    let step = 'Preparing the upload';
    try {
      setPhase('uploading');
      const intent = await api.requestIntent(file);
      step = 'Sending the file';
      await (api.putFile ?? defaultPut)(intent, file);
      step = 'Checking the file';
      setPhase('scanning');
      await api.complete(intent.documentId);
      onUploaded(intent.documentId, file);
      setPhase('idle');
    } catch (e) {
      setPhase('error');
      const ref = e instanceof ApiError && e.requestId ? ` (Reference: ${e.requestId})` : '';
      setError(`${step} failed: ${apiErrorText(e)}${ref}`);
    }
  };

  const busy = phase === 'uploading' || phase === 'scanning';

  const input = (
    <input
      ref={inputRef}
      type="file"
      className="sr-only"
      accept={accept.join(',')}
      disabled={disabled || busy}
      data-testid="file-input"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void handleFile(file);
      }}
    />
  );

  if (compact)
    return (
      <div className="flex flex-col gap-1.5">
        {input}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Loader2 className="size-3 animate-spin" aria-hidden />}
            {fileName && phase === 'idle' ? 'Replace file' : label}
          </button>
          <span aria-live="polite" className="min-w-0 max-w-full truncate" title={fileName ?? undefined}>
            {phase === 'uploading' && `Uploading ${fileName}…`}
            {phase === 'scanning' && 'Checking the file for safety…'}
            {phase === 'error' && <span className="font-medium text-destructive">{error}</span>}
            {phase === 'idle' && (fileName ? `${fileName} uploaded` : 'No file chosen')}
          </span>
        </div>
      </div>
    );

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-2xl border border-dashed p-6 text-center',
        phase === 'error' && 'border-destructive/60',
      )}
    >
      {input}
      {busy ? (
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden />
      ) : phase === 'error' ? (
        <ShieldAlert className="size-6 text-destructive" aria-hidden />
      ) : fileName ? (
        <CheckCircle2 className="size-6 text-success" aria-hidden />
      ) : (
        <FileUp className="size-6 text-muted-foreground" aria-hidden />
      )}
      <p className="max-w-full break-all text-sm" aria-live="polite">
        {phase === 'uploading' && `Uploading ${fileName}…`}
        {phase === 'scanning' && 'Checking the file for safety…'}
        {phase === 'error' && <span className="font-medium text-destructive">{error}</span>}
        {phase === 'idle' && (fileName ? `${fileName} uploaded` : hint)}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
      >
        {fileName && phase === 'idle' ? 'Replace file' : label}
      </Button>
    </div>
  );
}

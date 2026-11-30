import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ToastTone = 'success' | 'danger' | 'info' | 'warning';

export interface ToastInput {
  title: string;
  description?: ReactNode;
  tone?: ToastTone;
  /** Milliseconds before it disappears (default 5000; errors 8000). */
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: number;
}

type ToastFn = (toast: ToastInput) => void;

const ToastContext = createContext<ToastFn | null>(null);

const ICONS = { success: CheckCircle2, danger: XCircle, info: Info, warning: TriangleAlert } as const;
const TONES = {
  success: 'border-success/30',
  danger: 'border-destructive/40',
  info: 'border-info/30',
  warning: 'border-warning/40',
} as const;
const ICON_TONES = {
  success: 'text-success',
  danger: 'text-destructive',
  info: 'text-info',
  warning: 'text-warning',
} as const;

/** App-wide toast notifications, announced to screen readers through a polite live region. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);

  const toast = useCallback<ToastFn>(
    (input) => {
      seq.current += 1;
      const id = seq.current;
      setItems((all) => [...all.slice(-3), { ...input, id }]);
      const ms = input.durationMs ?? (input.tone === 'danger' ? 8000 : 5000);
      window.setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {items.map((t) => {
          const tone = t.tone ?? 'success';
          const Icon = ICONS[tone];
          return (
            <div
              key={t.id}
              className={cn(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-background p-4 shadow-lg',
                TONES[tone],
              )}
            >
              <Icon className={cn('mt-0.5 size-5 shrink-0', ICON_TONES[tone])} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.description && <div className="mt-0.5 text-sm text-muted-foreground">{t.description}</div>}
              </div>
              <button
                type="button"
                className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
              >
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/** Returns the toast function. Outside a provider (e.g. isolated tests) it is a no-op. */
export function useToast(): ToastFn {
  const ctx = useContext(ToastContext);
  return useMemo(() => ctx ?? (() => undefined), [ctx]);
}

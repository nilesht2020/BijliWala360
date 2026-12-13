import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useActiveCity } from '@/components/marketing/city-picker';

export interface TradeOption {
  slug: string;
  name: string;
}

/** Shown when the live catalogue is empty or unavailable (slugs match the starter catalogue). */
export const FALLBACK_TRADES: TradeOption[] = [
  { slug: 'electrical', name: 'Electrical & Electrician' },
  { slug: 'hvac', name: 'HVAC & AC Technician' },
  { slug: 'carpentry', name: 'Carpentry & Fit-Out' },
  { slug: 'security', name: 'Security & Access Control' },
];

export interface QuoteDraft {
  name: string;
  company: string;
  mobile: string;
  email: string;
  /** Category slug. */
  trade: string;
  city: string;
  headcount: number;
  notes: string;
  /** "Selected estimate: …" line set by the budget planner. */
  summary: string;
}

interface QuoteContextValue {
  draft: QuoteDraft;
  update: (patch: Partial<QuoteDraft>) => void;
  /** Scroll the quote desk into view. */
  goToQuote: () => void;
}

const QuoteContext = createContext<QuoteContextValue | null>(null);

export function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}

/** Quote desk values shared by the hero form, service cards, budget planner and the quote desk itself. */
export function HomeQuoteProvider({ defaultTrade, children }: { defaultTrade: string; children: ReactNode }) {
  const { city } = useActiveCity();
  const [draft, setDraft] = useState<QuoteDraft>({
    name: '',
    company: '',
    mobile: '',
    email: '',
    trade: defaultTrade,
    city,
    headcount: 2,
    notes: '',
    summary: '',
  });
  const update = useCallback((patch: Partial<QuoteDraft>) => setDraft((d) => ({ ...d, ...patch })), []);

  // Follow the header city picker.
  useEffect(() => update({ city }), [city, update]);
  // Pick the first live category once the catalogue loads, unless the visitor already chose one.
  useEffect(() => {
    setDraft((d) => (d.trade ? d : { ...d, trade: defaultTrade }));
  }, [defaultTrade]);

  const value = useMemo(
    () => ({ draft, update, goToQuote: () => scrollToSection('quote-section') }),
    [draft, update],
  );
  return <QuoteContext.Provider value={value}>{children}</QuoteContext.Provider>;
}

export function useHomeQuote(): QuoteContextValue {
  const ctx = useContext(QuoteContext);
  if (!ctx) throw new Error('useHomeQuote must be used inside HomeQuoteProvider');
  return ctx;
}

/** Shared input styling from the design. */
export const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none';

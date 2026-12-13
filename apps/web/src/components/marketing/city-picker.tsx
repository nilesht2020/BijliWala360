import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DEFAULT_CITY, MAJOR_CITIES } from '@/content/home';
import { lookupPinCode } from '@/features/cms/api';

const STORAGE_KEY = 'bw-active-city';

interface CityContextValue {
  city: string;
  setCity: (label: string) => void;
  openPicker: () => void;
}

const CityContext = createContext<CityContextValue | null>(null);

function readStoredCity(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || DEFAULT_CITY;
  } catch {
    return DEFAULT_CITY;
  }
}

/** The visitor's active city / PIN hub, shared by the header, the home page forms and the picker dialog. */
export function CityProvider({ children }: { children: ReactNode }) {
  const [city, setCityState] = useState(readStoredCity);
  const [open, setOpen] = useState(false);
  const setCity = useCallback((label: string) => {
    setCityState(label);
    try {
      localStorage.setItem(STORAGE_KEY, label);
    } catch {
      // storage unavailable: remembered for this visit only
    }
  }, []);
  const value = useMemo(() => ({ city, setCity, openPicker: () => setOpen(true) }), [city, setCity]);
  return (
    <CityContext.Provider value={value}>
      {children}
      <CityPickerDialog open={open} onOpenChange={setOpen} onPick={setCity} />
    </CityContext.Provider>
  );
}

/** Outside a provider (isolated tests) the city is the default and the picker does nothing. */
export function useActiveCity(): CityContextValue {
  return (
    useContext(CityContext) ?? { city: DEFAULT_CITY, setCity: () => undefined, openPicker: () => undefined }
  );
}

function CityPickerDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (label: string) => void;
}) {
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<'idle' | 'looking' | 'unknown'>('idle');

  const pick = (label: string) => {
    onPick(label);
    onOpenChange(false);
  };

  const findPin = async () => {
    if (!/^\d{6}$/.test(pin)) {
      setPinState('unknown');
      return;
    }
    setPinState('looking');
    const found = await lookupPinCode(pin);
    if (!found) {
      setPinState('unknown');
      return;
    }
    setPinState('idle');
    setPin('');
    pick(`${found.city?.name ?? found.district.name}, ${found.state.name} (${found.pinCode})`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-3xl border-slate-200 bg-white p-6 shadow-2xl">
        <div className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-extrabold text-slate-900">
            Select Active City / PIN Hub
          </DialogTitle>
          <DialogDescription className="sr-only">
            Choose a major city or enter your PIN code to set your active location.
          </DialogDescription>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {MAJOR_CITIES.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => pick(c.label)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50"
            >
              {c.label}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void findPin();
          }}
        >
          <label htmlFor="city-picker-pin" className="sr-only">
            PIN code
          </label>
          <input
            id="city-picker-pin"
            inputMode="numeric"
            maxLength={6}
            placeholder="Or enter a 6-digit PIN code"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setPinState('idle');
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={pinState === 'looking'}
            className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            {pinState === 'looking' ? 'Finding…' : 'Use PIN'}
          </button>
        </form>
        {pinState === 'unknown' && (
          <p role="alert" className="-mt-2 text-xs font-medium text-rose-700">
            We could not find that PIN code. Check it, or pick a city above.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

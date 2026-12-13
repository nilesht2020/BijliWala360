import { useState } from 'react';
import { useActiveCity } from '@/components/marketing/city-picker';
import { ALL_STATES_UTS, MAJOR_CITIES } from '@/content/home';
import { useGeoStates } from '@/features/cms/api';
import { cn } from '@/lib/utils';

/** "Operating Across 36 States & UTs": city hub chips plus the state/UT directory from the geography master. */
export function LocationsSection() {
  const { city, setCity } = useActiveCity();
  const [filter, setFilter] = useState('');
  const states = useGeoStates();
  const live = (states.data ?? []).filter((s) => s.isActive).map((s) => s.name);
  const directory = live.length > 0 ? live : ALL_STATES_UTS;
  const q = filter.trim().toLowerCase();
  const cities = MAJOR_CITIES.filter((c) => !q || c.label.toLowerCase().includes(q));

  return (
    <section id="locations" className="scroll-mt-20 border-t border-slate-200 bg-slate-50/70 py-16 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Pan-India Footprint
            </span>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Operating Across 36 States &amp; UTs and 130+ Major Cities
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Select any major city hub to set your active location for instant trade matching, or browse the
              complete directory of Indian States and Union Territories.
            </p>
            <div className="mt-6">
              <label
                htmlFor="city-filter"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Filter Major Cities
              </label>
              <input
                id="city-filter"
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Type city name e.g. Bengaluru, Jaipur, Kochi..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {cities.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  aria-pressed={city === c.label}
                  onClick={() => setCity(c.label)}
                  className={cn(
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition hover:border-amber-400 hover:bg-amber-50/50',
                    city === c.label
                      ? 'border-amber-400 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-700',
                  )}
                >
                  {c.short}
                </button>
              ))}
              {cities.length === 0 && (
                <p className="text-xs text-slate-500">
                  No city hub matches. Use the PIN option in the city picker.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
                  All {directory.length} States &amp; Union Territories
                </h3>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-700">
                  {directory.length} Jurisdictions
                </span>
              </div>
              <ol className="mt-4 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2 md:grid-cols-3">
                {directory.map((name, i) => (
                  <li
                    key={name}
                    className="flex items-center gap-2 rounded-lg border border-slate-200/70 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700"
                  >
                    <span className="w-4 text-[10px] font-bold text-slate-400" aria-hidden>
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate">{name}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

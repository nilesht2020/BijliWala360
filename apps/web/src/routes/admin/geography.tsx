import { MapPin, Plus, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { GeoImportResult } from '@bijliwala/contracts';
import { PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import {
  useAdminGeoCities,
  useAdminGeoDistricts,
  useAdminGeoStates,
  useGeoMutations,
} from '@/features/cms/api';
import type { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const CSV_HEADER = 'state_gst_code,district,city,pin_code,lat,lng';

/** Location masters (FR-GEO-01..03): states, districts, cities and PIN codes, plus CSV import. */
export function GeographyPage() {
  const states = useAdminGeoStates();
  const [stateId, setStateId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const districts = useAdminGeoDistricts(stateId || undefined);
  const cities = useAdminGeoCities(districtId || undefined);
  const m = useGeoMutations();
  const [districtName, setDistrictName] = useState('');
  const [cityName, setCityName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const state = states.data?.find((s) => s.id === stateId);
  const district = districts.data?.find((d) => d.id === districtId);

  const addDistrict = (e: FormEvent) => {
    e.preventDefault();
    if (!stateId || !districtName.trim()) return;
    setError(null);
    m.createDistrict.mutate(
      { stateId, name: districtName.trim(), isActive: true },
      {
        onSuccess: (d) => {
          setDistrictName('');
          setDistrictId(d.id);
        },
        onError: (err) => setError((err as ApiError).message),
      },
    );
  };

  const addCity = (e: FormEvent) => {
    e.preventDefault();
    if (!stateId || !districtId || !cityName.trim()) return;
    setError(null);
    m.createCity.mutate(
      { stateId, districtId, name: cityName.trim(), isActive: true },
      { onSuccess: () => setCityName(''), onError: (err) => setError((err as ApiError).message) },
    );
  };

  return (
    <>
      <PageHeader
        title="Locations"
        description="States, districts, cities and PIN codes used by address forms, city pages and ad targeting."
      />
      {error && <Alert className="mb-4">{error}</Alert>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>State</CardTitle>
            <CardDescription>
              All 36 states and union territories, with their GST state codes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {states.isLoading ? (
              <Skeleton className="h-10" />
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="geo-state">State</Label>
                <Select
                  id="geo-state"
                  value={stateId}
                  onChange={(e) => {
                    setStateId(e.target.value);
                    setDistrictId('');
                  }}
                >
                  <option value="">Choose a state</option>
                  {(states.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.gstStateCode})
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {state && (
              <p className="text-sm text-muted-foreground">
                {state.isUT ? 'Union territory' : 'State'} · code {state.code} · GST {state.gstStateCode}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Districts{state ? ` in ${state.name}` : ''}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!stateId ? (
              <p className="text-sm text-muted-foreground">Choose a state to see its districts.</p>
            ) : districts.isLoading ? (
              <Skeleton className="h-24" />
            ) : (
              <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border" aria-label="Districts">
                {(districts.data ?? []).map((d) => (
                  <li
                    key={d.id}
                    className={cn('flex items-center gap-2 px-3 py-2', d.id === districtId && 'bg-accent')}
                  >
                    <button
                      type="button"
                      className="flex-1 text-left text-sm font-medium"
                      onClick={() => setDistrictId(d.id)}
                    >
                      {d.name}
                    </button>
                    {!d.isActive && <Badge>Inactive</Badge>}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => m.setDistrictActive.mutate({ id: d.id, isActive: !d.isActive })}
                    >
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </li>
                ))}
                {(districts.data ?? []).length === 0 && (
                  <li className="px-3 py-4 text-sm text-muted-foreground">No districts yet.</li>
                )}
              </ul>
            )}
            {stateId && (
              <form onSubmit={addDistrict} className="flex gap-2">
                <Input
                  aria-label="New district name"
                  placeholder="New district"
                  value={districtName}
                  onChange={(e) => setDistrictName(e.target.value)}
                />
                <Button type="submit" loading={m.createDistrict.isPending} disabled={!districtName.trim()}>
                  <Plus /> Add
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cities{district ? ` in ${district.name}` : ''}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!districtId ? (
              <p className="text-sm text-muted-foreground">Choose a district to see its cities.</p>
            ) : cities.isLoading ? (
              <Skeleton className="h-24" />
            ) : (
              <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border" aria-label="Cities">
                {(cities.data ?? []).map((c) => (
                  <li key={c.id} className="flex items-center gap-2 px-3 py-2">
                    <MapPin className="size-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1 text-sm font-medium">{c.name}</span>
                    {!c.isActive && <Badge>Inactive</Badge>}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => m.setCityActive.mutate({ id: c.id, isActive: !c.isActive })}
                    >
                      {c.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </li>
                ))}
                {(cities.data ?? []).length === 0 && (
                  <li className="px-3 py-4 text-sm text-muted-foreground">No cities yet.</li>
                )}
              </ul>
            )}
            {districtId && (
              <form onSubmit={addCity} className="flex gap-2">
                <Input
                  aria-label="New city name"
                  placeholder="New city"
                  value={cityName}
                  onChange={(e) => setCityName(e.target.value)}
                />
                <Button type="submit" loading={m.createCity.isPending} disabled={!cityName.trim()}>
                  <Plus /> Add
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
      <GeoImportCard />
    </>
  );
}

function GeoImportCard() {
  const { importCsv } = useGeoMutations();
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<GeoImportResult | null>(null);
  const run = (dryRun: boolean) => {
    setResult(null);
    importCsv.mutate({ csv, dryRun }, { onSuccess: setResult });
  };
  const readFile = async (file: File | undefined) => {
    if (file) setCsv(await file.text());
  };
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Import from CSV</CardTitle>
        <CardDescription>
          Columns: <code className="break-words">{CSV_HEADER}</code>. Existing rows are matched by name and
          updated, so the same file can be imported again. Check the file first; nothing is saved until you
          import.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="geo-csv-file">CSV file</Label>
          <Input
            id="geo-csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void readFile(e.target.files?.[0])}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="geo-csv">Or paste the rows</Label>
          <Textarea
            id="geo-csv"
            rows={6}
            className="font-mono text-xs"
            placeholder={`${CSV_HEADER}\n27,Pune,Pune,411001,18.5204,73.8567`}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
        </div>
        {importCsv.error && <Alert>{(importCsv.error as ApiError).message}</Alert>}
        {result && (
          <Alert tone={result.errors.length ? 'warning' : 'success'}>
            {result.dryRun ? 'Check complete' : 'Import complete'}: {result.rows} rows,{' '}
            {result.districtsCreated} new districts, {result.citiesCreated} new cities,{' '}
            {result.pinCodesCreated} new and {result.pinCodesUpdated} updated PIN codes
            {result.errors.length > 0 && `, ${result.errors.length} rows skipped`}.
            {result.errors.length > 0 && (
              <ul className="mt-2 list-disc pl-5 font-normal">
                {result.errors.slice(0, 20).map((e) => (
                  <li key={e.row}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!csv.trim()}
            loading={importCsv.isPending}
            onClick={() => run(true)}
          >
            Check file
          </Button>
          <Button disabled={!csv.trim()} loading={importCsv.isPending} onClick={() => run(false)}>
            <Upload /> Import
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

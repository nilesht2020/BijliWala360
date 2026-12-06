import { LocateFixed } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useWatch, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import {
  INDIAN_STATES,
  type BillUnit,
  type EnquiryView,
  type JobPositionView,
  type QuotationCommentView,
  type QuotationView,
  type Shift,
} from '@bijliwala/contracts';
import { FormField } from '@/components/forms/form-field';
import { lookupPinCode, useGeoCitiesByStateCode } from '@/features/cms/api';
import { openDocument } from '@/features/providers/api';
import { PhoneInput } from '@/components/forms/inputs';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@/components/ui/primitives';
import { formatDate, formatDateTime, formatMinuteOfDay, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const UNIT_LABELS: Record<BillUnit, string> = {
  HOUR: 'hour',
  DAY: 'day',
  MONTH: 'month',
  FIXED: 'job',
};

export function formatShift(shift: Shift): string {
  const overnight = shift.endMin < shift.startMin;
  return `${formatMinuteOfDay(shift.startMin)}–${formatMinuteOfDay(shift.endMin)}${overnight ? ' (overnight)' : ''}`;
}

export function formatSchedule(s: {
  startDate: string;
  endDate?: string | undefined;
  weekdays: number[];
}): string {
  const days = s.weekdays.length === 7 ? 'every day' : s.weekdays.map((d) => WEEKDAY_LABELS[d]).join(', ');
  return `${formatDate(s.startDate)}${s.endDate ? ` – ${formatDate(s.endDate)}` : ' onwards'} · ${days}`;
}

/* ---------------------------------------------------------------- inputs */

/** GST state picker: emits the 2-digit code and the state's name (both stored on the address). */
export function StateSelect({
  value,
  onChange,
  ...a
}: {
  value: string | undefined;
  onChange: (code: string, name: string) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  return (
    <Select
      {...a}
      value={value ?? ''}
      onChange={(e) => {
        const s = INDIAN_STATES.find((x) => x.code === e.target.value);
        if (s) onChange(s.code, s.name);
      }}
    >
      <option value="" disabled>
        Choose a state
      </option>
      {INDIAN_STATES.map((s) => (
        <option key={s.code} value={s.code}>
          {s.name}
        </option>
      ))}
    </Select>
  );
}

/**
 * Address with GST state code, bound to `${prefix}.*` of a React Hook Form form. City names are
 * suggested from the geography masters and a known PIN code fills the state; the matching master
 * ids (`stateId`, `districtId`, `cityId`) are stored with the text (FR-GEO-03).
 */
export function GstAddressFields<T extends FieldValues>({
  control,
  prefix,
  setValue,
  label = 'Address',
}: {
  control: Control<T>;
  prefix: string;
  setValue: (name: FieldPath<T>, value: never) => void;
  label?: string;
}) {
  const p = (k: string) => `${prefix}.${k}` as FieldPath<T>;
  const stateCode = useWatch({ control, name: p('stateCode') }) as string | undefined;
  const cities = useGeoCitiesByStateCode(stateCode);
  const listId = `${prefix.replace(/\W/g, '-')}-cities`;
  const set = (k: string, v: unknown) => setValue(p(k), v as never);

  /** Links the typed city to the master when the name matches one in the chosen state. */
  const linkCity = (name: string) => {
    const match = cities.data?.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    set('cityId', match?.id);
    set('districtId', match?.districtId);
    if (match) set('stateId', match.stateId);
  };

  const fillFromPin = async (pin: string) => {
    if (!/^\d{6}$/.test(pin)) return;
    const found = await lookupPinCode(pin);
    if (!found) return;
    if (!stateCode) {
      set('stateCode', found.state.gstStateCode);
      set('state', found.state.name);
    }
    if (!stateCode || stateCode === found.state.gstStateCode) {
      set('stateId', found.state.id);
      set('districtId', found.district.id);
      if (found.city) set('cityId', found.city.id);
    }
  };

  return (
    <>
      <FormField
        control={control}
        name={p('line1')}
        label={label}
        required
        className="sm:col-span-2"
        render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
      />
      <FormField
        control={control}
        name={p('city')}
        label="City"
        required
        render={(f, a) => (
          <>
            <Input
              {...a}
              {...f}
              value={f.value ?? ''}
              list={cities.data?.length ? listId : undefined}
              autoComplete="address-level2"
              onChange={(e) => {
                f.onChange(e);
                linkCity(e.target.value);
              }}
            />
            {cities.data && cities.data.length > 0 && (
              <datalist id={listId}>
                {cities.data.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            )}
          </>
        )}
      />
      <FormField
        control={control}
        name={p('stateCode')}
        label="State"
        required
        render={(f, a) => (
          <StateSelect
            {...a}
            value={f.value}
            onChange={(code, name) => {
              f.onChange(code);
              set('state', name);
              // A different state invalidates the linked masters; the city is matched again.
              set('stateId', undefined);
              set('districtId', undefined);
              set('cityId', undefined);
            }}
          />
        )}
      />
      <FormField
        control={control}
        name={p('pincode')}
        label="Pincode"
        required
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            value={f.value ?? ''}
            inputMode="numeric"
            maxLength={6}
            autoComplete="postal-code"
            onBlur={(e) => {
              f.onBlur();
              void fillFromPin(e.target.value);
            }}
          />
        )}
      />
    </>
  );
}

export function WeekdayPicker({
  value,
  onChange,
  id,
}: {
  value: number[];
  onChange: (v: number[]) => void;
  id?: string;
}) {
  return (
    <div id={id} role="group" aria-label="Working days" className="flex flex-wrap gap-1.5">
      {WEEKDAY_LABELS.map((label, d) => {
        const on = value.includes(d);
        return (
          <button
            key={label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => a - b))}
            className={cn(
              'h-9 min-w-11 rounded-lg border px-2 text-sm font-medium transition-colors',
              on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-accent',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** <input type="time"> bound to minutes from midnight. */
export function TimeInput({
  value,
  onChange,
  ...a
}: {
  value: number | undefined;
  onChange: (min: number) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-label'?: string;
}) {
  return (
    <Input
      {...a}
      type="time"
      value={value === undefined ? '' : formatMinuteOfDay(value)}
      onChange={(e) => {
        const [h, m] = e.target.value.split(':').map(Number);
        if (h !== undefined && m !== undefined && !Number.isNaN(h) && !Number.isNaN(m)) onChange(h * 60 + m);
      }}
    />
  );
}

/** Lat/lng inputs with a "use my location" button (a map picker can replace this later). */
export function LocationFields<T extends FieldValues>({
  control,
  prefix,
  setValue,
}: {
  control: Control<T>;
  prefix: string;
  setValue: (name: FieldPath<T>, value: never) => void;
}) {
  const [locating, setLocating] = useState(false);
  const p = (k: string) => `${prefix}.${k}` as FieldPath<T>;
  const num = (v: string) => (v === '' ? undefined : Number(v));
  return (
    <>
      <FormField
        control={control}
        name={p('lat')}
        label="Latitude"
        required
        render={(f, a) => (
          <Input
            {...a}
            inputMode="decimal"
            value={f.value ?? ''}
            onChange={(e) => f.onChange(num(e.target.value))}
          />
        )}
      />
      <FormField
        control={control}
        name={p('lng')}
        label="Longitude"
        required
        render={(f, a) => (
          <Input
            {...a}
            inputMode="decimal"
            value={f.value ?? ''}
            onChange={(e) => f.onChange(num(e.target.value))}
          />
        )}
      />
      <div className="sm:col-span-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={locating}
          onClick={() => {
            if (!navigator.geolocation) return;
            setLocating(true);
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                setValue(p('lat'), Number(pos.coords.latitude.toFixed(6)) as never);
                setValue(p('lng'), Number(pos.coords.longitude.toFixed(6)) as never);
                setLocating(false);
              },
              () => setLocating(false),
              { timeout: 10_000 },
            );
          }}
        >
          <LocateFixed aria-hidden /> Use my current location
        </Button>
      </div>
    </>
  );
}

export function ContactFields<T extends FieldValues>({
  control,
  prefix,
}: {
  control: Control<T>;
  prefix: string;
}) {
  const p = (k: string) => `${prefix}.${k}` as FieldPath<T>;
  return (
    <>
      <FormField
        control={control}
        name={p('name')}
        label="Site contact"
        required
        render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
      />
      <FormField
        control={control}
        name={p('mobile')}
        label="Contact mobile"
        required
        render={(f, a) => <PhoneInput {...a} value={f.value} onChange={f.onChange} onBlur={f.onBlur} />}
      />
    </>
  );
}

/* ---------------------------------------------------------------- read-only renderers */

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/** The commercial part of a quotation, shared by the company view and the admin builder preview. */
export function QuotationDocument({ q, showPayRate = false }: { q: QuotationView; showPayRate?: boolean }) {
  const rows: Array<[string, number, boolean?]> = [['Subtotal', q.subtotalPaise]];
  if (q.discountPaise > 0) rows.push(['Discount', -q.discountPaise]);
  rows.push(['Taxable value', q.taxablePaise]);
  if (q.tax.type === 'INTRA') rows.push(['CGST', q.tax.cgstPaise], ['SGST', q.tax.sgstPaise]);
  else rows.push(['IGST', q.tax.igstPaise]);
  rows.push(['Total', q.totalPaise, true]);
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead>Quantity</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              {showPayRate && <TableHead className="text-right">Pay rate</TableHead>}
              <TableHead className="text-right">GST</TableHead>
              <TableHead className="text-right">Taxable</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.lines.map((l) => (
              <TableRow key={l.lineId}>
                <TableCell>
                  <div className="font-medium">{l.description}</div>
                  <div className="text-xs text-muted-foreground">
                    {l.skillName} · SAC {l.sacCode}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {l.headcount} × {l.quantity} {UNIT_LABELS[l.unit]}
                  {l.quantity === 1 ? '' : 's'}
                </TableCell>
                <TableCell className="tabular whitespace-nowrap text-right">
                  {formatMoney(l.ratePaise)}/{UNIT_LABELS[l.unit]}
                </TableCell>
                {showPayRate && (
                  <TableCell className="tabular text-right">
                    {l.payRatePaise === undefined ? '—' : formatMoney(l.payRatePaise)}
                  </TableCell>
                )}
                <TableCell className="tabular text-right">{l.gstRateBp / 100}%</TableCell>
                <TableCell className="tabular text-right">{formatMoney(l.taxablePaise)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
        {rows.map(([label, amount, strong]) => (
          <div
            key={label}
            className={cn('flex justify-between gap-4', strong && 'border-t pt-2 text-base font-semibold')}
          >
            <dt>{label}</dt>
            <dd className="tabular">{amount < 0 ? `− ${formatMoney(-amount)}` : formatMoney(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Place of supply: {q.placeOfSupply.stateName} ({q.placeOfSupply.stateCode}) ·{' '}
        {q.tax.type === 'INTRA' ? 'intra-state supply (CGST + SGST)' : 'inter-state supply (IGST)'}
      </p>
    </div>
  );
}

export function PositionsTable({
  positions,
  admin = false,
}: {
  positions: JobPositionView[];
  admin?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Position</TableHead>
            <TableHead>Shift</TableHead>
            <TableHead className="text-right">Required</TableHead>
            {admin && <TableHead className="text-right">Held</TableHead>}
            <TableHead className="text-right">Confirmed</TableHead>
            {admin && <TableHead className="text-right">Open</TableHead>}
            <TableHead className="text-right">Bill rate</TableHead>
            {admin && <TableHead className="text-right">Pay rate</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {positions.map((p) => (
            <TableRow key={p.id}>
              <TableCell>
                <div className="font-medium">{p.title}</div>
                <div className="text-xs text-muted-foreground">
                  {p.skillName}
                  {p.minExperienceYears > 0 ? ` · ${p.minExperienceYears}+ yrs` : ''}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">{formatShift(p.shift)}</TableCell>
              <TableCell className="tabular text-right">{p.required}</TableCell>
              {admin && <TableCell className="tabular text-right">{p.held}</TableCell>}
              <TableCell className="tabular text-right">{p.confirmed}</TableCell>
              {admin && <TableCell className="tabular text-right">{p.available}</TableCell>}
              <TableCell className="tabular whitespace-nowrap text-right">
                {formatMoney(p.billRatePaise)}/{UNIT_LABELS[p.billUnit]}
              </TableCell>
              {admin && (
                <TableCell className="tabular text-right">
                  {p.payRatePaise === undefined ? '—' : formatMoney(p.payRatePaise)}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Progress of staffing: confirmed of required. */
export function StaffingBar({ confirmed, required }: { confirmed: number; required: number }) {
  const pct = required === 0 ? 0 : Math.round((confirmed / required) * 100);
  return (
    <div className="flex items-center gap-2" aria-label={`${confirmed} of ${required} staffed`}>
      <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular text-xs text-muted-foreground">
        {confirmed}/{required}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- clarification thread (FR-CLR-05) */

export function QuotationThread({
  comments,
  me,
  onPost,
  pending,
  error,
  disabled,
}: {
  comments: QuotationCommentView[];
  /** Which side the viewer is on, to align their own messages. */
  me: 'COMPANY' | 'ADMIN';
  onPost: (text: string, done: () => void) => void;
  pending: boolean;
  error?: string | undefined;
  disabled?: boolean;
}) {
  const [text, setText] = useState('');
  return (
    <div className="flex flex-col gap-3">
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No questions yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {comments.map((c) => (
            <li
              key={c.id}
              className={cn(
                'max-w-[90%] rounded-xl px-3 py-2 text-sm',
                c.side === me ? 'self-end bg-accent' : 'self-start bg-muted',
              )}
            >
              <p className="whitespace-pre-line">{c.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {c.byName || (c.side === 'ADMIN' ? 'BijliWala360' : 'Client')} · {formatDateTime(c.at)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <>
          <Textarea
            aria-label={me === 'COMPANY' ? 'Your question' : 'Your reply'}
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={me === 'COMPANY' ? 'Ask a question about this quotation' : 'Reply to the client'}
          />
          <Button
            size="sm"
            className="self-end"
            disabled={text.trim().length === 0}
            loading={pending}
            onClick={() => onPost(text.trim(), () => setText(''))}
          >
            {me === 'COMPANY' ? 'Ask' : 'Reply'}
          </Button>
        </>
      )}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

/* ---------------------------------------------------------------- requirement details (FR-CLR-02) */

const yesNo = (v: boolean | undefined) => (v ? 'Yes' : 'No');

/** The extended requirement sections of an enquiry, for the company and admin detail pages. */
export function RequirementDetails({ e }: { e: EnquiryView }) {
  if (!e.project && !e.manpower && !e.commercial && e.attachmentDocIds.length === 0) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {e.project && (
        <Detail label="Project">
          {e.project.name} · {humanize(e.project.type)}
          {e.project.expectedCompletion && (
            <div className="text-xs text-muted-foreground">
              Expected completion {formatDate(e.project.expectedCompletion)}
            </div>
          )}
        </Detail>
      )}
      {e.manpower && (
        <Detail label="Manpower terms">
          <ul className="space-y-0.5">
            {e.manpower.qualification && <li>Qualification: {humanize(e.manpower.qualification)}</li>}
            {e.manpower.dutyHoursPerDay && <li>{e.manpower.dutyHoursPerDay} duty hours a day</li>}
            {e.manpower.shiftsPerDay && <li>{e.manpower.shiftsPerDay} shift(s) a day</li>}
            <li>Night shift: {yesNo(e.manpower.nightShift)}</li>
            {e.manpower.weeklyOff.length > 0 && (
              <li>Weekly off: {e.manpower.weeklyOff.map((d) => WEEKDAY_LABELS[d]).join(', ')}</li>
            )}
            {e.manpower.expectedJoiningDate && <li>Joining {formatDate(e.manpower.expectedJoiningDate)}</li>}
            {e.manpower.contractDurationDays && <li>Contract of {e.manpower.contractDurationDays} days</li>}
            {e.manpower.certificates.length > 0 && (
              <li>Certificates: {e.manpower.certificates.join(', ')}</li>
            )}
          </ul>
        </Detail>
      )}
      {e.commercial && (
        <Detail label="Commercial">
          <ul className="space-y-0.5">
            <li>Billing: {humanize(e.commercial.billingPreference)}</li>
            <li>Accommodation provided: {yesNo(e.commercial.accommodationProvided)}</li>
            <li>Food provided: {yesNo(e.commercial.foodProvided)}</li>
            <li>Transport provided: {yesNo(e.commercial.transportProvided)}</li>
            <li>Safety equipment provided: {yesNo(e.commercial.safetyEquipmentProvided)}</li>
          </ul>
          {e.commercial.specialConditions && (
            <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
              {e.commercial.specialConditions}
            </p>
          )}
        </Detail>
      )}
      {e.attachmentDocIds.length > 0 && (
        <Detail label="Attachments">
          <div className="flex flex-wrap gap-2">
            {e.attachmentDocIds.map((docId, i) => (
              <Button
                key={docId}
                variant="outline"
                size="sm"
                onClick={() => openDocument(docId, `Requirement document ${i + 1}`)}
              >
                Document {i + 1}
              </Button>
            ))}
          </div>
        </Detail>
      )}
    </div>
  );
}

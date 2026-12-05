import { FileText, Wallet } from 'lucide-react';
import type { PayrollLineView } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, Skeleton } from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import { openPayslip, useMyEarnings, useVendorPayroll } from '@/features/finance/api';
import { formatDate, formatMoney } from '@/lib/format';

function LineCard({ l, showPerson }: { l: PayrollLineView; showPerson?: boolean }) {
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0 text-sm">
        <p className="font-medium">
          {showPerson ? l.personName : `${formatDate(l.periodFrom)} – ${formatDate(l.periodTo)}`}
        </p>
        <p className="text-xs text-muted-foreground">
          {l.days} day{l.days === 1 ? '' : 's'}
          {l.overtimeMinutes > 0 && ` · ${(l.overtimeMinutes / 60).toFixed(1)} h overtime`}
          {l.grossPaise !== l.netPaise && ` · gross ${formatMoney(l.grossPaise)}`}
        </p>
        {l.status === 'PAID' && (
          <p className="text-xs text-muted-foreground">
            Paid {formatDate(l.paidOn)} · ref {l.transactionRef}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="tabular font-semibold">{formatMoney(l.netPaise)}</span>
        <StatusBadge status={l.status} />
        <Button size="sm" variant="ghost" aria-label="Payslip" onClick={() => openPayslip(l.id, 'self')}>
          <FileText /> Payslip
        </Button>
      </div>
    </li>
  );
}

/** Earnings (FR-EMP-05) for a professional; a vendor sees what is owed for its workers (FR-PAY-04). */
export function EarningsPage() {
  const { user } = useAuth();
  const vendor = user?.userType === 'VENDOR';
  const mine = useMyEarnings(!vendor);
  const statement = useVendorPayroll(vendor);
  const q = vendor ? statement : mine;
  if (q.isLoading) return <Skeleton className="h-64 w-full" />;
  if (q.error) return <ActionError error={q.error} />;
  if (vendor) {
    const runs = statement.data?.runs ?? [];
    return (
      <>
        <PageHeader title="Payroll" description="Wages for your workers, paid to your account." />
        {runs.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="No payroll yet"
            description="Approved payroll for your workers appears here."
          />
        ) : (
          <div className="space-y-4">
            {runs.map((r) => (
              <Card key={r.runId}>
                <CardContent className="pt-6">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">
                      {r.runNo} · {formatDate(r.periodFrom)} – {formatDate(r.periodTo)}
                    </span>
                    <span className="tabular">
                      {formatMoney(r.paidPaise)} of {formatMoney(r.netPaise)} paid
                    </span>
                  </div>
                  <ul className="divide-y">
                    {r.lines.map((l) => (
                      <LineCard key={l.id} l={l} showPerson />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </>
    );
  }
  const lines = mine.data ?? [];
  const paid = lines.filter((l) => l.status === 'PAID').reduce((a, l) => a + l.netPaise, 0);
  const pending = lines.filter((l) => l.status !== 'PAID').reduce((a, l) => a + l.netPaise, 0);
  return (
    <>
      <PageHeader title="Earnings" description="Your wages for approved attendance." />
      {lines.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No earnings yet"
          description="Your pay shows here once payroll is approved."
        />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground">Paid</p>
                <p className="tabular text-xl font-semibold">{formatMoney(paid)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground">Coming</p>
                <p className="tabular text-xl font-semibold">{formatMoney(pending)}</p>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardContent className="pt-2">
              <ul className="divide-y">
                {lines.map((l) => (
                  <LineCard key={l.id} l={l} />
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}

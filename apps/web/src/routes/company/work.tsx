import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, BadgeCheck, FileSignature, FileText, Users } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AssignmentView, WorkOrderView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Skeleton,
} from '@/components/ui/primitives';
import {
  openWorkOrderPdf,
  useCompanyWorkOrder,
  useCompanyWorkOrders,
  useMyAssignments,
  useSignWorkOrder,
} from '@/features/allocation/api';
import { ActionError, scheduleText, WorkOrderTerms } from '@/features/allocation/components';
import { useRatedAssignments } from '@/features/execution/api';
import { formatDate, formatMobile } from '@/lib/format';

/* =============================================================== work orders (FR-WO-01..03) */

const columns: ColumnDef<WorkOrderView, unknown>[] = [
  {
    header: 'Work order',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/company/work-orders/${row.original.id}`}>
        {row.original.workOrderNo} v{row.original.version}
      </Link>
    ),
  },
  { header: 'Job', id: 'job', cell: ({ row }) => row.original.jobNo },
  { header: 'Headcount', id: 'hc', cell: ({ row }) => row.original.totalHeadcount },
  {
    header: 'Period',
    id: 'p',
    cell: ({ row }) => `${row.original.terms.contractStart} – ${row.original.terms.contractEnd}`,
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function CompanyWorkOrdersPage() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const list = useCompanyWorkOrders({ page, pageSize });
  return (
    <>
      <PageHeader
        title="Work orders"
        description="Sign a work order so that we can deploy staff to your site."
      />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No work orders yet"
        emptyDescription="A work order is prepared after you accept a quotation."
        renderMobileCard={(w) => (
          <Link to={`/company/work-orders/${w.id}`} className="block">
            <div className="flex items-center justify-between">
              <span className="font-medium">
                {w.workOrderNo} v{w.version}
              </span>
              <StatusBadge status={w.status} />
            </div>
            <div className="text-sm text-muted-foreground">
              {w.jobNo} · {w.totalHeadcount} people
            </div>
          </Link>
        )}
      />
    </>
  );
}

function SignForm({ wo }: { wo: WorkOrderView }) {
  const sign = useSignWorkOrder(wo.id);
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [accept, setAccept] = useState(false);
  const valid = name.trim().length >= 2 && designation.trim().length >= 2 && accept;
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileSignature className="size-5" aria-hidden /> Sign this work order
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ActionError error={sign.error} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="signer">Your full name</Label>
            <Input id="signer" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="designation">Designation</Label>
            <Input id="designation" value={designation} onChange={(e) => setDesignation(e.target.value)} />
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={accept}
            onChange={(e) => setAccept(e.target.checked)}
            aria-label="Accept the terms"
          />
          <span>
            I am authorised to sign for my company and accept the terms above. My name, the time and my IP
            address are recorded as the signature.
          </span>
        </label>
        <Button
          disabled={!valid}
          loading={sign.isPending}
          onClick={() =>
            sign.mutate({ signerName: name.trim(), designation: designation.trim(), accept: true })
          }
        >
          Sign work order
        </Button>
      </CardContent>
    </Card>
  );
}

export function CompanyWorkOrderPage() {
  const { id = '' } = useParams();
  const wo = useCompanyWorkOrder(id);
  const canSign = useCan('work_order.sign');
  if (wo.isLoading) return <Skeleton className="h-96 w-full" />;
  const w = wo.data;
  if (!w) return <EmptyState title="Work order not found" />;
  return (
    <>
      <Link
        to="/company/work-orders"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Work orders
      </Link>
      <PageHeader title={`${w.workOrderNo} v${w.version}`} description={`Job ${w.jobNo ?? ''}`} />
      {!w.isLatest && (
        <Alert tone="info" className="mb-4">
          This version was replaced by an amendment.
        </Alert>
      )}
      <WorkOrderTerms
        wo={w}
        actions={
          <>
            <StatusBadge status={w.status} />
            <Button
              size="sm"
              variant="outline"
              onClick={() => openWorkOrderPdf(`/work-orders/${w.id}/pdf-url`)}
            >
              <FileText className="size-4" aria-hidden /> PDF
            </Button>
          </>
        }
      />
      {w.status === 'ISSUED' && w.isLatest && canSign && <SignForm wo={w} />}
      {w.status === 'ISSUED' && !canSign && (
        <Alert tone="info" className="mt-4">
          A company admin needs to sign this work order.
        </Alert>
      )}
    </>
  );
}

/* =============================================================== assigned staff (FR-ASG-03, FR-CLR-07) */

function StaffCard({ a }: { a: AssignmentView }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-1 font-medium">
          {a.assignee.name}
          {a.assignee.verified && <BadgeCheck className="size-4 text-success" aria-label="Verified" />}
        </div>
        <div className="text-sm text-muted-foreground">
          {a.positionTitle} · {a.skillName} · {a.assignee.experienceYears ?? 0} yrs
          {a.assignee.mobile ? ` · ${formatMobile(a.assignee.mobile)}` : ''}
        </div>
        <div className="text-xs text-muted-foreground">{scheduleText(a.schedule)}</div>
      </div>
      <StatusBadge status={a.status} />
    </div>
  );
}

/** Assigned people on one job (company job page). */
export function AssignedStaff({ jobId }: { jobId: string }) {
  const list = useMyAssignments({ jobId, pageSize: 100 });
  if (list.isLoading) return <Skeleton className="h-24 w-full" />;
  const items = list.data?.items ?? [];
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-5" aria-hidden /> Assigned staff
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The names of assigned people appear here once allocations are approved.
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((a) => (
              <li key={a.id} className="py-3">
                <StaffCard a={a} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const staffColumns: ColumnDef<AssignmentView, unknown>[] = [
  {
    header: 'Person',
    id: 'p',
    cell: ({ row }) => (
      <span className="flex items-center gap-1">
        {row.original.assignee.name}
        {row.original.assignee.verified && (
          <BadgeCheck className="size-4 text-success" aria-label="Verified" />
        )}
      </span>
    ),
  },
  {
    header: 'Job',
    id: 'j',
    cell: ({ row }) => (
      <Link className="underline" to={`/company/jobs/${row.original.jobId}`}>
        {row.original.jobNo}
      </Link>
    ),
  },
  { header: 'Role', id: 'r', cell: ({ row }) => row.original.positionTitle },
  { header: 'Site', id: 's', cell: ({ row }) => row.original.site?.name },
  { header: 'From', id: 'f', cell: ({ row }) => formatDate(row.original.schedule.startDate) },
  { header: 'To', id: 't', cell: ({ row }) => formatDate(row.original.schedule.endDate) },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

function RateButton({ a, rated }: { a: AssignmentView; rated: boolean }) {
  const [open, setOpen] = useState(false);
  const canRate = useCan('rating.create');
  if (a.status !== 'COMPLETED' || !canRate) return null;
  if (rated) return <span className="text-xs text-muted-foreground">Rated</span>;
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Rate
      </Button>
      {open && (
        <Suspense fallback={null}>
          <RateDialog a={a} open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}

const RateDialog = lazy(() => import('@/routes/company/execution').then((m) => ({ default: m.RateDialog })));

export function CompanyAssignmentsPage() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const list = useMyAssignments({ page, pageSize });
  const completed = (list.data?.items ?? []).filter((a) => a.status === 'COMPLETED').map((a) => a.id);
  const rated = new Set(useRatedAssignments(completed).data ?? []);
  const columns: ColumnDef<AssignmentView, unknown>[] = [
    ...staffColumns,
    {
      header: '',
      id: 'rate',
      cell: ({ row }) => <RateButton a={row.original} rated={rated.has(row.original.id)} />,
    },
  ];
  return (
    <>
      <PageHeader title="Assigned staff" description="Verified people deployed to your sites." />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="Nobody assigned yet"
        renderMobileCard={(a) => (
          <div className="space-y-2">
            <StaffCard a={a} />
            <RateButton a={a} rated={rated.has(a.id)} />
          </div>
        )}
      />
    </>
  );
}

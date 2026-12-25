import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, Copy, KeyRound, LogOut, Mail, Plus, ShieldOff, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  createAdminUserSchema,
  USER_STATUSES,
  USER_TYPES,
  type AdminInviteView,
  type CreateAdminUserInput,
  type RoleView,
  type UserDetailView,
  type UserView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
import { PhoneInput } from '@/components/forms/inputs';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import {
  useCreateAdmin,
  useGrantRole,
  useResendInvite,
  useRevokeRole,
  useRoles,
  useUser,
  useUserAction,
  useUsers,
} from '@/features/admin/api';
import { useApplyDepartmentTemplate, useDepartments, useSetUserDepartments } from '@/features/admin/org-api';
import { useGeoCitiesByStateCode, useGeoStates } from '@/features/cms/api';
import type { ApiError } from '@/lib/api-client';
import { formatDateTime, formatMobile, humanize } from '@/lib/format';

const columns: ColumnDef<UserView, unknown>[] = [
  {
    header: 'Name',
    accessorKey: 'name',
    cell: ({ row }) => (
      <div className="min-w-0">
        <p className="font-medium">{row.original.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {row.original.email ?? (row.original.mobile ? formatMobile(row.original.mobile) : '')}
        </p>
      </div>
    ),
  },
  { header: 'Type', accessorKey: 'userType', cell: ({ getValue }) => humanize(String(getValue())) },
  {
    header: 'Roles',
    accessorKey: 'roleCodes',
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        {row.original.roleCodes.length ? (
          row.original.roleCodes.map((r) => <Badge key={r}>{humanize(r)}</Badge>)
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </div>
    ),
  },
  {
    header: 'Status',
    accessorKey: 'status',
    cell: ({ getValue }) => <StatusBadge status={String(getValue())} />,
  },
  {
    header: 'Last sign-in',
    accessorKey: 'lastLoginAt',
    cell: ({ getValue }) => formatDateTime(getValue() as string | undefined),
  },
];

export function UsersPage() {
  const navigate = useNavigate();
  // Creating an administrator grants roles, so it needs both permissions.
  const canUsers = useCan('user.manage');
  const canRoles = useCan('role.manage');
  const canCreate = canUsers && canRoles;
  const { page, pageSize, filters, setPage, setFilter } = useListParams([
    'q',
    'userType',
    'status',
    'departmentId',
    'stateId',
  ] as const);
  const users = useUsers({ page, pageSize, ...filters });
  const departments = useDepartments();
  const states = useGeoStates();
  const [creating, setCreating] = useState(false);
  const [invited, setInvited] = useState<AdminInviteView | null>(null);
  const [search, setSearch] = useState(filters.q ?? '');

  return (
    <>
      <PageHeader
        title="Users"
        description="Everyone with access to BijliWala360: administrators, companies and providers."
        actions={
          canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Add administrator
            </Button>
          )
        }
      />
      <DataTable
        columns={columns}
        data={users.data?.items}
        meta={users.data?.meta}
        isLoading={users.isLoading}
        onPageChange={setPage}
        getRowId={(u) => u.id}
        onRowClick={(u) => navigate(`/admin/users/${u.id}`)}
        emptyTitle="No users match these filters"
        toolbar={
          <>
            <form
              className="flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                setFilter('q', search.trim() || undefined);
              }}
            >
              <Input
                placeholder="Search name, email or mobile"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search users"
              />
            </form>
            <Select
              aria-label="User type"
              className="sm:w-44"
              value={filters.userType ?? ''}
              onChange={(e) => setFilter('userType', e.target.value || undefined)}
            >
              <option value="">All types</option>
              {USER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {humanize(t)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              className="sm:w-40"
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
            >
              <option value="">All statuses</option>
              {USER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Department"
              className="sm:w-44"
              value={filters.departmentId ?? ''}
              onChange={(e) => setFilter('departmentId', e.target.value || undefined)}
            >
              <option value="">All departments</option>
              {(departments.data ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Assigned state"
              className="sm:w-44"
              value={filters.stateId ?? ''}
              onChange={(e) => setFilter('stateId', e.target.value || undefined)}
            >
              <option value="">Any location</option>
              {(states.data ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </Select>
          </>
        }
        renderMobileCard={(u) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">{u.name}</p>
              <p className="truncate text-xs text-muted-foreground">{u.email ?? u.mobile}</p>
              <p className="mt-1 text-xs text-muted-foreground">{humanize(u.userType)}</p>
            </div>
            <StatusBadge status={u.status} />
          </div>
        )}
      />
      {creating && (
        <CreateAdminDialog
          onClose={() => setCreating(false)}
          onCreated={(user) => {
            setCreating(false);
            setInvited(user);
          }}
        />
      )}
      {invited && (
        <InviteResultDialog invite={invited} onClose={() => navigate(`/admin/users/${invited.id}`)} />
      )}
    </>
  );
}

function adminRoles(roles: RoleView[] | undefined): RoleView[] {
  return (roles ?? []).filter((r) => r.scopeType === 'PLATFORM' && r.code !== 'PROFESSIONAL');
}

/** Mounted only while open, so every opening starts with an empty form. */
function CreateAdminDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (user: AdminInviteView) => void;
}) {
  const roles = useRoles();
  const departments = useDepartments();
  const create = useCreateAdmin();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<CreateAdminUserInput>({
    resolver: zodResolver(createAdminUserSchema),
    defaultValues: { name: '', email: '', roleCodes: [] },
  });

  const submit = form.handleSubmit((values) => {
    setFormError(null);
    create.mutate(values, {
      onSuccess: onCreated,
      onError: (err) => {
        const e = err as ApiError;
        // "Already exists" is a conflict, not a validation error; show it on the field it names.
        const field = e.code === 'DUPLICATE_ACCOUNT' ? e.details[0]?.field : undefined;
        if (field === 'email' || field === 'mobile') form.setError(field, { message: e.message });
        else if (!applyServerErrors(err, form.setError)) setFormError(e.message);
      },
    });
  });

  /** Joining a department ticks its usual roles; they can still be changed below. */
  const chooseDepartment = (id: string) => {
    form.setValue('departmentIds', id ? [id] : undefined);
    const available = new Set(adminRoles(roles.data).map((r) => r.code));
    const template = departments.data?.find((d) => d.id === id)?.roleCodes ?? [];
    const next = template.filter((c) => available.has(c));
    if (next.length) form.setValue('roleCodes', next, { shouldValidate: true });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add administrator</DialogTitle>
          <DialogDescription>
            They get a link, valid for 3 days, to choose a password. They must set up an authenticator app on
            first sign-in.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <FormField
            control={form.control}
            name="name"
            label="Full name"
            required
            render={(f, a) => <Input {...a} {...f} />}
          />
          <FormField
            control={form.control}
            name="email"
            label="Work email"
            required
            render={(f, a) => <Input {...a} {...f} type="email" autoComplete="off" />}
          />
          <FormField
            control={form.control}
            name="mobile"
            label="Mobile (optional)"
            render={({ value, onChange, ...f }, a) => (
              <PhoneInput {...a} {...f} value={value ?? ''} onChange={(v) => onChange(v || undefined)} />
            )}
          />
          <FormField
            control={form.control}
            name="departmentIds"
            label="Department (optional)"
            hint="Choosing a department ticks its usual roles."
            render={(f, a) => (
              <Select {...a} value={f.value?.[0] ?? ''} onChange={(e) => chooseDepartment(e.target.value)}>
                <option value="">No department</option>
                {(departments.data ?? [])
                  .filter((d) => d.isActive)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </Select>
            )}
          />
          <FormField
            control={form.control}
            name="roleCodes"
            label="Roles"
            required
            render={(field, a11y) => (
              <div
                id={a11y.id}
                role="group"
                aria-label="Roles"
                className="grid max-h-56 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2"
              >
                {roles.isLoading && <Skeleton className="h-20 sm:col-span-2" />}
                {roles.error && <Alert>Could not load the roles. Close this and try again.</Alert>}
                {adminRoles(roles.data).map((r) => (
                  <label key={r.code} className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={field.value.includes(r.code)}
                      onChange={(e) =>
                        field.onChange(
                          e.target.checked
                            ? [...field.value, r.code]
                            : field.value.filter((c) => c !== r.code),
                        )
                      }
                    />
                    <span>{r.name}</span>
                  </label>
                ))}
              </div>
            )}
          />
          {formError && <Alert>{formError}</Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create and send invite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms the invite, or shows the link once when it could not be emailed. */
function InviteResultDialog({ invite, onClose }: { invite: AdminInviteView; onClose: () => void }) {
  const { link, expiresAt } = invite.inviteDelivery;
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? '');
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{link ? 'Share the invite link' : 'Invite sent'}</DialogTitle>
          <DialogDescription>
            {link
              ? `The account for ${invite.name} is ready, but the invite email could not be sent.`
              : `We emailed ${invite.email ?? invite.name} a link to choose a password.`}{' '}
            The link works once and expires on {formatDateTime(expiresAt)}.
          </DialogDescription>
        </DialogHeader>
        {link && (
          <div className="flex flex-col gap-3">
            <Alert tone="warning">
              Send this link privately to {invite.name} only. Anyone who has it can set the password. It is
              not shown again.
            </Alert>
            <div className="flex gap-2">
              <Input
                readOnly
                aria-label="Invite link"
                value={link}
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button type="button" variant="outline" onClick={() => void copy()}>
                <Copy /> Copy
              </Button>
            </div>
            <p className="text-xs text-muted-foreground" role="status">
              {copied === true && 'Link copied.'}
              {copied === false && 'Could not copy. Select the link and copy it yourself.'}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type PendingAction =
  | { kind: 'suspend' | 'reactivate' | 'deactivate' }
  | { kind: 'mfa-reset' | 'revoke-sessions' }
  | { kind: 'revoke-role'; assignmentId: string; roleName: string };

export function UserDetailPage() {
  const { id = '' } = useParams();
  const user = useUser(id);
  const roles = useRoles();
  const action = useUserAction(id);
  const grant = useGrantRole(id);
  const revoke = useRevokeRole(id);
  const resend = useResendInvite(id);
  const [invited, setInvited] = useState<AdminInviteView | null>(null);
  const canManage = useCan('user.manage');
  const canRoles = useCan('role.manage');
  const canSessions = useCan('session.revoke');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState('');
  const [roleToGrant, setRoleToGrant] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<GrantScope>({ type: 'PLATFORM' });

  if (user.isLoading) return <Skeleton className="h-64 w-full" />;
  if (user.error || !user.data)
    return (
      <EmptyState
        title="User not found"
        action={
          <Button asChild variant="outline">
            <Link to="/admin/users">Back to users</Link>
          </Button>
        }
      />
    );
  const u = user.data;

  const grantable = (roles.data ?? []).filter(
    (r) =>
      (scope.type !== 'PLATFORM' || !u.roleCodes.includes(r.code)) &&
      r.scopeType === 'PLATFORM' &&
      (scope.type === 'PLATFORM' || r.code !== 'SUPER_ADMIN') &&
      (u.userType === 'ADMIN' ? r.code !== 'PROFESSIONAL' : r.code === 'PROFESSIONAL'),
  );

  const run = async () => {
    if (!pending) return;
    setError(null);
    try {
      if (pending.kind === 'revoke-role') await revoke.mutateAsync(pending.assignmentId);
      else if (pending.kind === 'mfa-reset' || pending.kind === 'revoke-sessions')
        await action.mutateAsync({ kind: pending.kind });
      else await action.mutateAsync({ kind: pending.kind, reason });
      setReason('');
    } catch (e) {
      setError((e as ApiError).message);
      throw e;
    }
  };

  const needsReason = pending && ['suspend', 'reactivate', 'deactivate'].includes(pending.kind);
  const titles: Record<PendingAction['kind'], string> = {
    suspend: `Suspend ${u.name}?`,
    reactivate: `Reactivate ${u.name}?`,
    deactivate: `Deactivate ${u.name}?`,
    'mfa-reset': 'Reset two-factor authentication?',
    'revoke-sessions': 'Sign this user out everywhere?',
    'revoke-role': `Remove the ${pending?.kind === 'revoke-role' ? pending.roleName : ''} role?`,
  };

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/admin/users">
          <ArrowLeft /> Users
        </Link>
      </Button>
      <PageHeader
        title={u.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {humanize(u.userType)} <StatusBadge status={u.status} />
            {u.invite && (
              <Badge tone={u.invite.status === 'PENDING' ? 'warning' : 'danger'}>
                {u.invite.status === 'PENDING' ? 'Invite pending' : 'Invite expired'}
              </Badge>
            )}
            {u.lockedUntil && <Badge tone="danger">Locked until {formatDateTime(u.lockedUntil)}</Badge>}
          </span>
        }
        actions={
          <>
            {canManage && canRoles && u.invite && u.status === 'ACTIVE' && (
              <Button
                variant="outline"
                loading={resend.isPending}
                onClick={() => {
                  setError(null);
                  resend.mutate(undefined, {
                    onSuccess: setInvited,
                    onError: (err) => setError((err as ApiError).message),
                  });
                }}
              >
                <Mail /> Send new invite
              </Button>
            )}
            {canSessions && (
              <Button variant="outline" onClick={() => setPending({ kind: 'revoke-sessions' })}>
                <LogOut /> Sign out everywhere
              </Button>
            )}
            {canManage && u.mfaEnabled && (
              <Button variant="outline" onClick={() => setPending({ kind: 'mfa-reset' })}>
                <KeyRound /> Reset 2FA
              </Button>
            )}
            {canManage && u.status === 'ACTIVE' && (
              <Button variant="destructive" onClick={() => setPending({ kind: 'suspend' })}>
                <UserX /> Suspend
              </Button>
            )}
            {canManage && u.status !== 'ACTIVE' && (
              <Button onClick={() => setPending({ kind: 'reactivate' })}>
                <UserCheck /> Reactivate
              </Button>
            )}
          </>
        }
      />
      {error && !pending && <Alert className="mb-4">{error}</Alert>}
      {invited && <InviteResultDialog invite={invited} onClose={() => setInvited(null)} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{u.email ?? '—'}</dd>
              <dt className="text-muted-foreground">Mobile</dt>
              <dd>{u.mobile ? formatMobile(u.mobile) : '—'}</dd>
              <dt className="text-muted-foreground">Two-factor</dt>
              <dd>{u.mfaEnabled ? 'Enabled' : u.userType === 'ADMIN' ? 'Not set up yet' : 'Not required'}</dd>
              <dt className="text-muted-foreground">Last sign-in</dt>
              <dd>{formatDateTime(u.lastLoginAt)}</dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd>{formatDateTime(u.createdAt)}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>
              Roles decide what this person can see and do. Changes apply on their next request.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {u.assignments.length === 0 && (
              <p className="text-sm text-muted-foreground">No roles assigned.</p>
            )}
            <ul className="divide-y rounded-lg border">
              {u.assignments.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{a.roleName ?? humanize(a.roleCode)}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.scope.type === 'PLATFORM'
                        ? 'Platform-wide'
                        : a.scope.type === 'STATE'
                          ? `State: ${a.scopeLabel ?? a.scope.stateId}`
                          : a.scope.type === 'CITY'
                            ? `City: ${a.scopeLabel ?? a.scope.cityId}`
                            : a.scope.type === 'COMPANY'
                              ? `Company ${a.scope.companyId}`
                              : a.scope.type === 'VENDOR'
                                ? `Vendor ${a.scope.vendorId}`
                                : `Advertiser ${a.scope.advertiserId}`}{' '}
                      · granted {formatDateTime(a.grantedAt)}
                    </p>
                  </div>
                  {canRoles && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${a.roleCode}`}
                      onClick={() =>
                        setPending({
                          kind: 'revoke-role',
                          assignmentId: a.id,
                          roleName: a.roleName ?? a.roleCode,
                        })
                      }
                    >
                      <ShieldOff />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {canRoles && grantable.length > 0 && (
              <form
                className="flex flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!roleToGrant) return;
                  setError(null);
                  grant.mutate(
                    { roleCode: roleToGrant, scope },
                    {
                      onSuccess: () => setRoleToGrant(''),
                      onError: (err) => setError((err as ApiError).message),
                    },
                  );
                }}
              >
                <Select
                  aria-label="Role to add"
                  value={roleToGrant}
                  onChange={(e) => setRoleToGrant(e.target.value)}
                >
                  <option value="">Choose a role…</option>
                  {grantable.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </Select>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={
                    !roleToGrant ||
                    (scope.type === 'STATE' && !scope.stateId) ||
                    (scope.type === 'CITY' && !scope.cityId)
                  }
                  loading={grant.isPending}
                >
                  Add role
                </Button>
              </form>
            )}
            {canRoles && u.userType === 'ADMIN' && <ScopePicker value={scope} onChange={setScope} />}
          </CardContent>
        </Card>
      </div>
      {u.userType === 'ADMIN' && <DepartmentsCard user={u} />}

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => {
          if (!o) {
            setPending(null);
            setError(null);
          }
        }}
        title={pending ? titles[pending.kind] : ''}
        description={
          pending?.kind === 'suspend'
            ? 'They are signed out immediately and cannot sign in until reactivated.'
            : pending?.kind === 'mfa-reset'
              ? 'They will have to set up a new authenticator app on their next sign-in.'
              : pending?.kind === 'revoke-sessions'
                ? 'All their sessions end immediately on every device.'
                : undefined
        }
        destructive={pending?.kind !== 'reactivate'}
        confirmLabel={pending ? humanize(pending.kind.replace('revoke-role', 'remove role')) : 'Confirm'}
        onConfirm={run}
      >
        {needsReason && (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Reason (recorded in the audit log)
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} required />
          </label>
        )}
        {error && <Alert>{error}</Alert>}
      </ConfirmDialog>
    </>
  );
}

type GrantScope =
  | { type: 'PLATFORM' }
  | { type: 'STATE'; stateId: string }
  | { type: 'CITY'; cityId: string };

/**
 * Where a new role applies (FR-DEP-02): platform-wide, or limited to one state or one city. A
 * limited role only shows records in that place, and only its read and report permissions apply.
 */
function ScopePicker({ value, onChange }: { value: GrantScope; onChange: (s: GrantScope) => void }) {
  const states = useGeoStates();
  const [stateId, setStateId] = useState(value.type === 'STATE' ? value.stateId : '');
  const state = states.data?.find((s) => s.id === stateId);
  const cities = useGeoCitiesByStateCode(value.type === 'CITY' ? state?.gstStateCode : undefined);
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <legend className="px-1 text-xs font-semibold uppercase text-muted-foreground">Applies to</legend>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Select
          aria-label="Role applies to"
          value={value.type}
          onChange={(e) => {
            const type = e.target.value as GrantScope['type'];
            if (type === 'PLATFORM') onChange({ type });
            else if (type === 'STATE') onChange({ type, stateId });
            else onChange({ type, cityId: '' });
          }}
        >
          <option value="PLATFORM">Everywhere</option>
          <option value="STATE">One state</option>
          <option value="CITY">One city</option>
        </Select>
        {value.type !== 'PLATFORM' && (
          <Select
            aria-label="State"
            value={stateId}
            onChange={(e) => {
              setStateId(e.target.value);
              onChange(
                value.type === 'STATE'
                  ? { type: 'STATE', stateId: e.target.value }
                  : { type: 'CITY', cityId: '' },
              );
            }}
          >
            <option value="">Choose a state…</option>
            {(states.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        )}
        {value.type === 'CITY' && (
          <Select
            aria-label="City"
            value={value.cityId}
            disabled={!stateId}
            onChange={(e) => onChange({ type: 'CITY', cityId: e.target.value })}
          >
            <option value="">Choose a city…</option>
            {(cities.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {value.type !== 'PLATFORM' && (
        <p className="text-xs text-muted-foreground">
          Limited roles show only clients, technicians, enquiries, jobs, work orders and reports in that
          place. Their other permissions do not apply.
        </p>
      )}
    </fieldset>
  );
}

/** Department membership and "apply department roles" (FR-DEP-01). */
function DepartmentsCard({ user }: { user: UserDetailView }) {
  const departments = useDepartments();
  const canManage = useCan('user.manage');
  const canRoles = useCan('role.manage');
  const setDepartments = useSetUserDepartments(user.id);
  const apply = useApplyDepartmentTemplate(user.id);
  const [templateId, setTemplateId] = useState('');
  const [scope, setScope] = useState<GrantScope>({ type: 'PLATFORM' });
  const [error, setError] = useState<string | null>(null);
  const member = new Set(user.departmentIds ?? []);
  const active = (departments.data ?? []).filter((d) => d.isActive && d.roleCodes.length > 0);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Departments</CardTitle>
        <CardDescription>Membership groups people. Applying a department gives its roles.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {(departments.data ?? []).map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={member.has(d.id)}
                disabled={!canManage || setDepartments.isPending}
                onChange={(e) => {
                  const next = new Set(member);
                  if (e.target.checked) next.add(d.id);
                  else next.delete(d.id);
                  setError(null);
                  setDepartments.mutate([...next], { onError: (err) => setError((err as ApiError).message) });
                }}
              />
              {d.name}
            </label>
          ))}
        </div>
        {canRoles && active.length > 0 && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!templateId) return;
              setError(null);
              apply.mutate(
                { departmentId: templateId, scope },
                {
                  onSuccess: () => setTemplateId(''),
                  onError: (err) => setError((err as ApiError).message),
                },
              );
            }}
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select
                aria-label="Department roles to apply"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <option value="">Apply a department's roles…</option>
                {active.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <Button
                type="submit"
                variant="outline"
                loading={apply.isPending}
                disabled={
                  !templateId ||
                  (scope.type === 'STATE' && !scope.stateId) ||
                  (scope.type === 'CITY' && !scope.cityId)
                }
              >
                Apply roles
              </Button>
            </div>
            <ScopePicker value={scope} onChange={setScope} />
          </form>
        )}
      </CardContent>
    </Card>
  );
}

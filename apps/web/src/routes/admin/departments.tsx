import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { departmentCodeSchema, type DepartmentView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, Badge, Card, Checkbox, Input, Label, Skeleton, Textarea } from '@/components/ui/primitives';
import { useRoles } from '@/features/admin/api';
import { useDeleteDepartment, useDepartments, useSaveDepartment } from '@/features/admin/org-api';
import type { ApiError } from '@/lib/api-client';

interface Draft {
  id?: string;
  version?: number;
  isSystem: boolean;
  code: string;
  name: string;
  description: string;
  roleCodes: Set<string>;
  isActive: boolean;
}

const emptyDraft = (): Draft => ({
  isSystem: false,
  code: '',
  name: '',
  description: '',
  roleCodes: new Set(),
  isActive: true,
});

/**
 * Departments (FR-DEP-01). Membership groups admin users; the role template is what "Apply
 * department roles" grants on a user's page, platform-wide or for one state or city.
 */
export function DepartmentsPage() {
  const departments = useDepartments();
  const canManage = useCan('department.manage');
  const roles = useRoles();
  const save = useSaveDepartment();
  const remove = useDeleteDepartment();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<DepartmentView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const adminRoles = (roles.data ?? []).filter(
    (r) => r.scopeType === 'PLATFORM' && r.code !== 'PROFESSIONAL' && r.code !== 'SUPER_ADMIN',
  );
  const roleName = new Map((roles.data ?? []).map((r) => [r.code, r.name]));
  const codeError = useMemo(
    () =>
      draft && !draft.id && draft.code && !departmentCodeSchema.safeParse(draft.code).success
        ? 'Use UPPER_SNAKE_CASE, 2-40 characters'
        : null,
    [draft],
  );

  const submit = async () => {
    if (!draft) return;
    setError(null);
    try {
      const roleCodes = [...draft.roleCodes];
      if (draft.id)
        await save.mutateAsync({
          id: draft.id,
          version: draft.version ?? 0,
          body: {
            name: draft.name,
            description: draft.description || undefined,
            roleCodes,
            isActive: draft.isActive,
          },
        });
      else
        await save.mutateAsync({
          body: {
            code: draft.code,
            name: draft.name,
            description: draft.description || undefined,
            roleCodes,
          },
        });
      setDraft(null);
    } catch (e) {
      setError((e as ApiError).message);
    }
  };

  return (
    <>
      <PageHeader
        title="Departments"
        description="Group admin users by department. A department's roles can be given to a member in one step."
        actions={
          canManage ? (
            <Button onClick={() => setDraft(emptyDraft())}>
              <Plus /> New department
            </Button>
          ) : undefined
        }
      />
      {departments.isLoading && <Skeleton className="h-64 w-full" />}
      {departments.isError && <Alert>Departments could not be loaded.</Alert>}
      {departments.data?.length === 0 && <EmptyState title="No departments yet" />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {departments.data?.map((d) => (
          <Card key={d.id} className="flex flex-col gap-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{d.name}</h3>
                <p className="font-mono text-xs text-muted-foreground">{d.code}</p>
              </div>
              <div className="flex gap-1">
                {d.isSystem && <Badge>Standard</Badge>}
                {!d.isActive && <Badge tone="warning">Inactive</Badge>}
              </div>
            </div>
            {d.description && <p className="text-sm text-muted-foreground">{d.description}</p>}
            <p className="text-sm">
              <span className="text-muted-foreground">Roles: </span>
              {d.roleCodes.length ? d.roleCodes.map((c) => roleName.get(c) ?? c).join(', ') : 'none'}
            </p>
            <p className="text-sm text-muted-foreground">
              <Link className="underline" to={`/admin/users?departmentId=${d.id}`}>
                {d.memberCount} member{d.memberCount === 1 ? '' : 's'}
              </Link>
            </p>
            {canManage && (
              <div className="mt-auto flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDraft({
                      id: d.id,
                      version: d.version,
                      isSystem: d.isSystem,
                      code: d.code,
                      name: d.name,
                      description: d.description ?? '',
                      roleCodes: new Set(d.roleCodes),
                      isActive: d.isActive,
                    })
                  }
                >
                  Edit
                </Button>
                {!d.isSystem && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${d.name}`}
                    onClick={() => setDeleting(d)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? `Edit ${draft.name}` : 'New department'}</DialogTitle>
            <DialogDescription>
              Changing the roles here does not change anyone's access until the roles are applied to them.
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dept-code">Code</Label>
                  <Input
                    id="dept-code"
                    value={draft.code}
                    disabled={!!draft.id}
                    aria-invalid={!!codeError}
                    onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                  />
                  {codeError && <p className="text-xs text-destructive">{codeError}</p>}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dept-name">Name</Label>
                  <Input
                    id="dept-name"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="dept-desc">Description</Label>
                  <Textarea
                    id="dept-desc"
                    className="min-h-16"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </div>
              </div>
              <fieldset className="rounded-lg border p-3">
                <legend className="px-1 text-xs font-semibold uppercase text-muted-foreground">
                  Department roles
                </legend>
                <div className="grid gap-1 sm:grid-cols-2">
                  {adminRoles.map((r) => (
                    <label key={r.code} className="flex items-center gap-2 py-0.5 text-sm">
                      <Checkbox
                        checked={draft.roleCodes.has(r.code)}
                        onChange={(e) => {
                          const next = new Set(draft.roleCodes);
                          if (e.target.checked) next.add(r.code);
                          else next.delete(r.code);
                          setDraft({ ...draft, roleCodes: next });
                        }}
                      />
                      {r.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              {draft.id && (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={draft.isActive}
                    onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                  />
                  Active (inactive departments cannot be applied to users)
                </label>
              )}
              {error && <Alert>{error}</Alert>}
              <DialogFooter>
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={submit}
                  loading={save.isPending}
                  disabled={!draft.name || (!draft.id && (!draft.code || !!codeError))}
                >
                  Save department
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="A department can only be deleted when it has no members."
        destructive
        confirmLabel="Delete department"
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(deleting.id);
        }}
      >
        {remove.error && <Alert>{(remove.error as ApiError).message}</Alert>}
      </ConfirmDialog>
    </>
  );
}

import { useState } from 'react';
import {
  SITE_SCRIPT_MAX_CHARS,
  SITE_SCRIPT_SLOTS,
  SITE_SCRIPTS_ROLE,
  siteScriptsSchema,
  type SiteScripts,
  type SiteScriptSlot,
  type SiteScriptsView,
} from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useSaveSiteScripts, useSiteScripts } from '@/features/cms/api';
import type { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { WebsiteTabs } from './website';

const SLOTS: Record<SiteScriptSlot, { title: string; description: string; placeholder: string }> = {
  header: {
    title: 'Header',
    description:
      'Added before </head>. Use it for Google Analytics, Tag Manager, verification tags and schema code.',
    placeholder: '<script async src="https://…"></script>',
  },
  body: {
    title: 'Body',
    description: 'Added right after <body>. Use it for the Tag Manager <noscript> code.',
    placeholder: '<noscript>…</noscript>',
  },
  footer: {
    title: 'Footer',
    description: 'Added before </body>. Use it for chat widgets and other scripts that can load last.',
    placeholder: '<script src="https://…"></script>',
  },
};

/** Website › Scripts (FR-CMS-05). Super Admin only; the API enforces the same rule. */
export function WebsiteScriptsPage() {
  const { user } = useAuth();
  const allowed = !!user?.roleCodes.includes(SITE_SCRIPTS_ROLE);
  const saved = useSiteScripts(allowed);
  return (
    <>
      <PageHeader
        title="Website"
        description="Code added to every public page, for SEO, analytics and other services."
      />
      <WebsiteTabs />
      {!allowed ? (
        <EmptyState title="Only a Super Admin can manage website scripts" />
      ) : saved.error ? (
        <Alert>{(saved.error as ApiError).message}</Alert>
      ) : !saved.data ? (
        <Skeleton className="h-96" />
      ) : (
        <ScriptsEditor initial={saved.data} />
      )}
    </>
  );
}

function ScriptsEditor({ initial }: { initial: SiteScriptsView }) {
  const save = useSaveSiteScripts();
  const [scripts, setScripts] = useState<SiteScripts>(initial.scripts);
  const [current, setCurrent] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<SiteScriptSlot, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const dirty = JSON.stringify(scripts) !== JSON.stringify(current.scripts);

  const change = (slot: SiteScriptSlot, patch: Partial<SiteScripts[SiteScriptSlot]>) => {
    setScripts((s) => ({ ...s, [slot]: { ...s[slot], ...patch } }));
    setErrors((e) => ({ ...e, [slot]: undefined }));
    save.reset();
  };

  const review = () => {
    const parsed = siteScriptsSchema.safeParse(scripts);
    if (parsed.success) {
      setErrors({});
      setConfirming(true);
      return;
    }
    const next: Partial<Record<SiteScriptSlot, string>> = {};
    for (const issue of parsed.error.issues) next[issue.path[0] as SiteScriptSlot] ??= issue.message;
    setErrors(next);
  };

  const submit = async () => {
    const view = await save.mutateAsync({ scripts, version: current.version });
    setScripts(view.scripts);
    setCurrent(view);
  };

  return (
    <div className="space-y-6">
      <Alert tone="warning">
        This code runs in every visitor&apos;s browser. Only paste code from providers you trust. It is added
        to public pages only, never to the portals, sign-in or password pages.
      </Alert>
      {SITE_SCRIPT_SLOTS.map((slot) => {
        const { title, description, placeholder } = SLOTS[slot];
        const error = errors[slot];
        return (
          <Card key={slot}>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={scripts[slot].enabled}
                  onChange={(e) => change(slot, { enabled: e.target.checked })}
                />
                Show the {title.toLowerCase()} code on the website
              </label>
              <Textarea
                aria-label={`${title} code`}
                aria-invalid={!!error}
                {...(error ? { 'aria-describedby': `${slot}-error` } : {})}
                className="min-h-40 font-mono text-xs"
                spellCheck={false}
                maxLength={SITE_SCRIPT_MAX_CHARS}
                placeholder={placeholder}
                value={scripts[slot].code}
                onChange={(e) => change(slot, { code: e.target.value })}
              />
              {error && (
                <p id={`${slot}-error`} role="alert" className="text-xs font-medium text-destructive">
                  {error}
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
      {save.isSuccess && (
        <Alert tone="success">Scripts saved. New visits to the website use them within a minute.</Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={review} disabled={!dirty}>
          Save scripts
        </Button>
        {current.updatedAt && (
          <p className="text-xs text-muted-foreground">Last saved {formatDateTime(current.updatedAt)}</p>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Put these scripts on the live website?"
        description="They go live on every public page within a minute. If something breaks, come back here and switch the box off."
        confirmLabel="Save and go live"
        onConfirm={submit}
      >
        {save.error && <Alert>{(save.error as ApiError).message}</Alert>}
      </ConfirmDialog>
    </div>
  );
}

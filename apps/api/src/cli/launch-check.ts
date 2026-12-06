import { loadDotEnv } from '../core/config/load-env';
import { envSchema } from '../core/config/env.schema';
import { launchReadiness } from '../core/config/launch-readiness';

loadDotEnv();

/**
 * Go-live check of the environment (docs/handover/RUNBOOK.md §Launch). Reads the same variables
 * as the server, never connects to anything and never prints secret values. Exits 1 when a
 * blocker remains, so it can gate a release.
 *   pnpm --filter @bijliwala/api launch:check
 */
function main(): number {
  const parsed = envSchema.safeParse(process.env);
  /* eslint-disable no-console */
  if (!parsed.success) {
    console.error('The environment is invalid:');
    for (const i of parsed.error.issues) console.error(`  - ${i.path.join('.')}: ${i.message}`);
    return 1;
  }
  const findings = launchReadiness(parsed.data);
  const blockers = findings.filter((f) => f.level === 'BLOCKER');
  for (const f of findings) console.log(`${f.level.padEnd(8)} ${f.code.padEnd(18)} ${f.message}`);
  console.log(
    blockers.length
      ? `\nNot ready for launch: ${blockers.length} blocker(s), ${findings.length - blockers.length} warning(s).`
      : `\nReady for launch${findings.length ? ` (${findings.length} warning(s) to review)` : ''}.`,
  );
  /* eslint-enable no-console */
  return blockers.length ? 1 : 0;
}

process.exit(main());

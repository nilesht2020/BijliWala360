import { EMPTY_SITE_SCRIPTS, type SiteScripts } from '@bijliwala/contracts';
import { CmsModule } from '../../src/modules/cms/cms.module';
import { SiteScriptsService } from '../../src/modules/cms/site-scripts.service';
import { GeographyModule } from '../../src/modules/geography/geography.module';
import { createTestApp, type TestApp } from '../setup/harness';

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <title>T</title>
    <script type="module" crossorigin src="/assets/index-a.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/b.js">
  </head>
  <body>
    <div id="root"><p>Static text</p></div>
  </body>
</html>`;

describe('Website header, body and footer scripts (FR-CMS-05)', () => {
  let t: TestApp;
  let superAdmin: string;
  const url = '/api/v1/admin/cms/site-scripts';
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const scripts: SiteScripts = {
    header: { enabled: true, code: '<script nonce="old">var a = "$& </head> </body>";</script>' },
    body: { enabled: true, code: '<noscript><iframe src="https://x.test/ns"></iframe></noscript>' },
    footer: { enabled: true, code: '<script async src="https://x.test/chat.js"></script>' },
  };

  beforeAll(async () => {
    t = await createTestApp({ imports: [GeographyModule, CmsModule] });
    superAdmin = await t.tokenFor({ roleCodes: ['SUPER_ADMIN'], permissions: ['cms.manage', 'cms.publish'] });
  });
  afterAll(async () => {
    await t?.close();
  });

  it('is for Super Admins only, even when another role may publish', async () => {
    const publisher = await t.tokenFor({
      roleCodes: ['CMS_EDITOR'],
      permissions: ['cms.manage', 'cms.publish'],
    });
    await t.http().get(url).expect(401);
    await t.http().get(url).set(bearer(publisher)).expect(403);
    await t.http().put(url).set(bearer(publisher)).send(scripts).expect(403);
  });

  it('adds nothing while no script is saved', async () => {
    const res = await t.http().get(url).set(bearer(superAdmin)).expect(200);
    expect(res.body.data).toEqual({ scripts: EMPTY_SITE_SCRIPTS, version: 0 });
    expect(await t.app.get(SiteScriptsService).decorate('/', PAGE)).toBeNull();
  });

  it('validates, versions and audits a save', async () => {
    const bad = { ...scripts, header: { enabled: true, code: '<script>oops' } };
    await t.http().put(url).set(bearer(superAdmin)).set('If-Match', '0').send(bad).expect(400);
    const saved = await t
      .http()
      .put(url)
      .set(bearer(superAdmin))
      .set('If-Match', '0')
      .send(scripts)
      .expect(200);
    expect(saved.body.data).toMatchObject({ scripts, version: 1 });
    const stale = await t
      .http()
      .put(url)
      .set(bearer(superAdmin))
      .set('If-Match', '0')
      .send(scripts)
      .expect(409);
    expect(stale.body.error.code).toBe('VERSION_MISMATCH');
    const audit = await t.connection.collection('audit_logs').findOne({ action: 'cms.scripts.update' });
    expect(audit?.after).toMatchObject({ footer: scripts.footer });
  });

  it('puts each box in its place on public pages, with a fresh nonce the policy allows', async () => {
    const service = t.app.get(SiteScriptsService);
    const page = await service.decorate('/about', PAGE);
    const html = page?.html ?? '';
    const csp = page?.headers['Content-Security-Policy'] ?? '';
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1] ?? '';
    expect(nonce.length).toBeGreaterThan(20);
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    // The app itself, its preloads and the pasted scripts all carry the nonce; an old one is replaced.
    expect(html).toContain(`<script nonce="${nonce}" type="module" crossorigin src="/assets/index-a.js">`);
    expect(html).toContain(`<link nonce="${nonce}" rel="modulepreload"`);
    expect(html).toContain(`<script nonce="${nonce}">var a = "$& </head> </body>";</script>`);
    expect(html).not.toContain('nonce="old"');
    expect(html).toContain('<meta name="site-scripts" content="on" />');
    const at = (s: string) => html.indexOf(s);
    expect(at('var a =')).toBeLessThan(at('<body>'));
    expect(at('<body>')).toBeLessThan(at('<noscript>'));
    expect(at('<noscript>')).toBeLessThan(at('<div id="root">'));
    expect(at('Static text')).toBeLessThan(at('chat.js'));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
    const again = await service.decorate('/about', PAGE);
    expect(again?.headers['Content-Security-Policy']).not.toBe(csp);
  });

  it('keeps scripts and the wider policy away from portals and sign-in pages', async () => {
    const service = t.app.get(SiteScriptsService);
    for (const path of [
      '/admin/users',
      '/Admin',
      '/login',
      '/reset-password',
      '/company',
      '/provider/onboarding',
    ]) {
      const page = await service.decorate(path, PAGE);
      expect(page?.headers).toEqual({});
      expect(page?.html).toContain('<meta name="site-scripts" content="off" />');
      expect(page?.html).not.toContain('chat.js');
      expect(page?.html).not.toContain('var a =');
    }
  });

  it('leaves out a box that is switched off, at once', async () => {
    const service = t.app.get(SiteScriptsService);
    const off = { ...scripts, footer: { ...scripts.footer, enabled: false } };
    await t.http().put(url).set(bearer(superAdmin)).set('If-Match', '1').send(off).expect(200);
    const page = await service.decorate('/', PAGE);
    expect(page?.html).toContain('var a =');
    expect(page?.html).not.toContain('chat.js');
  });
});

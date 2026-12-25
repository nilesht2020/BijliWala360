import { EMPTY_SITE_SCRIPTS, siteScriptsAllowedOn, siteScriptsSchema, snippetProblem } from './site-scripts';

const GTAG = `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  if (1 < 2) document.title = "<div>";
</script>`;
const GTM_BODY = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-X" height="0" width="0"></iframe></noscript>`;

describe('siteScriptsAllowedOn', () => {
  it.each(['/', '/about', '/services/hvac', '/advertise', '/become-a-provider', '/blog/admin'])(
    'allows %s',
    (p) => expect(siteScriptsAllowedOn(p)).toBe(true),
  );
  it.each([
    '/admin',
    '/ADMIN/users',
    '//admin',
    '/%61dmin/users',
    '/admin%2Fusers',
    '/login/company',
    '/reset-password',
    '/forgot-password/',
    '/provider/onboarding',
    '/company',
    '/advertiser/billing',
    '/app',
    '/%E0%A4%A',
  ])('keeps scripts off %s', (p) => expect(siteScriptsAllowedOn(p)).toBe(false));
});

describe('snippetProblem', () => {
  it('accepts the usual provider snippets', () => {
    expect(snippetProblem('header', GTAG)).toBeNull();
    expect(
      snippetProblem('header', '<meta name="google-site-verification" content="a=b on x=1" />'),
    ).toBeNull();
    expect(
      snippetProblem('header', '<script type="application/ld+json">{"@type":"Organization"}</script>'),
    ).toBeNull();
    expect(snippetProblem('body', GTM_BODY)).toBeNull();
    expect(
      snippetProblem(
        'footer',
        '<div id="chat"><p>Hi<br></p></div><script src="https://x.test/a.js"></script>',
      ),
    ).toBeNull();
    expect(snippetProblem('header', '')).toBeNull();
  });

  it.each([
    ['header', 'G-ABC123', /plain text/],
    ['header', '<script>let a = 1;', /<script> is not closed/],
    ['header', '<!-- note', /comment is not closed/],
    ['header', '<div></div>', /Body or Footer/],
    ['header', '<title>x</title>', /already has its own/],
    ['body', '</body>', /already has its own/],
    ['body', '<div><span></div>', /does not match/],
    ['footer', '<div>', /<div> is not closed/],
    ['footer', '<img src="x" onerror="go()">', /security policy/],
    ['footer', '<script src="https://x.test', /incomplete tag/],
  ] as const)('rejects %s %s', (slot, code, message) => {
    expect(snippetProblem(slot, code)).toMatch(message);
  });

  it('reports the box the problem is in', () => {
    const r = siteScriptsSchema.safeParse({
      ...EMPTY_SITE_SCRIPTS,
      footer: { enabled: false, code: '<div>' },
    });
    expect(r.error?.issues[0]?.path).toEqual(['footer', 'code']);
  });
});

import { SITE_CONTENT_KEYS } from '@bijliwala/contracts';
import { CmsService } from '../../src/modules/cms/cms.service';
import { CmsModule } from '../../src/modules/cms/cms.module';
import { SEED_MENUS } from '../../src/modules/cms/seed-pages';
import { GeographyModule, GeographyService } from '../../src/modules/geography/geography.module';
import { createTestApp, type TestApp } from '../setup/harness';
import { pngHeader } from '../support/ad-images';

/** Phase 9: geography masters (SRS §18.3) and the website CMS (SRS §18.4, FR-WEB-01). */
describe('Geography masters and CMS', () => {
  let t: TestApp;
  let geoAdmin: string;
  let editor: string;
  let publisher: string;
  let outsider: string;
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const api = (path: string) => `/api/v1${path}`;

  beforeAll(async () => {
    t = await createTestApp({ imports: [GeographyModule, CmsModule] });
    await t.app.get(CmsService).seed(); // seeds geography first, then menus and pages
    geoAdmin = await t.tokenFor({ permissions: ['geo.manage'] });
    editor = await t.tokenFor({ permissions: ['cms.manage'] });
    publisher = await t.tokenFor({ permissions: ['cms.manage', 'cms.publish'] });
    outsider = await t.tokenFor({ permissions: ['company.read'] });
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('geography', () => {
    it('serves the seeded states, districts, cities and PIN codes publicly', async () => {
      const states = (await t.http().get(api('/public/geo/states')).expect(200)).body.data as Array<{
        id: string;
        gstStateCode: string;
        name: string;
      }>;
      expect(states).toHaveLength(36);
      const mh = states.find((s) => s.gstStateCode === '27')!;
      expect(mh.name).toBe('Maharashtra');

      const districts = (
        await t
          .http()
          .get(api(`/public/geo/states/${mh.id}/districts`))
          .expect(200)
      ).body.data as Array<{ id: string; name: string }>;
      const pune = districts.find((d) => d.name === 'Pune')!;
      const cities = (
        await t
          .http()
          .get(api(`/public/geo/districts/${pune.id}/cities`))
          .expect(200)
      ).body.data as Array<{ name: string; slug: string }>;
      expect(cities.map((c) => c.name)).toEqual(expect.arrayContaining(['Pune', 'Pimpri-Chinchwad']));

      const byCode = await t.http().get(api('/public/geo/cities?stateCode=27&q=nav')).expect(200);
      expect(byCode.body.data.map((c: { name: string }) => c.name)).toEqual(['Navi Mumbai']);

      const pin = await t.http().get(api('/public/geo/pincodes/411001')).expect(200);
      expect(pin.body.data).toMatchObject({
        pinCode: '411001',
        state: { name: 'Maharashtra', gstStateCode: '27' },
        district: { name: 'Pune' },
        city: { name: 'Pune' },
      });
      await t.http().get(api('/public/geo/pincodes/999999')).expect(404);
      await t.http().get(api('/public/geo/pincodes/abc')).expect(404);
    });

    it('lets geo admins add districts and cities, and forbids everyone else', async () => {
      const mh = (await t.http().get(api('/public/geo/states')).expect(200)).body.data.find(
        (s: { gstStateCode: string }) => s.gstStateCode === '27',
      );
      await t
        .http()
        .post(api('/admin/geo/districts'))
        .set(bearer(outsider))
        .send({ stateId: mh.id, name: 'Satara' })
        .expect(403);
      const d = await t
        .http()
        .post(api('/admin/geo/districts'))
        .set(bearer(geoAdmin))
        .send({ stateId: mh.id, name: 'Satara' })
        .expect(201);
      await t
        .http()
        .post(api('/admin/geo/districts'))
        .set(bearer(geoAdmin))
        .send({ stateId: mh.id, name: '  satara ' })
        .expect(409);
      const c = await t
        .http()
        .post(api('/admin/geo/cities'))
        .set(bearer(geoAdmin))
        .send({
          stateId: mh.id,
          districtId: d.body.data.id,
          name: 'Karad',
          location: { lat: 17.28, lng: 74.18 },
        })
        .expect(201);
      expect(c.body.data).toMatchObject({
        name: 'Karad',
        slug: 'karad',
        location: { lat: 17.28, lng: 74.18 },
      });
      // Deactivated cities disappear from public pickers but stay for admins.
      await t
        .http()
        .patch(api(`/admin/geo/cities/${c.body.data.id}`))
        .set(bearer(geoAdmin))
        .send({ isActive: false })
        .expect(200);
      const pub = await t
        .http()
        .get(api(`/public/geo/districts/${d.body.data.id}/cities`))
        .expect(200);
      expect(pub.body.data).toEqual([]);
      const adm = await t
        .http()
        .get(api(`/admin/geo/cities?districtId=${d.body.data.id}`))
        .set(bearer(geoAdmin))
        .expect(200);
      expect(adm.body.data).toHaveLength(1);
    });

    it('imports a CSV idempotently and reports bad rows', async () => {
      const csv = [
        'state_gst_code,district,city,pin_code,lat,lng',
        '24,Surat,Surat,395007,21.17,72.83', // existing district and city, new PIN
        '24,Navsari,Navsari,396445,20.95,72.92',
        '24,Navsari,Bilimora,396321,,',
        '"24","Navsari","Bilimora",396321,,', // duplicate row: no second city
        '99,Nowhere,Nowhere,100001,,',
        '24,X,,12345,,',
      ].join('\r\n');
      const dry = await t
        .http()
        .post(api('/admin/geo/import'))
        .set(bearer(geoAdmin))
        .send({ csv, dryRun: true })
        .expect(201);
      expect(dry.body.data).toMatchObject({
        dryRun: true,
        districtsCreated: 1,
        citiesCreated: 2,
        pinCodesCreated: 3,
      });
      await t.http().get(api('/public/geo/pincodes/396445')).expect(404);

      const run = await t
        .http()
        .post(api('/admin/geo/import'))
        .set(bearer(geoAdmin))
        .send({ csv })
        .expect(201);
      expect(run.body.data).toMatchObject({ districtsCreated: 1, citiesCreated: 2, pinCodesCreated: 3 });
      expect(run.body.data.errors.map((e: { row: number }) => e.row)).toEqual([6, 7]);
      const again = await t
        .http()
        .post(api('/admin/geo/import'))
        .set(bearer(geoAdmin))
        .send({ csv })
        .expect(201);
      expect(again.body.data).toMatchObject({
        districtsCreated: 0,
        citiesCreated: 0,
        pinCodesCreated: 0,
        pinCodesUpdated: 3,
      });
      const pin = await t.http().get(api('/public/geo/pincodes/396321')).expect(200);
      expect(pin.body.data).toMatchObject({ district: { name: 'Navsari' }, city: { name: 'Bilimora' } });
      await t.http().post(api('/admin/geo/import')).set(bearer(editor)).send({ csv }).expect(403);
    });

    it('resolves and backfills address ids from text', async () => {
      const geo = t.app.get(GeographyService);
      const ids = await geo.resolveAddress({ city: ' navi  mumbai ', stateCode: '27', pincode: '400703' });
      expect(ids.stateId).toBeDefined();
      expect(ids.cityId).toBeDefined();
      expect(ids.districtId).toBeDefined();
      const db = t.connection;
      const { insertedId } = await db.collection('companies').insertOne({
        address: { line1: 'Plot 4', city: 'Pune', state: 'Maharashtra', stateCode: '27', pincode: '411001' },
      });
      const { insertedId: unknown } = await db
        .collection('companies')
        .insertOne({ address: { line1: 'x', city: 'Atlantis', state: 'Nowhere', pincode: '100001' } });
      const res = await geo.backfillAddresses();
      expect(res.updated).toBeGreaterThanOrEqual(2);
      const linked = await db.collection('companies').findOne({ _id: insertedId });
      expect(linked?.address).toMatchObject({ stateId: expect.any(String), cityId: expect.any(String) });
      const unresolved = await db.collection('companies').findOne({ _id: unknown });
      expect(unresolved?.address.stateId).toBeNull(); // marked, so it is not retried every day
      expect((await geo.backfillAddresses()).updated).toBe(0);
    });
  });

  describe('CMS', () => {
    it('serves the seeded public pages, menus and site settings', async () => {
      const about = await t.http().get(api('/public/cms/page?path=/about')).expect(200);
      expect(about.body.data).toMatchObject({ slug: 'about', path: '/about', title: 'About BijliWala360' });
      expect(about.headers['cache-control']).toContain('max-age=60');
      expect(about.headers.etag).toBeDefined();
      const city = await t.http().get(api('/public/cms/page?path=/locations/pune/')).expect(200);
      expect(city.body.data).toMatchObject({ type: 'CITY', cityId: expect.any(String) });
      // Home is seeded as a draft: the coded home page stays until an editor publishes it.
      await t.http().get(api('/public/cms/page?path=/')).expect(404);
      await t.http().get(api('/public/cms/page?path=/admin/users')).expect(404);

      for (const slug of [
        'about',
        'services',
        'technical-manpower',
        'electrical-services',
        'plumbing-services',
        'hvac-services',
        'civil-mechanical-services',
        'industrial-manpower',
        'industries',
        'locations',
        'hire-manpower',
        'register-as-technician',
        'register-as-vendor',
        'advertiser-registration',
        'contact',
        'faqs',
        'privacy-policy',
        'terms-and-conditions',
      ])
        await t
          .http()
          .get(api(`/public/cms/page?path=/${slug}`))
          .expect(200);

      const site = await t.http().get(api('/public/site')).expect(200);
      expect(site.body.data.header.map((i: { label: string }) => i.label)).toEqual(['Services']);
      expect(site.body.data.contact.email).toBeDefined();
      const cities = await t.http().get(api('/public/cms/city-pages')).expect(200);
      expect(cities.body.data.map((c: { name: string }) => c.name)).toEqual(
        expect.arrayContaining(['Pune', 'Mumbai', 'Bengaluru']),
      );
    });

    it('drafts, publishes, versions and unpublishes a page; visitors only see published content', async () => {
      await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(outsider))
        .send({ slug: 'careers', title: 'Careers' })
        .expect(403);
      const created = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({
          slug: 'careers',
          title: 'Careers',
          blocks: [
            { type: 'hero', heading: 'Work with us' },
            {
              type: 'richText',
              html: '<p onclick="x()">Join <script>alert(1)</script><a href="javascript:x">us</a></p>',
            },
            { type: 'adSlot', placementId: 'AD_CATEGORY_TOP' },
          ],
        })
        .expect(201);
      const page = created.body.data;
      expect(page.status).toBe('DRAFT');
      expect(page.draft.blocks.map((b: { id: string }) => b.id)).toEqual(['b1', 'b2', 'b3']);
      expect(page.draft.blocks[1].html).toBe('<p>Join <a>us</a></p>'); // sanitised on save
      await t.http().get(api('/public/cms/page?path=/careers')).expect(404);

      // Slugs: unique, and app paths are reserved.
      await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'careers', title: 'x' })
        .expect(409);
      const reserved = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'admin/x', title: 'x' })
        .expect(409);
      expect(reserved.body.error.code).toBe('SLUG_TAKEN');
      await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({
          slug: 'x',
          title: 'x',
          blocks: [{ type: 'cta', heading: 'h', buttonLabel: 'b', buttonHref: 'javascript:x' }],
        })
        .expect(400);

      // Editors cannot publish; publishers can.
      await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/publish`))
        .set(bearer(editor))
        .expect(403);
      const pub1 = await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/publish`))
        .set(bearer(publisher))
        .expect(200);
      expect(pub1.body.data).toMatchObject({ status: 'PUBLISHED', hasUnpublishedChanges: false });
      const live = await t.http().get(api('/public/cms/page?path=/careers')).expect(200);
      expect(live.body.data.blocks[0].heading).toBe('Work with us');
      expect(
        await t.connection.collection('outbox_events').countDocuments({ type: 'cms.page_published' }),
      ).toBe(1);

      // Saving the draft does not change the live page.
      const saved = await t
        .http()
        .patch(api(`/admin/cms/pages/${page.id}`))
        .set(bearer(editor))
        .set('If-Match', String(pub1.body.data.version))
        .send({ blocks: [{ type: 'hero', heading: 'We are hiring' }] })
        .expect(200);
      expect(saved.body.data.hasUnpublishedChanges).toBe(true);
      // A stale If-Match is refused.
      await t
        .http()
        .patch(api(`/admin/cms/pages/${page.id}`))
        .set(bearer(editor))
        .set('If-Match', String(pub1.body.data.version))
        .send({ title: 'Stale' })
        .expect(409);
      expect(
        (await t.http().get(api('/public/cms/page?path=/careers')).expect(200)).body.data.blocks[0].heading,
      ).toBe('Work with us');
      await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/publish`))
        .set(bearer(publisher))
        .expect(200);
      expect(
        (await t.http().get(api('/public/cms/page?path=/careers')).expect(200)).body.data.blocks[0].heading,
      ).toBe('We are hiring');

      const versions = await t
        .http()
        .get(api(`/admin/cms/pages/${page.id}/versions`))
        .set(bearer(editor))
        .expect(200);
      expect(
        versions.body.data.map((v: { publishNo: number; blockCount: number }) => [v.publishNo, v.blockCount]),
      ).toEqual([
        [2, 1],
        [1, 3],
      ]);
      const restored = await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/versions/1/restore`))
        .set(bearer(editor))
        .expect(200);
      expect(restored.body.data.draft.blocks).toHaveLength(3);
      expect(restored.body.data.hasUnpublishedChanges).toBe(true);

      // Unpublish: gone for visitors, kept for editors; it can no longer be deleted.
      await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/unpublish`))
        .set(bearer(publisher))
        .expect(200);
      await t.http().get(api('/public/cms/page?path=/careers')).expect(404);
      await t
        .http()
        .post(api(`/admin/cms/pages/${page.id}/unpublish`))
        .set(bearer(publisher))
        .expect(422);
      await t
        .http()
        .delete(api(`/admin/cms/pages/${page.id}`))
        .set(bearer(editor))
        .expect(422);

      // A never-published page can be deleted.
      const tmp = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'tmp', title: 'Tmp' })
        .expect(201);
      await t
        .http()
        .delete(api(`/admin/cms/pages/${tmp.body.data.id}`))
        .set(bearer(editor))
        .expect(204);
      await t
        .http()
        .get(api(`/admin/cms/pages/${tmp.body.data.id}`))
        .set(bearer(editor))
        .expect(404);
    });

    it('protects built-in page addresses and checks images and cities before publishing', async () => {
      const list = await t.http().get(api('/admin/cms/pages?q=about')).set(bearer(editor)).expect(200);
      const about = list.body.data.find((p: { slug: string }) => p.slug === 'about');
      await t
        .http()
        .patch(api(`/admin/cms/pages/${about.id}`))
        .set(bearer(editor))
        .send({ slug: 'about-us' })
        .expect(400);

      const city = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'locations/nowhere', type: 'CITY', title: 'Nowhere' })
        .expect(201);
      const noCity = await t
        .http()
        .post(api(`/admin/cms/pages/${city.body.data.id}/publish`))
        .set(bearer(publisher))
        .expect(422);
      expect(noCity.body.error.code).toBe('CMS_BLOCK_INVALID');

      const missing = '64b000000000000000000099';
      const img = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'gallery', title: 'Gallery', blocks: [{ type: 'image', mediaId: missing }] })
        .expect(201);
      await t
        .http()
        .post(api(`/admin/cms/pages/${img.body.data.id}/publish`))
        .set(bearer(publisher))
        .expect(422);

      // Upload a real image (intent → PUT → complete), use it, publish, and fetch it publicly.
      const bytes = pngHeader(800, 400);
      const intent = await t
        .http()
        .post(api('/admin/cms/media/upload-intent'))
        .set(bearer(editor))
        .send({
          fileName: 'hero.png',
          mimeType: 'image/png',
          sizeBytes: bytes.length,
          alt: 'Hero',
          tags: ['home'],
        })
        .expect(201);
      await t.http().put(intent.body.data.uploadUrl).set(intent.body.data.headers).send(bytes).expect(200);
      const ready = await t
        .http()
        .post(api(`/admin/cms/media/${intent.body.data.media.id}/complete`))
        .set(bearer(editor));
      expect(ready.status).toBe(200);
      expect(ready.body.data).toMatchObject({ status: 'READY', width: 800, height: 400 });
      const mediaId = ready.body.data.id as string;
      await t
        .http()
        .patch(api(`/admin/cms/pages/${img.body.data.id}`))
        .set(bearer(editor))
        .send({ blocks: [{ type: 'image', mediaId, alt: 'Hero' }] })
        .expect(200);
      await t
        .http()
        .post(api(`/admin/cms/pages/${img.body.data.id}/publish`))
        .set(bearer(publisher))
        .expect(200);
      const file = await t
        .http()
        .get(api(`/public/cms/media/${mediaId}`))
        .expect(200);
      expect(file.headers['content-type']).toBe('image/png');
      const alt = await t
        .http()
        .patch(api(`/admin/cms/media/${mediaId}`))
        .set(bearer(editor))
        .send({ alt: 'Crew at work' })
        .expect(200);
      expect(alt.body.data.alt).toBe('Crew at work');
      const lib = await t.http().get(api('/admin/cms/media?tag=home')).set(bearer(editor)).expect(200);
      expect(lib.body.data.map((m: { id: string }) => m.id)).toContain(mediaId);
    });

    it('duplicates a site content page: hidden first, then published at its own address', async () => {
      const cms = t.app.get(CmsService);
      const data = {
        seo: { title: 'Pune electricians', description: 'Crews in Pune', keywords: 'electrician pune' },
        hero: { title: 'Electricians in **Pune**' },
      };
      const body = { template: 'electrical-services', name: 'Pune', slug: 'electricians-pune', data };
      const post = (b: object, token = publisher) =>
        t.http().post(api('/admin/cms/site-pages')).set(bearer(token)).send(b);
      const publicPage = async (path: string) =>
        (await t.http().get(api('/public/site-page')).query({ path }).expect(200)).body.data.page;

      await post(body, editor).expect(403);
      const made = (await post(body).expect(201)).body.data;
      expect(made).toMatchObject({ published: false, path: '/electricians-pune', version: 1, data });
      expect(await publicPage('/electricians-pune')).toBeNull();
      expect(await cms.sitemapXml()).not.toContain('electricians-pune');

      // Addresses of the site's own pages, portals and other pages are refused.
      for (const slug of ['about', 'home', 'electricians-pune']) {
        const r = await post({ ...body, slug }).expect(409);
        expect(r.body.error.code).toBe('SLUG_TAKEN');
      }
      for (const slug of ['admin/x', 'preview', 'services/solar', 'blog/x', 'Bad Slug'])
        await post({ ...body, slug }).expect(400);
      await post({ ...body, slug: 'x', template: 'blog' }).expect(400);
      await post({ ...body, slug: 'x', data: { href: 'javascript:alert(1)' } }).expect(400);
      // The page builder cannot take the address either.
      const cmsPage = await t
        .http()
        .post(api('/admin/cms/pages'))
        .set(bearer(editor))
        .send({ slug: 'electricians-pune', type: 'STATIC', title: 'Clash', blocks: [] })
        .expect(409);
      expect(cmsPage.body.error.code).toBe('SLUG_TAKEN');

      const save = (version: number, slug = 'pune/electricians') =>
        t
          .http()
          .put(api(`/admin/cms/site-pages/${made.id}`))
          .set(bearer(publisher))
          .set('If-Match', String(version))
          .send({ name: 'Pune', slug, published: true, data });
      expect((await save(1).expect(200)).body.data).toMatchObject({ published: true, version: 2 });
      await save(1).expect(409); // stale
      await save(2, 'about').expect(409); // taken
      expect(await publicPage('/pune/electricians')).toEqual({
        template: 'electrical-services',
        slug: 'pune/electricians',
        data,
      });
      expect(await publicPage('/electricians-pune')).toBeNull();
      expect(await cms.sitemapXml()).toContain('/pune/electricians</loc>');
      const snap = await cms.seoSnapshot('/pune/electricians');
      expect(snap?.head).toContain('<title>Pune electricians');
      expect(snap?.head).toContain('content="electrician pune"');
      // The original is untouched.
      expect(
        (await t.http().get(api('/public/site-content/electrical-services')).expect(200)).body.data.data,
      ).toBeNull();

      const list = await t.http().get(api('/admin/cms/site-pages')).set(bearer(editor)).expect(200);
      expect(list.body.data).toHaveLength(1);
      const del = (token: string) =>
        t
          .http()
          .delete(api(`/admin/cms/site-pages/${made.id}`))
          .set(bearer(token));
      await del(editor).expect(403);
      await del(publisher).expect(204);
      await del(publisher).expect(404);
      expect(await publicPage('/pune/electricians')).toBeNull();
    });

    it('edits menus with optimistic concurrency', async () => {
      const menu = await t.http().get(api('/admin/cms/menus/footer-legal')).set(bearer(editor)).expect(200);
      const items = [...menu.body.data.items, { label: 'Refunds', href: '/refund-policy', children: [] }];
      await t
        .http()
        .put(api('/admin/cms/menus/FOOTER_LEGAL'))
        .set(bearer(editor))
        .set('If-Match', String(menu.body.data.version))
        .send({ items })
        .expect(200);
      await t
        .http()
        .put(api('/admin/cms/menus/FOOTER_LEGAL'))
        .set(bearer(editor))
        .set('If-Match', String(menu.body.data.version))
        .send({ items })
        .expect(409);
      await t
        .http()
        .put(api('/admin/cms/menus/FOOTER_LEGAL'))
        .set(bearer(editor))
        .send({ items: [{ label: 'Bad', href: 'javascript:alert(1)' }] })
        .expect(400);
      await t.http().get(api('/admin/cms/menus/SIDEBAR')).set(bearer(editor)).expect(404);
      const site = await t.http().get(api('/public/site')).expect(200);
      expect(site.body.data.footerLegal.map((i: { label: string }) => i.label)).toContain('Refunds');
    });

    it('lets website staff manage the footer social and app links, and nothing else', async () => {
      const social = await t.http().get(api('/admin/cms/site-links/social')).set(bearer(editor)).expect(200);
      expect(social.body.data).toMatchObject({ key: 'site.social', value: [] });
      const links = [{ label: 'Instagram', href: 'https://instagram.com/bijliwala360' }];
      // Saving goes live, so a plain editor may not; a publisher may.
      await t
        .http()
        .put(api('/admin/cms/site-links/social'))
        .set(bearer(editor))
        .send({ value: links })
        .expect(403);
      await t
        .http()
        .put(api('/admin/cms/site-links/social'))
        .set(bearer(publisher))
        .set('If-Match', String(social.body.data.version))
        .send({ value: links })
        .expect(200);
      await t
        .http()
        .put(api('/admin/cms/site-links/social'))
        .set(bearer(publisher))
        .set('If-Match', String(social.body.data.version))
        .send({ value: links })
        .expect(409);
      await t
        .http()
        .put(api('/admin/cms/site-links/social'))
        .set(bearer(publisher))
        .send({ value: [{ label: 'Bad', href: 'javascript:alert(1)' }] })
        .expect(400);

      await t
        .http()
        .put(api('/admin/cms/site-links/apps'))
        .set(bearer(publisher))
        .send({ value: { appStore: '', playStore: 'https://play.google.com/store/apps/details?id=x' } })
        .expect(200);
      await t
        .http()
        .put(api('/admin/cms/site-links/apps'))
        .set(bearer(publisher))
        .send({ value: { appStore: 'http://insecure.example', playStore: '' } })
        .expect(400);

      // Only these two settings are reachable here.
      await t.http().get(api('/admin/cms/site-links/otp')).set(bearer(publisher)).expect(404);
      await t.http().get(api('/admin/cms/site-links/social')).set(bearer(outsider)).expect(403);

      const site = (await t.http().get(api('/public/site')).expect(200)).body.data;
      expect(site.social).toEqual(links);
      expect(site.appLinks).toEqual({
        appStore: '',
        playStore: 'https://play.google.com/store/apps/details?id=x',
      });
    });

    it('saves, cleans, versions and resets site content (FR-CMS-04)', async () => {
      const headerFooter = {
        announcement: {
          enabled: true,
          badge: 'PAN-INDIA',
          text: 'Verified crews in **36 States**',
          links: [{ label: 'Advertise with Us', href: '/advertise' }],
        },
        tagline: 'Workforce & Field Ops',
        footer: {
          blurb: 'Technical manpower across India.',
          badges: ['GST Ready'],
          copyright: '© {year} Test',
        },
      };
      const list = await t.http().get(api('/admin/cms/site-content')).set(bearer(editor)).expect(200);
      expect(list.body.data.map((r: { key: string }) => r.key)).toEqual([...SITE_CONTENT_KEYS]);
      expect(list.body.data.find((r: { key: string }) => r.key === 'about')).toMatchObject({
        label: 'About',
        path: '/about',
      });
      expect(list.body.data.every((r: { customised: boolean }) => !r.customised)).toBe(true);
      const unsaved = await t.http().get(api('/public/site-content/privacy-policy')).expect(200);
      expect(unsaved.body.data).toMatchObject({ key: 'privacy-policy', data: null, version: 0 });
      await t.http().get(api('/public/site-content/careers')).expect(404);

      // Saving goes live, so editors without the publish permission cannot.
      await t
        .http()
        .put(api('/admin/cms/site-content/header-footer'))
        .set(bearer(editor))
        .send(headerFooter)
        .expect(403);
      await t
        .http()
        .put(api('/admin/cms/site-content/header-footer'))
        .set(bearer(publisher))
        .set('If-Match', '0')
        .send(headerFooter)
        .expect(200);
      const site = await t.http().get(api('/public/site')).expect(200);
      expect(site.body.data.headerFooter.announcement.text).toBe('Verified crews in **36 States**');
      // A stale version is refused.
      await t
        .http()
        .put(api('/admin/cms/site-content/header-footer'))
        .set(bearer(publisher))
        .set('If-Match', '0')
        .send(headerFooter)
        .expect(409);
      // Unknown fields and unsafe links are refused.
      const bad = await t
        .http()
        .put(api('/admin/cms/site-content/header-footer'))
        .set(bearer(publisher))
        .send({ ...headerFooter, tagline: undefined, extra: 1 })
        .expect(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');

      const legal = {
        seo: { title: 'Privacy policy', description: 'How we use data.' },
        badge: 'Legal',
        effectiveDate: '1 January 2027',
        title: 'Privacy policy',
        intro: 'Intro with <strong>bold</strong><script>alert(1)</script>',
        notice: 'Notice',
        sections: [
          {
            anchor: 'scope',
            toc: 'Scope',
            heading: 'Scope',
            html: '<p onclick="x()">Hello <a href="javascript:alert(1)">bad</a></p>',
            cards: [{ title: 'A', text: 'B' }],
          },
        ],
        sideCard: { badge: 'Help', title: 'Ask us', html: 'Write to us.', actions: [] },
      };
      const saved = await t
        .http()
        .put(api('/admin/cms/site-content/privacy-policy'))
        .set(bearer(publisher))
        .send(legal)
        .expect(200);
      expect(saved.body.data.version).toBe(1);
      expect(saved.body.data.data.intro).toBe('Intro with <strong>bold</strong>');
      expect(saved.body.data.data.sections[0]).toMatchObject({
        html: '<p>Hello <a>bad</a></p>',
        chips: [],
      });
      await t
        .http()
        .put(api('/admin/cms/site-content/privacy-policy'))
        .set(bearer(publisher))
        .send({ ...legal, sections: [legal.sections[0], legal.sections[0]] })
        .expect(400);

      const reset = await t
        .http()
        .delete(api('/admin/cms/site-content/privacy-policy'))
        .set(bearer(publisher))
        .expect(200);
      expect(reset.body.data).toMatchObject({ data: null, version: 0 });
      const audit = await t.connection
        .collection('audit_logs')
        .find({ entityType: 'CmsSiteContent' })
        .toArray();
      expect(audit.map((a) => a.action).sort()).toEqual([
        'cms.content.reset',
        'cms.content.update',
        'cms.content.update',
      ]);
    });

    it('saves the text of a designed page such as About, checking links and keeping text plain', async () => {
      const about = {
        seo: { title: '  About us  ', description: 'Who we are', keywords: 'field crews, electricians' },
        hero: { title: 'About <b>BijliWala360</b>', primaryCta: { label: 'Hire', href: '/request-a-quote' } },
        trades: ['Electricians', 'Plumbers'],
        pillars: [{ title: 'Verification first', text: 'Checked', icon: 'shield' }],
      };
      await t.http().put(api('/admin/cms/site-content/about')).set(bearer(editor)).send(about).expect(403);
      const saved = await t
        .http()
        .put(api('/admin/cms/site-content/about'))
        .set(bearer(publisher))
        .set('If-Match', '0')
        .send(about)
        .expect(200);
      expect(saved.body.data.version).toBe(1);
      // Text is trimmed but never treated as HTML: the page renders it as text.
      expect(saved.body.data.data.seo.title).toBe('About us');
      expect(saved.body.data.data.hero.title).toBe('About <b>BijliWala360</b>');
      const live = await t.http().get(api('/public/site-content/about')).expect(200);
      expect(live.body.data.data.trades).toEqual(['Electricians', 'Plumbers']);
      // Search engines get the designed page's title, never a CMS page published at the same address.
      const cms = t.app.get(CmsService);
      const snap = await cms.seoSnapshot('/about');
      expect(snap?.head).toContain('<title>About us');
      expect(snap?.head).toContain('content="Who we are"');
      expect(snap?.head).toContain('<meta name="keywords" content="field crews, electricians">');
      expect(snap?.body).toBe('');

      for (const bad of [
        { ...about, hero: { ...about.hero, primaryCta: { label: 'x', href: 'javascript:alert(1)' } } },
        { ...about, hero: null },
        { ...about, 'bad key': 'x' },
        [about],
      ]) {
        const r = await t
          .http()
          .put(api('/admin/cms/site-content/about'))
          .set(bearer(publisher))
          .send(bad)
          .expect(400);
        expect(r.body.error.code).toBe('VALIDATION_FAILED');
      }
      await t.http().delete(api('/admin/cms/site-content/about')).set(bearer(publisher)).expect(200);
      const back = await t.http().get(api('/public/site-content/about')).expect(200);
      expect(back.body.data).toMatchObject({ data: null, version: 0 });
      expect(await cms.seoSnapshot('/how-it-works')).toBeNull();
    });

    it('refreshes never-edited starter menus on seed but keeps admin-edited ones', async () => {
      // A database seeded by an older release still holds that release's starter header (version 0).
      await t.connection
        .collection('cms_menus')
        .updateOne(
          { key: 'HEADER' },
          { $set: { items: [{ label: 'Old link', href: '/old', children: [] }] } },
        );
      const cms = t.app.get(CmsService);
      await cms.seed();
      const header = await cms.getMenu('HEADER');
      expect(header.version).toBe(0);
      expect(header.items.map((i) => i.label)).toEqual(SEED_MENUS.HEADER.map((i) => i.label));
      // FOOTER_LEGAL was saved by an editor in the previous test, so the seed leaves it alone.
      const legal = await cms.getMenu('FOOTER_LEGAL');
      expect(legal.items.map((i) => i.label)).toContain('Refunds');
    });

    it('renders SEO snapshots, the sitemap and robots.txt', async () => {
      const cms = t.app.get(CmsService);
      const snap = await cms.seoSnapshot('/faqs');
      expect(snap?.head).toContain('<title>Frequently asked questions | BijliWala360</title>');
      expect(snap?.head).toContain('rel="canonical" href="https://www.bijliwala.in/faqs"');
      expect(snap?.body).toContain('<h1>Frequently asked questions</h1>');
      expect(await cms.seoSnapshot('/careers')).toBeNull(); // unpublished above
      expect(await cms.seoSnapshot('/admin')).toBeNull();

      const sitemap = await t.http().get(api('/public/cms/sitemap.xml')).expect(200);
      expect(sitemap.headers['content-type']).toContain('application/xml');
      expect(sitemap.text).toContain('<loc>https://www.bijliwala.in/about</loc>');
      expect(sitemap.text).toContain('<loc>https://www.bijliwala.in/</loc>');
      expect(sitemap.text).not.toContain('/careers');
      const robots = await t.http().get(api('/public/cms/robots.txt')).expect(200);
      expect(robots.text).toContain('Disallow: /admin');
      expect(robots.text).toContain('Sitemap: https://www.bijliwala.in/sitemap.xml');
    });
  });

  it('gives service pages their Catalogue title and description for search engines', async () => {
    const cms = t.app.get(CmsService);
    await t.connection.collection('service_categories').insertOne({
      name: 'Lift Maintenance',
      slug: 'lift-maintenance',
      previousSlugs: ['elevators'],
      level: 1,
      parentId: null,
      ancestors: [],
      displayOrder: 0,
      isActive: true,
      description: 'Lift technicians',
      page: { hero: { headline: 'Certified **lift** technicians', intro: 'AMC and breakdown cover' } },
    });
    const fromPage = await cms.seoSnapshot('/services/lift-maintenance');
    expect(fromPage?.head).toContain('<title>Certified lift technicians');
    expect(fromPage?.head).toContain('content="AMC and breakdown cover"');
    expect(fromPage?.head).toContain('/services/lift-maintenance"');

    await t.connection
      .collection('service_categories')
      .updateOne(
        { slug: 'lift-maintenance' },
        { $set: { seo: { title: 'Lift AMC', description: 'Lift crews' } } },
      );
    const fromSeo = await cms.seoSnapshot('/services/elevators');
    expect(fromSeo?.head).toContain('<title>Lift AMC');
    // A former address points search engines at the current one.
    expect(fromSeo?.head).toContain('/services/lift-maintenance"');
    expect(await cms.seoSnapshot('/services/no-such-service')).toBeNull();
  });
});

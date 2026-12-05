import {
  AD_STATUS_ACTIONS,
  AD_STATUS_ACTION_PERMISSIONS,
  AD_WRITE_PERMISSIONS,
  PERMISSIONS,
  SYSTEM_ROLES,
  isAdSettingKey,
  AD_PAGES,
  AD_PLACEMENT_IDS,
  AD_PLACEMENT_REGISTRY,
  adCampaignInputSchema,
  adPackageEstimate,
  adPackageInputSchema,
  inclusiveDays,
  adScheduleSchema,
  adStatusChangeSchema,
  adTargetingSchema,
  advertisementInputSchema,
  destinationUrlProblem,
  placementDefinition,
} from './index';

const validAd = {
  title: 'Monsoon cable offer',
  adType: 'IMAGE_BANNER',
  creative: { assetId: 'a'.repeat(24), altText: 'Cable drums on a site' },
  destinationUrl: 'https://example.com/offer?utm_source=bijliwala',
  placementIds: ['AD_HOME_TOP'],
  schedule: { startAt: '2026-12-01T00:00:00.000Z', endAt: '2026-12-31T00:00:00.000Z' },
};

describe('placement registry', () => {
  it('has exactly one definition per placement id', () => {
    expect(AD_PLACEMENT_REGISTRY.map((p) => p.placementId).sort()).toEqual([...AD_PLACEMENT_IDS].sort());
  });

  it('has sane defaults', () => {
    for (const p of AD_PLACEMENT_REGISTRY) {
      expect(p.defaults.maxAds).toBeGreaterThanOrEqual(1);
      expect(p.defaults.allowedFormats.length).toBeGreaterThan(0);
      expect(p.defaults.supportedDevices.length).toBeGreaterThan(0);
      for (const page of p.pages) expect(AD_PAGES).toContain(page);
    }
    expect(placementDefinition('AD_HOME_TOP')?.name).toBeDefined();
    expect(placementDefinition('AD_ARTICLE_TOP')).toBeUndefined();
  });
});

describe('destination URL policy', () => {
  it.each(['https://example.com', 'https://shop.example.co.in/p/1?x=2#y', 'https://example.com:443/a'])(
    'accepts %s',
    (url) => expect(destinationUrlProblem(url)).toBeNull(),
  );

  it.each([
    'http://example.com',
    'javascript:alert(1)',
    'https://user:pw@example.com',
    'https://localhost/x',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://intranet/x',
    'https://printer.local/x',
    'https://example.com:8443/x',
    'not a url',
    `https://example.com/${'a'.repeat(2100)}`,
  ])('rejects %s', (url) => expect(destinationUrlProblem(url)).not.toBeNull());
});

describe('advertisement input', () => {
  it('accepts a minimal banner and applies defaults', () => {
    const parsed = advertisementInputSchema.parse(validAd);
    expect(parsed.priority).toBe(50);
    expect(parsed.rotationWeight).toBe(1);
    expect(parsed.schedule.startAt).toBeInstanceOf(Date);
  });

  it('requires native content for native ads', () => {
    const res = advertisementInputSchema.safeParse({ ...validAd, adType: 'NATIVE' });
    expect(res.success).toBe(false);
    const ok = advertisementInputSchema.safeParse({
      ...validAd,
      adType: 'NATIVE',
      native: { headline: 'Save 20%', body: 'Copper wire for pros.', ctaLabel: 'Shop now' },
    });
    expect(ok.success).toBe(true);
  });

  it('rejects VIDEO, unknown placements, duplicates and unknown fields', () => {
    expect(advertisementInputSchema.safeParse({ ...validAd, adType: 'VIDEO' }).success).toBe(false);
    expect(advertisementInputSchema.safeParse({ ...validAd, placementIds: ['AD_HEADER'] }).success).toBe(
      false,
    );
    expect(
      advertisementInputSchema.safeParse({ ...validAd, placementIds: ['AD_FOOTER', 'AD_FOOTER'] }).success,
    ).toBe(false);
    expect(advertisementInputSchema.safeParse({ ...validAd, status: 'ACTIVE' }).success).toBe(false);
  });

  it('rejects an unsafe destination URL', () => {
    expect(
      advertisementInputSchema.safeParse({ ...validAd, destinationUrl: 'http://example.com' }).success,
    ).toBe(false);
  });
});

describe('schedule', () => {
  it('rejects an end before the start', () => {
    expect(
      adScheduleSchema.safeParse({ startAt: '2026-12-02T00:00:00Z', endAt: '2026-12-01T00:00:00Z' }).success,
    ).toBe(false);
  });

  it('needs both daily bounds, and allows a window that wraps midnight', () => {
    expect(adScheduleSchema.safeParse({ startAt: '2026-12-01', dailyStartMin: 600 }).success).toBe(false);
    expect(
      adScheduleSchema.safeParse({ startAt: '2026-12-01', dailyStartMin: 1320, dailyEndMin: 360 }).success,
    ).toBe(true);
  });

  it('allows an open-ended schedule', () => {
    expect(adScheduleSchema.safeParse({ startAt: '2026-12-01T00:00:00Z' }).success).toBe(true);
  });
});

describe('targeting', () => {
  it('accepts the documented AND/OR example', () => {
    const parsed = adTargetingSchema.parse({
      operator: 'AND',
      conditions: [
        { field: 'page', operator: 'IN', value: ['home'] },
        { field: 'deviceType', operator: 'IN', value: ['MOBILE', 'DESKTOP'] },
      ],
      groups: [{ operator: 'OR', conditions: [{ field: 'language', operator: 'IN', value: ['hi', 'en'] }] }],
    });
    expect(parsed.groups).toHaveLength(1);
  });

  it('rejects unknown values for closed fields', () => {
    expect(
      adTargetingSchema.safeParse({
        operator: 'AND',
        conditions: [{ field: 'deviceType', operator: 'IN', value: ['SMART_TV'] }],
      }).success,
    ).toBe(false);
    expect(
      adTargetingSchema.safeParse({
        operator: 'AND',
        conditions: [{ field: 'dayOfWeek', operator: 'IN', value: ['7'] }],
      }).success,
    ).toBe(false);
  });

  it('rejects groups nested more than one level deep', () => {
    expect(
      adTargetingSchema.safeParse({
        operator: 'AND',
        groups: [{ operator: 'OR', conditions: [], groups: [] }],
      }).success,
    ).toBe(false);
  });
});

describe('status changes and campaigns', () => {
  it('requires a reason to reject', () => {
    expect(adStatusChangeSchema.safeParse({ action: 'reject' }).success).toBe(false);
    expect(adStatusChangeSchema.safeParse({ action: 'reject', reason: 'Blurry image' }).success).toBe(true);
  });

  it('rejects a campaign that ends before it starts', () => {
    expect(
      adCampaignInputSchema.safeParse({
        campaignName: 'Diwali',
        startDate: '2026-11-10',
        endDate: '2026-11-01',
      }).success,
    ).toBe(false);
  });
});

describe('ad packages', () => {
  const valid = {
    name: 'Home banner monthly',
    pricingModel: 'FIXED_MONTHLY',
    placementIds: ['AD_HOME_TOP'],
    pricePaise: 1_500_000,
    effectiveFrom: '2026-12-01',
  } as const;

  it('accepts a package and rejects bad prices, placements and dates', () => {
    expect(adPackageInputSchema.safeParse(valid).success).toBe(true);
    expect(adPackageInputSchema.safeParse({ ...valid, pricePaise: 0 }).success).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, pricePaise: 10.5 }).success).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, placementIds: [] }).success).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, placementIds: ['AD_NOPE'] }).success).toBe(false);
    expect(
      adPackageInputSchema.safeParse({ ...valid, placementIds: ['AD_HOME_TOP', 'AD_HOME_TOP'] }).success,
    ).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, gstRateBp: 3000 }).success).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, effectiveTo: '2026-11-30' }).success).toBe(false);
    expect(adPackageInputSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });

  it('counts campaign days inclusively', () => {
    expect(inclusiveDays('2026-12-01', '2026-12-01')).toBe(1);
    expect(inclusiveDays('2026-02-27', '2026-03-02')).toBe(4);
    expect(inclusiveDays('2026-12-02', '2026-12-01')).toBe(0);
  });

  it('prices fixed packages in whole units rounded up, plus GST', () => {
    const daily = { pricingModel: 'FIXED_DAILY', pricePaise: 10_000, gstRateBp: 1800 } as const;
    expect(adPackageEstimate(daily, '2026-12-01', '2026-12-10')).toEqual({
      days: 10,
      units: 10,
      subtotalPaise: 100_000,
      gstPaise: 18_000,
      totalPaise: 118_000,
    });
    const weekly = { ...daily, pricingModel: 'FIXED_WEEKLY' } as const;
    expect(adPackageEstimate(weekly, '2026-12-01', '2026-12-08')?.units).toBe(2);
    const monthly = { ...daily, pricingModel: 'FIXED_MONTHLY' } as const;
    expect(adPackageEstimate(monthly, '2026-12-01', '2026-12-30')?.units).toBe(1);
    expect(adPackageEstimate(monthly, '2026-12-01', '2026-12-31')?.units).toBe(2);
  });

  it('has no up-front estimate for usage pricing', () => {
    expect(
      adPackageEstimate(
        { pricingModel: 'CPC', pricePaise: 500, gstRateBp: 1800 },
        '2026-12-01',
        '2026-12-31',
      ),
    ).toBeNull();
    expect(
      adPackageEstimate(
        { pricingModel: 'CPM', pricePaise: 500, gstRateBp: 1800 },
        '2026-12-01',
        '2026-12-31',
      ),
    ).toBeNull();
  });
});

describe('advertising roles and permissions', () => {
  const role = (code: string) => {
    const r = SYSTEM_ROLES.find((x) => x.code === code);
    if (!r) throw new Error(`missing role ${code}`);
    return r;
  };
  const adPerms = PERMISSIONS.filter((p) => p.startsWith('ad.'));

  it('defines the ten ad permissions', () => {
    expect(adPerms).toHaveLength(10);
  });

  it('keeps the analyst read-only', () => {
    const analyst = role('AD_ANALYST');
    expect(analyst.scopeType).toBe('PLATFORM');
    // Phase 8b: analysts can also see the advertiser list (read only).
    expect([...analyst.permissions].sort()).toEqual(['ad.analytics.read', 'ad.read', 'advertiser.read']);
    for (const p of AD_WRITE_PERMISSIONS) expect(analyst.permissions).not.toContain(p);
  });

  it('lets the advertising admin manage but not approve, configure or touch users and roles', () => {
    const admin = role('AD_ADMIN');
    expect(admin.permissions).toEqual(
      expect.arrayContaining([
        'ad.read',
        'ad.manage',
        'ad.publish',
        'ad.campaign.manage',
        'ad.analytics.read',
      ]),
    );
    for (const p of [
      'ad.approve',
      'ad.settings.manage',
      'ad.placement.manage',
      'ad.package.manage',
      'role.manage',
      'user.manage',
    ])
      expect(admin.permissions).not.toContain(p);
    // Phase 8b: the advertising admin also reviews advertisers (advertiser.read / advertiser.review).
    expect(admin.permissions.every((p) => p.startsWith('ad.') || p.startsWith('advertiser.'))).toBe(true);
  });

  it('gives no other system role ad permissions (Super Admin gets all at runtime)', () => {
    for (const r of SYSTEM_ROLES.filter((x) => !['SUPER_ADMIN', 'AD_ADMIN', 'AD_ANALYST'].includes(x.code)))
      expect(r.permissions.some((p) => p.startsWith('ad.'))).toBe(false);
  });

  it('maps every status action to an ad permission', () => {
    for (const action of AD_STATUS_ACTIONS) expect(adPerms).toContain(AD_STATUS_ACTION_PERMISSIONS[action]);
    expect(AD_STATUS_ACTION_PERMISSIONS.approve).not.toBe(AD_STATUS_ACTION_PERMISSIONS.activate);
  });

  it('recognises ad setting keys', () => {
    expect(isAdSettingKey('ads.approvalRequired')).toBe(true);
    expect(isAdSettingKey('otp.ttlSeconds')).toBe(false);
  });
});

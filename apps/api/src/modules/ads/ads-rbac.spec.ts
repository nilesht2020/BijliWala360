import { METHOD_METADATA } from '@nestjs/common/constants';
import type { Permission } from '@bijliwala/contracts';
import { IS_PUBLIC, PLATFORM_ONLY, REQUIRED_PERMISSIONS } from '../../core/auth/decorators';
import { AD_ADMIN_CONTROLLERS } from './ads.controllers';

type Ctor = (typeof AD_ADMIN_CONTROLLERS)[number];

/** Every route handler on a controller (methods carrying an HTTP verb). */
function routesOf(controller: Ctor): Array<{ name: string; handler: object }> {
  const proto = controller.prototype as unknown as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto)
    .filter((name) => name !== 'constructor')
    .map((name) => ({ name, handler: proto[name] as object }))
    .filter(({ handler }) => Reflect.getMetadata(METHOD_METADATA, handler) !== undefined);
}

describe('advertisement admin routes are locked down', () => {
  it('finds routes to check', () => {
    expect(AD_ADMIN_CONTROLLERS.flatMap(routesOf).length).toBeGreaterThan(0);
  });

  describe.each(AD_ADMIN_CONTROLLERS.map((c) => [c.name, c] as const))('%s', (_name, controller) => {
    it('is restricted to platform staff and never public', () => {
      expect(Reflect.getMetadata(PLATFORM_ONLY, controller)).toBe(true);
      expect(Reflect.getMetadata(IS_PUBLIC, controller)).toBeUndefined();
    });

    it.each(routesOf(controller).map((r) => [r.name, r.handler] as const))(
      '%s requires an ad.* permission',
      (_route, handler) => {
        expect(Reflect.getMetadata(IS_PUBLIC, handler)).toBeUndefined();
        const perms = Reflect.getMetadata(REQUIRED_PERMISSIONS, handler) as Permission[] | undefined;
        expect(perms?.length).toBeGreaterThan(0);
        for (const p of perms ?? []) expect(p.startsWith('ad.')).toBe(true);
      },
    );
  });
});

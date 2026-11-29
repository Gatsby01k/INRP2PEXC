import { describe, expect, it } from 'vitest';
import { ANDROID_PACKAGE, appCertificates, appManifest, assetLinks } from '../src/server/app-install.ts';

const icons = { any192: '/_next/static/media/icon-192.a.png', any512: '/_next/static/media/icon-512.b.png', maskable512: '/_next/static/media/icon-maskable-512.c.png' };
const A = '14:6D:E9:83:C5:73:06:50:D8:EE:B9:F2:44:4F:1E:8B:A6:A3:6A:0A:2E:3D:71:5F:9C:3E:D8:B4:6E:52:4F:11';
const B = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89';

describe('the app on a phone (ADR 0035)', () => {
  it('makes the client host installable: standalone, its own scope, a maskable icon', () => {
    const m = appManifest({ icons, playListed: false });
    expect(m).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone' });
    const list = m['icons'] as { src: string; purpose: string; sizes: string }[];
    expect(list.map((i) => `${i.sizes}:${i.purpose}`)).toEqual(['192x192:any', '512x512:any', '512x512:maskable']);
    expect(list.every((i) => i.src.startsWith('/'))).toBe(true);
  });

  it('names the Play app, and prefers it only once it is listed', () => {
    expect(appManifest({ icons, playListed: false })['prefer_related_applications']).toBe(false);
    const listed = appManifest({ icons, playListed: true });
    expect(listed['prefer_related_applications']).toBe(true);
    expect(listed['related_applications']).toEqual([expect.objectContaining({ platform: 'play', id: ANDROID_PACKAGE })]);
  });

  it('reads certificate fingerprints, and drops anything that is not one', () => {
    expect(appCertificates(undefined)).toEqual([]);
    expect(appCertificates(` ${A.toLowerCase()} ,${B},${A}`)).toEqual([A, B]);
    expect(appCertificates('nope,AB:CD,' + A.slice(0, -3))).toEqual([]);
    expect(appCertificates(`${A.replaceAll(':', '')}`)).toEqual([]);
  });

  it('states nothing without a certificate, and only this package with one', () => {
    expect(assetLinks([])).toEqual([]);
    const [statement] = assetLinks([A]) as [{ relation: string[]; target: Record<string, unknown> }];
    expect(statement.relation).toContain('delegate_permission/common.handle_all_urls');
    expect(statement.target).toEqual({ namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [A] });
  });
});

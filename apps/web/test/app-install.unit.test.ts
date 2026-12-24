import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VIEWPORT, ANDROID_PACKAGE, IPHONE_SCREENS, appCertificates, appManifest, appMetadata, assetLinks, splashFile, splashMedia } from '../src/server/app-install.ts';

const icons = { any192: '/_next/static/media/icon-192.a.png', any512: '/_next/static/media/icon-512.b.png', maskable512: '/_next/static/media/icon-maskable-512.c.png' };
const A = '14:6D:E9:83:C5:73:06:50:D8:EE:B9:F2:44:4F:1E:8B:A6:A3:6A:0A:2E:3D:71:5F:9C:3E:D8:B4:6E:52:4F:11';
const B = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89';

/** A JPEG's width and height: its segments are walked to the frame header, which has them big-endian, height first. */
function jpegSize(jpeg: Buffer): [width: number, height: number] {
  for (let at = 2; at < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const marker = jpeg.readUInt16BE(at);
    if (marker === 0xffc0 || marker === 0xffc2) return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)];
  }
  throw new Error('No frame in this JPEG');
}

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

describe('the app on an iPhone (ADR 0035 §2.8)', () => {
  it('lays its work out of the notch and the home indicator: the page asks for the whole screen', () => {
    expect(APP_VIEWPORT).toMatchObject({ viewportFit: 'cover' });
  });

  it('has a launch picture of the right size for every iPhone screen, and names each once', () => {
    const files = IPHONE_SCREENS.map(splashFile);
    expect(new Set(files).size).toBe(files.length);
    for (const screen of IPHONE_SCREENS) {
      const jpeg = readFileSync(new URL(`../../../brand/app/splash/${splashFile(screen)}`, import.meta.url));
      expect(jpegSize(jpeg)).toEqual([screen.width * screen.ratio, screen.height * screen.ratio]);
      // Taken by a phone's data connection when the site is added to its home screen, all of it at once.
      expect(jpeg.length).toBeLessThan(200_000);
    }
  });

  it('matches a picture to the phone the way iOS does: points, pixel ratio, portrait', () => {
    expect(splashMedia({ width: 428, height: 926, ratio: 3 })).toBe(
      'screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)',
    );
    const meta = appMetadata([{ url: '/a.png', media: 'screen' }]);
    expect(meta.appleWebApp).toMatchObject({ capable: true, title: 'INRP2P', startupImage: [{ url: '/a.png', media: 'screen' }] });
  });
});

describe('the installed app', () => {
  it('opens a link in the window already open, and offers Bhai from its icon', () => {
    const m = appManifest({ icons, playListed: false });
    expect(m['launch_handler']).toEqual({ client_mode: ['navigate-existing', 'auto'] });
    expect((m['shortcuts'] as { url: string }[]).map((s) => s.url)).toEqual(['/exchange', '/history', '/robot']);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { PRIZE_DAYS } from '@inrp2p/robot/prize';
import { CARRY_MAX, type Kept, carryHref, packCarry, readClaims, takeCarried, unpackCarry, writeClaims } from '../src/app/(client)/_play/kept.ts';
import { KITS } from '../src/app/(client)/_play/kits.ts';
import { matchOn } from '../src/app/(client)/_play/match.ts';

/**
 * SuperCricket on the home page (ADR 0050). The home page is on the public host, which never has a session: an innings
 * played there is kept in that host's storage, and signing in carries it to the app's host in the address's fragment.
 * Held here: what the fragment carries and what it refuses, that only another host's link carries anything, and that the
 * app's page keeps what came and cleans the address. Also: a prize day is a match day the game dresses for.
 */

class Store {
  readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

interface FakeWindow {
  location: URL;
  readonly localStorage: Store;
  readonly history: { readonly state: null; replaceState(state: unknown, title: string, url: string): void };
}

/** A browser tab at `href`, with storage of its own (one per host, as a browser keeps it). */
function tabAt(href: string): FakeWindow {
  const tab: FakeWindow = {
    location: new URL(href),
    localStorage: new Store(),
    history: { state: null, replaceState: (_s, _t, url) => void (tab.location = new URL(url, tab.location.href)) },
  };
  (globalThis as { window?: unknown }).window = tab;
  return tab;
}

const kept = (day = '2026-12-13'): Kept => ({ ref: randomUUID(), claim: randomBytes(24).toString('base64url'), day });

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('the fragment', () => {
  it('carries the innings as they were kept, the latest ten', () => {
    const list = Array.from({ length: 13 }, () => kept());
    const packed = packCarry(list);
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unpackCarry(packed)).toEqual(list.slice(-CARRY_MAX));
    expect(unpackCarry(packCarry(list.slice(0, 2)))).toEqual(list.slice(0, 2));
  });

  it('drops whatever is not an innings kept by this game', () => {
    const good = kept();
    const pack = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    expect(unpackCarry(pack([[good.ref, good.claim, good.day], ['not-a-uuid', good.claim, good.day], [good.ref, 'short', good.day], [good.ref, good.claim, '13 Dec'], 'x', null]))).toEqual([good]);
    expect(unpackCarry(pack({ ref: good.ref }))).toEqual([]);
    expect(unpackCarry('not json at all')).toEqual([]);
    expect(unpackCarry('%%%')).toEqual([]);
    expect(unpackCarry('')).toEqual([]);
    expect(unpackCarry('a'.repeat(4001))).toEqual([]);
  });
});

describe('signing in from the home page', () => {
  const SIGN_IN = 'https://app.inrp2p.com/supercricket';

  it('a link to the app’s host carries this browser’s innings; one on the same host, or with nothing kept, does not', () => {
    tabAt('https://inrp2p.com/');
    expect(carryHref(SIGN_IN)).toBe(SIGN_IN);
    const mine = [kept(), kept()];
    writeClaims(mine);
    const href = carryHref(SIGN_IN);
    expect(href.startsWith(`${SIGN_IN}#keep=`)).toBe(true);
    expect(unpackCarry(new URL(href).hash.slice('#keep='.length))).toEqual(mine);
    expect(carryHref('/supercricket')).toBe('/supercricket');
    expect(carryHref('https://inrp2p.com/traders')).toBe('https://inrp2p.com/traders');
  });

  it('the app’s page keeps what the address carried, once each, and cleans the address', () => {
    tabAt('https://inrp2p.com/');
    const mine = [kept(), kept(), kept()];
    writeClaims(mine);
    const href = carryHref(SIGN_IN);

    // The app's host has storage of its own, holding one of them already from an earlier visit.
    const app = tabAt(href);
    writeClaims([mine[0]!]);
    expect(takeCarried()).toBe(3);
    expect(readClaims()).toEqual(mine);
    expect(app.location.toString()).toBe(SIGN_IN);

    // Nothing in the address: nothing taken, nothing changed.
    expect(takeCarried()).toBe(0);
    expect(readClaims()).toEqual(mine);
  });

  it('an address that carries nothing usable is cleaned all the same', () => {
    const app = tabAt('https://app.inrp2p.com/supercricket?from=home#keep=%%%');
    expect(takeCarried()).toBe(0);
    expect(app.location.toString()).toBe('https://app.inrp2p.com/supercricket?from=home');
    expect(readClaims()).toEqual([]);
  });
});

describe('a prize day', () => {
  it('is one of India’s match days, against a side the game has a kit for', () => {
    for (const p of PRIZE_DAYS) {
      const match = matchOn(p.day);
      expect(match, p.day).not.toBeNull();
      expect(KITS[match!.rival]).toBeDefined();
    }
  });
});

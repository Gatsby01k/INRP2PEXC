import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import nextConfig from '../next.config.ts';
import { type Gate, type Surface, gateFor } from '../src/server/surface.ts';

vi.mock('server-only', () => ({}));
const { config: proxyConfig } = await import('../src/proxy.ts');

/**
 * Security gate: every way into the web app checks who is asking (docs/SECURITY.md §10).
 *
 * A server action is a public POST endpoint whatever page it was written for, and the proxy only looks for a session
 * cookie, not at whether the session is real. So the check that decides is the one inside each action, route and page:
 * `runCommand`, `runClientCommand`, `operatorContext` and the rest read the session next to the database. This file
 * proves, from the source, that each one makes that call, and it names every exception.
 *
 * If this fails, do not add to the lists below to make it pass. Make the new action, route or page call a session
 * check. Something that has to work signed out (a quote link, a webhook) is the owner's decision, written down here
 * with what protects it instead.
 */

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const APP = join(SRC, 'app');
const rel = (file: string) => relative(SRC, file).split(sep).join('/');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : files(p);
    return /\.tsx?$/.test(d.name) && !d.name.endsWith('.d.ts') ? [p] : [];
  });
}
const parse = (file: string) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const ALL = files(SRC).map((file) => ({ file, sf: parse(file) }));

/** The leading string directives of a block or a module (`'use server'`, `'use client'`). */
function directives(statements: ts.NodeArray<ts.Statement>): string[] {
  const out: string[] = [];
  for (const st of statements) {
    if (ts.isExpressionStatement(st) && ts.isStringLiteral(st.expression)) out.push(st.expression.text);
    else break;
  }
  return out;
}

/** The session checks, by the module that exports them. Calling one is what makes an action, route or page safe. */
const SESSION_CHECKS: Record<string, readonly string[]> = {
  'server/command.ts': ['runCommand', 'withOperator'],
  'server/operator.ts': ['operatorContext', 'operatorPage'],
  'server/client.ts': ['runClientCommand', 'runWorkspaceCommand', 'withMember', 'withClient', 'clientContext', 'workspaceContext', 'clientPage', 'workspacePage', 'memberPage'],
  '@inrp2p/identity': ['requireOperatorSession', 'requireClientSession'],
};

/** Local names a module imported from a session-check module, mapped to the check's own name. */
function importedChecks(file: string, sf: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    const spec = st.moduleSpecifier.text;
    const from = spec.startsWith('.') ? rel(resolve(dirname(file), spec)) : spec;
    const names = SESSION_CHECKS[from];
    const bindings = st.importClause?.namedBindings;
    if (!names || !bindings || !ts.isNamedImports(bindings)) continue;
    for (const el of bindings.elements) {
      const original = (el.propertyName ?? el.name).text;
      if (names.includes(original)) out.set(el.name.text, original);
    }
  }
  return out;
}

/** The identifiers a node calls, anywhere inside it. */
function callees(node: ts.Node): Set<string> {
  const out = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) out.add(n.expression.text);
    ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

/** The module's own functions, by name, each with whether it reaches a session check (directly or through another). */
function checkedFunctions(file: string, sf: ts.SourceFile): Map<string, boolean> {
  const checks = importedChecks(file, sf);
  const bodies = new Map<string, Set<string>>();
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name && st.body) bodies.set(st.name.text, callees(st.body));
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) bodies.set(d.name.text, callees(d.initializer));
      }
    }
  }
  const checked = new Map([...bodies.keys()].map((name) => [name, [...bodies.get(name)!].some((c) => checks.has(c))]));
  for (let changed = true; changed; ) {
    changed = false;
    for (const [name, calls] of bodies) {
      if (!checked.get(name) && [...calls].some((c) => checked.get(c))) {
        checked.set(name, true);
        changed = true;
      }
    }
  }
  return checked;
}

/** A module (or any function in it) calls a session check. */
function callsSessionCheck(file: string, sf: ts.SourceFile): boolean {
  const checks = importedChecks(file, sf);
  return [...callees(sf)].some((c) => checks.has(c));
}

describe('server actions', () => {
  const ACTIONS_DIR = 'server/actions/';
  const modules = ALL.filter(({ sf }) => directives(sf.statements).includes('use server'));

  /**
   * Actions that work for somebody signed out, and what protects each instead of a session. Each is the owner's
   * decision; the domain command behind it checks the link, token or code it is given.
   */
  const PUBLIC_ACTIONS: Record<string, string> = {
    'link.ts:requestLinkOtpAction': 'The quote link (D-01): a code goes only to the verified address of a person the link already names; counted per caller.',
    'link.ts:acceptViaLinkAction': 'The quote link (D-01, D-15): decides only with that code. Wrong codes are counted under the challenge’s row lock until it fails, and decisions are counted per link.',
    'link.ts:rejectViaLinkAction': 'As accepting: the code, counted under a row lock, and decisions counted per link.',
    'robot-quiet.ts:stopRobotByLinkAction': 'The robot email’s stop link (ADR 0034 §2.4): 192 random bits that only stop messages to the person they were sent to; counted per caller.',
    'trader-access.ts:startTraderAccessAction': '“Become a trader”, step one: makes a sign-in identity and nothing else, answers every address alike; counted per caller and per address.',
    'trader-access.ts:startClientAccessAction': 'The workspace sign-in, step one: the same identity, answer and counting.',
  };

  it('live in one folder, each module marked at its top, none written inline in a component', () => {
    expect(modules.map(({ file }) => rel(file)).filter((f) => !f.startsWith(ACTIONS_DIR))).toEqual([]);
    const inline: string[] = [];
    for (const { file, sf } of ALL) {
      const visit = (n: ts.Node) => {
        if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n)) && n.body && ts.isBlock(n.body) && directives(n.body.statements).includes('use server')) {
          inline.push(`${rel(file)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(inline).toEqual([]);
    expect(modules.length).toBeGreaterThan(20);
  });

  it('export only functions and types, so every action is one this file can read', () => {
    const odd: string[] = [];
    for (const { file, sf } of modules) {
      for (const st of sf.statements) {
        if (ts.isExportDeclaration(st) || ts.isExportAssignment(st)) odd.push(`${rel(file)}: ${st.getText().slice(0, 60)}`);
        const exported = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (exported && !ts.isFunctionDeclaration(st) && !ts.isInterfaceDeclaration(st) && !ts.isTypeAliasDeclaration(st)) odd.push(`${rel(file)}: ${st.getText().slice(0, 60)}`);
      }
    }
    expect(odd).toEqual([]);
  });

  it('each call a session check, directly or through a function of their own module, or are listed with what protects them', () => {
    const unchecked: string[] = [];
    let count = 0;
    for (const { file, sf } of modules) {
      const checked = checkedFunctions(file, sf);
      for (const st of sf.statements) {
        if (!ts.isFunctionDeclaration(st) || !st.name || !ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
        count += 1;
        const id = `${rel(file).slice(ACTIONS_DIR.length)}:${st.name.text}`;
        if (!checked.get(st.name.text) && !(id in PUBLIC_ACTIONS)) unchecked.push(id);
      }
    }
    expect(unchecked).toEqual([]);
    expect(count).toBeGreaterThan(150);
  });

  it('lists no public action that is gone or now checks a session, so the list cannot grow stale', () => {
    const stale: string[] = [];
    for (const id of Object.keys(PUBLIC_ACTIONS)) {
      const [name, fn] = id.split(':') as [string, string];
      const mod = modules.find(({ file }) => rel(file) === `${ACTIONS_DIR}${name}`);
      if (!mod || checkedFunctions(mod.file, mod.sf).get(fn) !== false) stale.push(id);
    }
    expect(stale).toEqual([]);
  });
});

/** The address a file under `app/` answers: route groups dropped, a dynamic segment filled with a sample. */
function addressOf(file: string): string {
  const segments = relative(APP, dirname(file)).split(sep).filter((s) => s !== '' && !/^\(.*\)$/.test(s));
  return `/${segments.map((s) => (s.startsWith('[...') || s.startsWith('[[...') ? 'x/y' : s.startsWith('[') ? 'x' : s)).join('/')}`;
}
const SURFACES: readonly Surface[] = ['OPERATOR', 'CLIENT', 'PUBLIC'];
const SESSION_GATES: readonly Gate[] = ['OPERATOR_SESSION', 'CLIENT_SESSION'];

describe('API routes', () => {
  const routes = ALL.filter(({ file }) => file.startsWith(APP) && /[/\\]route\.tsx?$/.test(file));

  /**
   * Routes the proxy lets through without a session on some surface, the gate it gives there, and what protects
   * each one instead. `checks` names the call the route makes to check its caller itself.
   */
  const OPEN_ROUTES: Record<string, { readonly open: Partial<Record<Surface, Gate>>; readonly why: string; readonly checks?: string }> = {
    '/.well-known/assetlinks.json': { open: { CLIENT: 'PUBLIC' }, why: 'The Android app statement (ADR 0035): the app’s package and certificate fingerprint, public by design.' },
    '/api/acquisition': { open: { PUBLIC: 'PUBLIC' }, why: 'A landing page’s visit event (ADR 0031): writes an anonymous event, reads nothing back; so many kept per address.', checks: 'hitRateLimit' },
    '/api/auth/x/y': { open: { OPERATOR: 'AUTH_ENDPOINT', CLIENT: 'AUTH_ENDPOINT' }, why: 'Better Auth, which signs people in. Which of its endpoints answer is pinned by packages/identity/test/security-gate-auth.int.test.ts.' },
    '/api/desk-name': { open: { PUBLIC: 'PUBLIC' }, why: 'Whether a desk name is still free (ADR 0052): yes or no about a public name; so many lookups per address and in all.', checks: 'hitRateLimit' },
    '/api/health/live': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC', PUBLIC: 'PUBLIC' }, why: 'Liveness: yes or no, nothing else.' },
    '/api/health/ready': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC', PUBLIC: 'PUBLIC' }, why: 'Readiness: yes or no, nothing else.' },
    '/api/health/metrics': { open: { OPERATOR: 'MONITORING' }, why: 'Health figures: the monitoring token, or an operator session with economics:view.', checks: 'healthAccessRefusal' },
    '/api/health/status': { open: { OPERATOR: 'MONITORING' }, why: 'Health figures: the monitoring token, or an operator session with economics:view.', checks: 'healthAccessRefusal' },
    '/api/market-rate': { open: { PUBLIC: 'PUBLIC' }, why: 'The market rate the home page estimates with (ADR 0025), public.' },
    '/api/ops/pulse': { open: { OPERATOR: 'PUBLIC' }, why: 'GitHub’s pulse for the Pult (ADR 0045): only with a token GitHub signed for this repository.', checks: 'receivePulse' },
    '/api/telegram/webhook': { open: { PUBLIC: 'PUBLIC' }, why: 'The Telegram bot’s webhook (ADR 0020 §2.14): only with the secret Telegram sends, compared in constant time.', checks: 'timingSafeEqual' },
    '/llms.txt': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC', PUBLIC: 'PUBLIC' }, why: 'For assistants: the private hosts publish none.' },
    '/robots.txt': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC', PUBLIC: 'PUBLIC' }, why: 'For crawlers: the private hosts disallow everything.' },
    '/sitemap.xml': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC', PUBLIC: 'PUBLIC' }, why: 'For crawlers: the private hosts publish none.' },
    '/manifest.webmanifest': { open: { OPERATOR: 'PUBLIC', CLIENT: 'PUBLIC' }, why: 'The app manifest (ADR 0035, 0044): a name and icons, read before anybody signs in.' },
    '/sw.js': { open: { CLIENT: 'PUBLIC' }, why: 'The service worker (ADR 0035): code the browser installs, no data.' },
    '/usdt-premium-india.csv': { open: { PUBLIC: 'PUBLIC' }, why: 'The public premium figures the site publishes.' },
  };

  it('let nobody through without a session unless listed here, with what protects it', () => {
    const open: string[] = [];
    for (const { file } of routes) {
      const at = addressOf(file);
      const found = SURFACES.map((s) => [s, gateFor(s, at)] as const).filter(([, g]) => !SESSION_GATES.includes(g)).map(([s, g]) => `${s}=${g}`).join(' ');
      const listed = OPEN_ROUTES[at]?.open ?? {};
      const expected = SURFACES.filter((s) => listed[s]).map((s) => `${s}=${listed[s]}`).join(' ');
      if (found !== expected) open.push(`${at}: ${found || 'session everywhere'}`);
    }
    expect(open).toEqual([]);
    expect(Object.keys(OPEN_ROUTES).filter((at) => !routes.some(({ file }) => addressOf(file) === at))).toEqual([]);
  });

  it('check the session themselves where the proxy asked for one, since the proxy only sees that a cookie is there', () => {
    const unchecked = routes.filter(({ file, sf }) => !(addressOf(file) in OPEN_ROUTES) && !callsSessionCheck(file, sf)).map(({ file }) => addressOf(file));
    expect(unchecked).toEqual([]);
  });

  it('that open without a session still make the check written down for them', () => {
    const missing: string[] = [];
    for (const { file, sf } of routes) {
      const check = OPEN_ROUTES[addressOf(file)]?.checks;
      if (check && !callees(sf).has(check)) missing.push(`${addressOf(file)} no longer calls ${check}`);
    }
    expect(missing).toEqual([]);
  });
});

describe('pages behind a session', () => {
  /** Pages in the desk and workspace groups that show nothing and need no session. */
  const NO_SESSION_PAGES: Record<string, string> = {
    'app/(client)/accounts/page.tsx': 'A permanent redirect to /destinations, for links in old notifications; renders nothing.',
  };
  it('each read the session on the server, not only in a layout that renders beside them', () => {
    const pages = ALL.filter(({ file }) => /[/\\]app[/\\]\((operator|client)\)[/\\]/.test(file) && /[/\\]page\.tsx$/.test(file));
    expect(pages.length).toBeGreaterThan(30);
    const unchecked = pages.filter(({ file, sf }) => !callsSessionCheck(file, sf) && !(rel(file) in NO_SESSION_PAGES)).map(({ file }) => rel(file));
    expect(unchecked).toEqual([]);
  });
});

describe('what reaches the app at all', () => {
  it('the proxy sees every request but the build’s own static files', () => {
    expect(proxyConfig.matcher).toEqual(['/((?!_next/static|_next/image|favicon.ico).*)']);
    const matcher = new RegExp(`^${proxyConfig.matcher[0]}$`);
    const addresses = ALL.filter(({ file }) => file.startsWith(APP) && /[/\\](route\.tsx?|page\.tsx)$/.test(file)).map(({ file }) => addressOf(file));
    expect(addresses.filter((a) => !matcher.test(a))).toEqual([]);
  });

  it('the image optimizer, which the proxy does not see, fetches no other site’s images', () => {
    expect(nextConfig.images?.remotePatterns ?? []).toEqual([]);
    expect(nextConfig.images?.domains ?? []).toEqual([]);
  });

  it('actions take requests from this site’s own pages only, and the build names no framework or source', () => {
    expect(nextConfig.experimental?.serverActions?.allowedOrigins).toBeUndefined();
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.productionBrowserSourceMaps ?? false).toBe(false);
  });
});

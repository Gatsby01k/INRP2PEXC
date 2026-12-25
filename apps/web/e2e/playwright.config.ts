import { defineConfig, devices } from '@playwright/test';
import { deskBaseUrl, surfacePorts } from '../harness/desk-server.ts';

/**
 * End-to-end run of the operator product (IMPLEMENTATION_PLAN Phase 6 exit). It drives the **built** app against
 * a real PostgreSQL database — the same migrations, the same commands, the same authorization — because a desk
 * that works against mocks proves nothing about money.
 *
 * `TEST_DATABASE_URL` points at a server where the run may create its own database. The world is seeded and the
 * desk started by `global-setup.ts`, in that order, so the app never connects to a database about to be dropped.
 */
const PORT = Number.parseInt(process.env.E2E_PORT ?? '3210', 10);

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  globalSetup: './global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: deskBaseUrl(surfacePorts(PORT).desk),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desk', testMatch: /(destinations|navigation|public|trash)\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // The client product is opened on a phone: the quote link arrives by message, and the trade is followed from
    // the same device. Running it on a real mobile device profile is the point, not a detail of the profile.
    { name: 'client-mobile', testMatch: /client\.spec\.ts/, use: { ...devices['Pixel 7'] } },
    // The same phone in India, timed: cold and warm loads over the network it has to Vercel, a tap answered, no 3D
    // engine downloaded. Budgets that fail when a page starts costing a visitor seconds.
    { name: 'mobile-perf', testMatch: /mobile-perf\.spec\.ts/, use: { ...devices['Pixel 7'] } },
    // SuperCricket, the game a client may play while its request waits — on the same phone and in the same world. A request
    // waits only where prices are automatic, so the spec switches them on: after the two above, which read the world as seeded.
    { name: 'client-play', testMatch: /[\\/]play\.spec\.ts$/, use: { ...devices['Pixel 7'] } },
    // The site's rate pages with the market's figure in them (ADR 0055), and the alert for whoever waits for a better one
    // (ADR 0056): they need a market that has been read.
    { name: 'rate-pages', testMatch: /rate-(pages|alert)\.spec\.ts$/, use: { ...devices['Pixel 7'] } },
    // Bhai ka Bazaar (ADR 0054): a seat for a waiting request, on the same phone and in the same world, prices automatic.
    { name: 'client-bazaar', testMatch: /[\\/]bazaar\.spec\.ts$/, use: { ...devices['Pixel 7'] } },
    // A desk's deals both ways (ADR 0020): its own world and server on the HD rails, the desk on a desktop and its client
    // on a phone in the same run. Last, so nothing it changes reaches the others.
    { name: 'desks', testMatch: /desks\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    // A deal as people make it: a client and a trader on their phones, INRP2P's operator where a person is still needed,
    // receipts attached, and a journal of who did what. Its own world and server, like the desks'.
    { name: 'human', testMatch: /human-deal\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    { name: 'merchant', testMatch: /merchant-(journey|open-start)\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ],
});

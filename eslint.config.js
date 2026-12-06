// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Allowed internal dependencies per package (ARCHITECTURE §3 dependency rule). */
const BOUNDARIES = {
  kernel: [],
  db: ['kernel'],
  audit: ['kernel', 'db'],
  ledger: ['kernel', 'db'],
  outbox: ['kernel', 'db'],
  commands: ['kernel', 'db', 'audit'],
  identity: ['kernel', 'db', 'audit'],
  // Ports and provider implementations; depends on nothing domain-specific.
  adapters: ['kernel'],
  // Phase 2 reference-data modules (ARCHITECTURE §3): talk to each other only through public APIs.
  clients: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters'],
  routes: ['kernel', 'db', 'audit', 'identity'],
  pricing: ['kernel', 'db', 'audit', 'identity', 'routes'],
  treasury: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters'],
  // Phase 3 trade lifecycle modules (ARCHITECTURE §3).
  trades: ['kernel', 'db', 'audit', 'ledger', 'routes'],
  // Phase 4 settlement: drives trades, movements, route obligations, capacity and treasury through their APIs.
  settlement: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters', 'commands', 'ledger', 'clients', 'routes', 'treasury', 'trades', 'network'],
  // Traders (docs/TRADERS.md): trader profiles, capacity blocks, private order assignment, Security Reserve and
  // rewards, built on routes, route obligations and route settlements through settlement's public API.
  // The part of the trader programme quote commands depend on: order holds for quotes, starting an order when its
  // quote is accepted, closing orders when a request closes, and the programme settings.
  // It reads a trader's standing, Security Reserve figures included (from the ledger), for the desk deals quotes price.
  'trader-core': ['kernel', 'db', 'audit', 'outbox', 'identity', 'adapters', 'ledger'],
  traders: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters', 'commands', 'ledger', 'clients', 'routes', 'pricing', 'treasury', 'trades', 'settlement', 'trader-core', 'network'],
  // USDT TRC20 rails (ADR 0017): the TRX network budget, network fees in quotes, and sends the signer will make. Below
  // settlement and quotes, which decide what is sent; the signer that sends it is `onchain`.
  network: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters', 'ledger', 'trader-core', 'commands'],
  quotes: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters', 'commands', 'ledger', 'clients', 'routes', 'pricing', 'treasury', 'trades', 'trader-core', 'network'],
  // The exchange's own signer (ADR 0017): plans what is due, tops deal addresses up with TRX, signs, broadcasts and follows
  // every transaction to its end, settling through settlement's public API. Runs in the worker only.
  onchain: ['kernel', 'db', 'audit', 'identity', 'outbox', 'adapters', 'commands', 'trades', 'treasury', 'settlement', 'network', 'scanner'],
  // Phase 5 chain monitoring: reads the chain through adapters and drives settlement through its public API.
  scanner: ['kernel', 'db', 'audit', 'identity', 'adapters', 'commands', 'ledger', 'clients', 'routes', 'treasury', 'trades', 'settlement', 'pricing', 'quotes', 'outbox'],
  // Phase 7 client read models: composes the domain's own client projections; never a command, never a write.
  portal: ['kernel', 'db', 'quotes', 'trades', 'settlement', 'notifications', 'clients', 'identity', 'adapters', 'commands', 'routes', 'pricing', 'treasury', 'ledger', 'audit', 'outbox'],
  // Phase 7 client notifications: turns events the domain emitted into the client's inbox; no domain knowledge.
  notifications: ['kernel', 'db', 'outbox', 'adapters'],
  // ADR 0034: the robot at the front line — it reads people's journeys and the book, speaks through the notification
  // channels and records what it said. It never touches custody, a payment, a settlement or a dispute: settlement, onchain,
  // treasury, trades, ledger and traders' commands are out of its reach by construction.
  robot: ['kernel', 'db', 'audit', 'commands', 'outbox', 'identity', 'adapters', 'notifications', 'pricing', 'quotes', 'trader-core'],
  // Phase 8 reporting (ARCHITECTURE §3 `reporting/`): receipts, exports and the one CSV writer they share. A
  // receipt reads rows once and then only ever reads its own snapshot. `ui` is here for display formatting only
  // (D-11) — a printed figure must be grouped the way every other surface groups it, and one formatter is how
  // that stays true.
  reporting: ['kernel', 'db', 'audit', 'commands', 'outbox', 'quotes', 'ui'],
  // Phase 6 operator read models: composes the domain modules' public APIs; never a command, never a write.
  desk: ['kernel', 'db', 'identity', 'clients', 'routes', 'pricing', 'treasury', 'trades', 'settlement', 'adapters', 'commands', 'quotes', 'scanner', 'ledger', 'audit', 'outbox', 'traders', 'network'],
  // Design system: formats kernel Money/Rate values; never touches persistence or domain modules.
  ui: ['kernel'],
  // The canonical visual-baseline environment and its guard; test tooling, depends on nothing of the domain.
  visual: [],
};
const ALL = Object.keys(BOUNDARIES);

/** Money must never pass through floating point (FINANCIAL_INVARIANTS §1.1). */
const NO_FLOAT_MONEY = [
  { selector: "CallExpression[callee.name='parseFloat']", message: 'parseFloat is forbidden in financial code; use kernel decimal parsing.' },
  { selector: "CallExpression[callee.object.name='Number'][callee.property.name='parseFloat']", message: 'Number.parseFloat is forbidden in financial code.' },
  { selector: "CallExpression[callee.name='Number']", message: 'Number() coercion is forbidden in financial code; use bigint minor units.' },
  { selector: "CallExpression[callee.property.name='toFixed']", message: 'toFixed is forbidden in financial code; use kernel formatting.' },
  { selector: "CallExpression[callee.object.name='Math'][callee.property.name=/^(round|floor|ceil|trunc)$/]", message: 'Math rounding is forbidden in financial code; use kernel divRound.' },
];

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', 'docs/**', 'apps/web/next-env.d.ts', '**/storybook-static/**', '**/playwright-report/**', '**/test-results/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-imports': ['error', { patterns: [{ group: ['@inrp2p/*/src/*', '@inrp2p/*/test/*'], message: 'Import packages through their public entry points.' }] }],
      eqeqeq: ['error', 'always'],
    },
  },
  ...Object.entries(BOUNDARIES).map(([pkg, allowed]) => ({
    files: [`packages/${pkg}/src/**/*.ts`, `packages/${pkg}/src/**/*.tsx`],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['@inrp2p/*/src/*', '@inrp2p/*/test/*'], message: 'Import packages through their public entry points.' },
          ...ALL.filter((p) => p !== pkg && !allowed.includes(p)).map((p) => ({ group: [`@inrp2p/${p}`, `@inrp2p/${p}/*`], message: `packages/${pkg} must not depend on @inrp2p/${p} (ARCHITECTURE §3).` })),
          { group: ['@inrp2p/web', '@inrp2p/worker'], message: 'Packages must not depend on apps.' },
        ],
      }],
    },
  })),
  {
    files: ['packages/kernel/src/**/*.ts', 'packages/ledger/src/**/*.ts', 'packages/commands/src/**/*.ts', 'packages/ui/src/format/money.ts', 'packages/ui/src/format/number.ts', 'packages/inr-accounts/src/**/*.ts', 'packages/pricing/src/**/*.ts', 'packages/routes/src/**/*.ts', 'packages/treasury/src/**/*.ts', 'packages/clients/src/**/*.ts', 'packages/trades/src/**/*.ts', 'packages/quotes/src/**/*.ts', 'packages/settlement/src/**/*.ts', 'packages/scanner/src/**/*.ts', 'packages/desk/src/**/*.ts', 'packages/portal/src/**/*.ts', 'packages/notifications/src/**/*.ts', 'packages/reporting/src/**/*.ts', 'packages/traders/src/**/*.ts', 'packages/trader-core/src/**/*.ts', 'packages/network/src/**/*.ts', 'packages/onchain/src/**/*.ts', 'packages/robot/src/**/*.ts'],
    // SuperCricket's rules (ADR 0048) live beside the robot so the server can play an innings again from its swings, but
    // they count runs and milliseconds, never money: a game's arithmetic, kept out of the money rule by name.
    ignores: ['packages/robot/src/super-over.ts'],
    rules: { 'no-restricted-syntax': ['error', ...NO_FLOAT_MONEY] },
  },
  {
    // ADR 0017: the custody seed and the signer exist only in the worker. The web app derives addresses from the public
    // key alone and must never be able to sign. The one exception is the desks' end-to-end world, which plays the worker
    // beside the built app (with BIP-39's published test mnemonic) — it is a test, never part of the app — and the human
    // deal's world, which does the same for INRP2P's own deals.
    files: ['apps/web/**/*.ts', 'apps/web/**/*.tsx'],
    ignores: ['apps/web/e2e/desk-world.ts', 'apps/web/e2e/human-world.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@inrp2p/*/src/*', '@inrp2p/*/test/*'], message: 'Import packages through their public entry points.' },
        { group: ['@inrp2p/adapters/signer', '@inrp2p/onchain'], message: 'The web app never signs: the custody signer runs only in the worker (ADR 0017).' },
      ] }],
    },
  },
  {
    files: ['**/test/**/*.ts', 'test/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', 'no-restricted-imports': 'off' },
  },
);

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { expect, it } from 'vitest';

/**
 * Security gate: SQL text built from values (docs/SECURITY.md §10).
 *
 * Kysely sends every value as a parameter, so a value cannot become SQL. The two ways around that are `sql.raw` (and
 * its relatives) and a driver `query` called with a template that interpolates. Each place production code does either
 * is listed here with why what goes in is not a caller's value; a new one fails until it is.
 *
 * If this fails, do not add the place to the list to make it pass: use a parameter (`sql` with `${value}`), or an
 * allow-list of constants, and say which.
 */
const RAW_SQL: Record<string, readonly [count: number, why: string]> = {
  'packages/desk/src/clients.ts sql.raw': [1, 'The sort direction, typed asc | desc by the module itself.'],
  'packages/desk/src/revenue.ts sql.raw': [1, 'A column name the module passes itself.'],
  'packages/quotes/src/peer.ts sql.raw': [1, 'asc or desc, chosen by a boolean.'],
  'packages/traders/src/auto-review.ts sql.raw': [1, 'A constant list of review flags.'],
};

it('production code builds SQL from text only in the places listed, each with a constant', () => {
  // A git pathspec's `*` crosses folders: these are every file under each package's and app's src.
  const files = execFileSync('git', ['ls-files', 'packages/*/src/*.ts', 'packages/*/src/*.tsx', 'apps/*/src/*.ts', 'apps/*/src/*.tsx'], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && !f.endsWith('.d.ts'));
  expect(files.length).toBeGreaterThan(300);
  const found = new Map<string, number>();
  const add = (key: string) => found.set(key, (found.get(key) ?? 0) + 1);
  for (const file of files) {
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const name = n.expression.name.text;
        const on = n.expression.expression.getText(sf);
        if (on === 'sql' && ['raw', 'lit', 'id'].includes(name)) add(`${file} sql.${name}`);
        if (['query', 'unsafe'].includes(name) && n.arguments[0] && ts.isTemplateExpression(n.arguments[0])) add(`${file} ${name} with an interpolated template`);
        if (name === 'unsafe') add(`${file} unsafe`);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  expect(Object.fromEntries([...found].sort())).toEqual(Object.fromEntries(Object.entries(RAW_SQL).map(([k, [count]]) => [k, count]).sort()));
});

import { describe, expect, it } from 'vitest';
import { ago, composeBrief, cut, dayTitle, mergedPullNumbers } from '../ops/brief.ts';
import type { BriefFacts } from '../ops/brief.ts';

/**
 * The owner's morning brief (docs/ops/README.md, Cadence): what one Telegram message says on a calm day, when he is
 * needed, and when something is wrong — and that it never says "nothing waits for you" when a source did not answer.
 */
const NOW = new Date('2026-12-03T05:47:00Z');
const REPO = 'https://github.com/o/r';
const HEAD = { sha: 'b'.repeat(40), name: 'Morning brief (#111)', held: false };
const OLD = { sha: 'a'.repeat(40), name: 'Face ID in the desk (#107)' };
const RUN = (id: number, hoursAgo: number) => ({ name: HEAD.name, url: `${REPO}/actions/runs/${id}`, at: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString() });

const facts = (over: Partial<BriefFacts> = {}): BriefFacts => ({
  now: NOW,
  hosts: ['inrp2p.com', 'app.inrp2p.com', 'desk.inrp2p.com'],
  down: [],
  downIssue: null,
  live: { sha: HEAD.sha, name: HEAD.name },
  head: HEAD,
  notLive: [],
  ci: { state: 'green', failed: [], url: `${REPO}/actions/runs/1` },
  waiting: null,
  running: null,
  lastRed: null,
  pulls: [],
  unread: [],
  repoUrl: REPO,
  ...over,
});
/** main one pull request ahead of what the site serves, nothing under way. */
const behind = (over: Partial<BriefFacts> = {}) => facts({ live: OLD, notLive: [111], ...over });

describe('the morning brief', () => {
  it('on a calm day: production answers, everything merged is live, nothing waits', () => {
    expect(composeBrief(facts())).toBe([
      '☀️ Четверг, 3 декабря. Всё спокойно.',
      '🟢 Прод отвечает: inrp2p.com, app, desk.',
      '📦 Всё смерженное — на проде. Последнее: Morning brief (#111).',
      'Тебя ничего не ждёт.',
    ].join('\n'));
  });

  it('asks for the Approve a release waits on, with how long it has waited and the run to open', () => {
    expect(composeBrief(behind({ waiting: RUN(9, 6) }))).toBe([
      '☀️ Четверг, 3 декабря. Нужен ты.',
      '🟢 Прод отвечает: inrp2p.com, app, desk.',
      '👉 Нужен твой Approve (ждёт 6 ч): Morning brief (#111)',
      `${REPO}/actions/runs/9`,
    ].join('\n'));
  });

  it('puts a host that does not answer first, with prod-watch’s issue', () => {
    expect(composeBrief(facts({ down: ['desk.inrp2p.com'], downIssue: `${REPO}/issues/5` }))).toBe([
      '☀️ Четверг, 3 декабря. Есть проблема.',
      '🔴 Не отвечает: desk.inrp2p.com.',
      `${REPO}/issues/5`,
      '📦 Всё смерженное — на проде. Последнее: Morning brief (#111).',
    ].join('\n'));
  });

  it('says so the morning Vercel stops taking the release token, before a release stops on it', () => {
    const text = composeBrief(facts({ live: 'refused' }));
    expect(text.split('\n')[0]).toBe('☀️ Четверг, 3 декабря. Есть проблема.');
    expect(text).toContain('🔴 Vercel не принимает токен релизов: следующий релиз встанет на сайте.');
    expect(text).toContain('setup-github.sh, шаг 2');
    expect(text).not.toContain('📦');
  });

  it('names why merged work is not live: red CI, a hold, a red release, or a release that never started', () => {
    expect(composeBrief(behind({ notLive: [112, 111], ci: { state: 'red', failed: ['verify'], url: `${REPO}/actions/runs/1` } })))
      .toContain(`⚠️ #112 и #111 не на проде: проверки на main красные (verify), релиз не выйдет.\n${REPO}/actions/runs/1`);
    const held = composeBrief(behind({ head: { ...HEAD, held: true } }));
    expect(held).toContain(`👉 #111 не на проде: Morning brief (#111) отложен меткой hold-release. Выпустить: Run workflow.\n${REPO}/actions/workflows/release.yml`);
    expect(held.split('\n')[0]).toContain('Нужен ты.');
    expect(composeBrief(behind({ lastRed: RUN(7, 3) })))
      .toContain(`⚠️ #111 не на проде: последний выпуск закончился красным: Morning brief (#111)\n${REPO}/actions/runs/7`);
    expect(composeBrief(behind())).toContain(`⚠️ #111 не на проде, а выпуск не запускался.\n${REPO}/actions/workflows/release.yml`);
    expect(composeBrief(behind({ notLive: [] }))).toContain('⚠️ Main впереди прода, а выпуск не запускался.');
    expect(composeBrief(behind({ notLive: null }))).toContain('⚠️ Main не совпадает с продом, а выпуск не запускался.');
    expect(composeBrief(behind({ notLive: [114, 113, 112, 111] }))).toContain('#114, #113, #112 и ещё 1 не на проде');
  });

  it('stays calm while merged work is on its way: checks running, or a release under way', () => {
    const checking = composeBrief(behind({ ci: { state: 'running', failed: [], url: null } }));
    expect(checking).toContain('⏳ #111 не на проде: выйдет после проверок.');
    expect(checking.split('\n')[0]).toContain('Всё спокойно.');
    const releasing = composeBrief(behind({ running: RUN(8, 0.2) }));
    expect(releasing).toContain('⏳ Идёт выпуск: Morning brief (#111)');
    expect(releasing).not.toContain('не на проде');
  });

  it('lists open pull requests to merge, three at most', () => {
    const pulls = [5, 4, 3, 2, 1].map((n) => ({ number: n, title: n === 5 ? 'x'.repeat(70) : `PR ${n}` }));
    const text = composeBrief(facts({ pulls }));
    expect(text).toContain(`👉 Ждут твоего merge: #5 «${'x'.repeat(59)}…», #4 «PR 4», #3 «PR 3» и ещё 2.`);
    expect(text.split('\n')[0]).toContain('Нужен ты.');
    expect(text).not.toContain('Тебя ничего не ждёт.');
  });

  it('never says nothing waits when a source did not answer; names what it could not read', () => {
    const text = composeBrief(facts({ live: null, unread: ['Vercel', 'GitHub (pull requests)'] }));
    expect(text.split('\n')[0]).toBe('☀️ Четверг, 3 декабря. Видно не всё.');
    expect(text).toContain('❔ Не смог прочитать: Vercel, GitHub (pull requests).');
    expect(text).not.toContain('Тебя ничего не ждёт.');
    // What the site serves unknown: what would stop the next release is still said.
    expect(composeBrief(facts({ live: null, unread: ['Vercel'], ci: { state: 'red', failed: ['verify', 'images'], url: null } })))
      .toContain('⚠️ Проверки на main красные (verify, images), релиз не выйдет.');
    // main itself unknown: production and pull requests still go out.
    const blind = composeBrief(facts({ head: null, unread: ['GitHub (main)'], pulls: [{ number: 7, title: 'x' }] }));
    expect(blind).toContain('🟢 Прод отвечает');
    expect(blind).toContain('👉 Ждут твоего merge: #7 «x».');
  });
});

describe('the brief’s parts', () => {
  it('dates the day in Russian and says how long ago as a phone fits it', () => {
    expect(dayTitle(NOW)).toBe('Четверг, 3 декабря');
    expect(ago('2026-12-03T05:07:00Z', NOW)).toBe('40 мин');
    expect(ago('2026-12-02T23:47:00Z', NOW)).toBe('6 ч');
    expect(ago('2026-11-30T05:47:00Z', NOW)).toBe('3 дн');
    expect(ago('2026-12-03T06:00:00Z', NOW)).toBe('0 мин');
  });

  it('cuts a long title at a word, with an ellipsis', () => {
    expect(cut('Release: upload the site as vercel deploy does, a template that can match, the robot test', 70))
      .toBe('Release: upload the site as vercel deploy does, a template that can…');
    expect(cut('x'.repeat(70), 60)).toBe(`${'x'.repeat(59)}…`);
    expect(cut('short', 60)).toBe('short');
  });

  it('finds the pull requests among merged commits, newest first, merge commits and squashes alike', () => {
    expect(mergedPullNumbers([
      'Merge pull request #110 from o/claude/release-fixes-2\n\nRelease fixes',
      'A commit pushed straight to main',
      'Morning brief for the owner (#111)',
      'Merge pull request #112 from o/x',
      'Merge pull request #110 from o/again',
    ])).toEqual([112, 111, 110]);
  });
});

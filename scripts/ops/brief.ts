/**
 * The owner's morning brief (docs/ops/README.md, Cadence): one Telegram message a day from the release bot. It says
 * whether production answers, whether everything merged is live, and what waits for him. The words are decided here,
 * from facts that scripts/ops/morning-brief.ts gathers, so they are tested without GitHub, Vercel or Telegram.
 *
 * The repository is public and the message also lands in its run's summary. So it says only what GitHub and the public
 * readiness probes already show, and carries no business figures (docs/ops/README.md).
 */

/** A release run the brief points at. */
export interface BriefRun {
  /** The pull request's title and number, else the commit's subject and short sha. */
  name: string;
  url: string;
  /** When it started waiting, started or ended, whichever the line is about (ISO). */
  at: string;
}

export interface BriefFacts {
  now: Date;
  /** The production hosts, the public site first. */
  hosts: readonly string[];
  /** Hosts that did not answer ready. */
  down: readonly string[];
  /** prod-watch's open issue about it, if any. */
  downIssue: string | null;
  /** What the public site serves. 'refused': Vercel turned the release token away. null: it did not say. */
  live: { sha: string; name: string } | 'refused' | null;
  /** main's head; held when its pull request is labelled hold-release. null: GitHub did not say. */
  head: { sha: string; name: string; held: boolean } | null;
  /** Pull requests merged to main after the commit the site serves, newest first. null: not known. */
  notLive: readonly number[] | null;
  /** CI on main's head, as the release gate reads it (its required jobs). */
  ci: { state: 'green' | 'red' | 'running' | 'none'; failed: readonly string[]; url: string | null };
  /** A release waiting for the owner's Approve, one under way, and the newest that ended red since one went live. */
  waiting: BriefRun | null;
  running: BriefRun | null;
  lastRed: BriefRun | null;
  /** Open pull requests, drafts left out, newest first. */
  pulls: readonly { number: number; title: string }[];
  /** Sources that did not answer: named, so a short brief is never mistaken for a quiet day. */
  unread: readonly string[];
  /** The repository's web address, for links to its release workflow. */
  repoUrl: string;
}

/** "Среда, 3 декабря": the brief goes out in the morning in UTC and in the owner's zone alike. */
export function dayTitle(now: Date): string {
  const s = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(now);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** How long ago, as a phone screen fits it: "40 мин", "6 ч", "3 дн". */
export function ago(iso: string, now: Date): string {
  const min = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (min < 60) return `${min} мин`;
  const hours = Math.round(min / 60);
  return hours < 48 ? `${hours} ч` : `${Math.round(hours / 24)} дн`;
}

/** The pull requests among commits merged to main, newest first: "Merge pull request #N …" or a squash's "… (#N)". */
export function mergedPullNumbers(messages: readonly string[]): number[] {
  const out: number[] = [];
  for (const m of messages) {
    const first = m.split('\n')[0] ?? '';
    const n = /^Merge pull request #(\d+)\b/.exec(first)?.[1] ?? /\(#(\d+)\)\s*$/.exec(first)?.[1];
    if (n && !out.includes(Number(n))) out.push(Number(n));
  }
  return out.reverse();
}

const numbers = (ns: readonly number[]) => {
  const shown = ns.slice(0, 3).map((n) => `#${n}`);
  const more = ns.length - shown.length;
  return more > 0 ? `${shown.join(', ')} и ещё ${more}` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} и ${shown.at(-1)}` : shown[0] ?? '';
};

/** At most n characters, cut at a word where one is near, with an ellipsis: titles go on a phone screen. */
export function cut(s: string, n: number): string {
  if (s.length <= n) return s;
  const head = s.slice(0, n - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > n * 0.6 ? head.slice(0, space) : head).trimEnd()}…`;
}

export function composeBrief(f: BriefFacts): string {
  const problems: string[] = [];
  const asks: string[] = [];
  const news: string[] = [];
  const releases = `${f.repoUrl}/actions/workflows/release.yml`;

  const apex = f.hosts[0] ?? '';
  const short = (h: string) => (h !== apex && h.endsWith(`.${apex}`) ? h.slice(0, -apex.length - 1) : h);
  const prod = f.down.length
    ? `🔴 Не отвечает: ${f.down.join(', ')}.${f.downIssue ? `\n${f.downIssue}` : ''}`
    : `🟢 Прод отвечает: ${f.hosts.map(short).join(', ')}.`;
  if (f.down.length) problems.push(prod);

  if (f.live === 'refused') {
    problems.push('🔴 Vercel не принимает токен релизов: следующий релиз встанет на сайте. Новый токен: vercel.com → Tokens → Create («vbm\'s projects», All Projects), потом setup-github.sh, шаг 2.');
  }
  if (f.waiting) asks.push(`👉 Нужен твой Approve (ждёт ${ago(f.waiting.at, f.now)}): ${f.waiting.name}\n${f.waiting.url}`);
  if (f.running) news.push(`⏳ Идёт выпуск: ${f.running.name}`);

  if (f.head) {
    const live = typeof f.live === 'object' && f.live ? f.live : null;
    if (live && live.sha === f.head.sha) {
      news.push(`📦 Всё смерженное — на проде. Последнее: ${live.name}.`);
    } else if (!f.waiting && !f.running) {
      // Why main is not live, or (when what the site serves is unknown) what would stop the next release.
      const what = !live ? null : f.notLive === null ? 'Main не совпадает с продом' : f.notLive.length ? `${numbers(f.notLive)} не на проде` : 'Main впереди прода';
      const lead = (s: string) => (what ? `${what}: ${s}` : s.charAt(0).toUpperCase() + s.slice(1));
      if (f.ci.state === 'running') {
        if (what) news.push(`⏳ ${lead('выйдет после проверок.')}`);
      } else if (f.ci.state === 'red') {
        problems.push(`⚠️ ${lead(`проверки на main красные (${f.ci.failed.join(', ')}), релиз не выйдет.`)}${f.ci.url ? `\n${f.ci.url}` : ''}`);
      } else if (f.head.held) {
        asks.push(`👉 ${lead(`${f.head.name} отложен меткой hold-release. Выпустить: Run workflow.`)}\n${releases}`);
      } else if (f.lastRed) {
        problems.push(`⚠️ ${lead(`последний выпуск закончился красным: ${f.lastRed.name}`)}\n${f.lastRed.url}`);
      } else if (what) {
        problems.push(`⚠️ ${what}, а выпуск не запускался.\n${releases}`);
      }
    }
  }

  if (f.pulls.length) {
    const shown = f.pulls.slice(0, 3).map((p) => `#${p.number} «${cut(p.title, 60)}»`);
    const more = f.pulls.length - shown.length;
    asks.push(`👉 Ждут твоего merge: ${shown.join(', ')}${more > 0 ? ` и ещё ${more}` : ''}.`);
  }

  // "Nothing waits for you" is said only when every source answered: a source that did not may hold what does.
  const calm = !problems.length && !asks.length && !f.unread.length;
  const verdict = problems.length ? 'Есть проблема.' : asks.length ? 'Нужен ты.' : calm ? 'Всё спокойно.' : 'Видно не всё.';
  return [
    `☀️ ${dayTitle(f.now)}. ${verdict}`,
    ...(f.down.length ? [] : [prod]),
    ...problems,
    ...asks,
    ...news,
    ...(calm ? ['Тебя ничего не ждёт.'] : []),
    ...(f.unread.length ? [`❔ Не смог прочитать: ${f.unread.join(', ')}.`] : []),
  ].join('\n');
}

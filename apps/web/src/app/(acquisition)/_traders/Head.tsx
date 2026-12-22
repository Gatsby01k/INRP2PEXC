import { withTerms } from '../../../content/site.ts';
import t from './traders.module.css';

/** What a part of the page is called, on the wall, and the line under it. */
export function Head({ id, title, lede }: { id: string; title: string; lede?: string }) {
  return (
    <header className={t.head}>
      <h2 id={id}>{title}</h2>
      {lede ? <p>{withTerms(lede)}</p> : null}
    </header>
  );
}

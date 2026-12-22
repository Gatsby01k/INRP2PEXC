import t from '../../_own/papers.module.css';

/**
 * What INRP2P decided about the desk (block 11), on yellow where its people work: suspended — no new deal, open deals
 * settle — or its page hidden, with INRP2P's own words. Nothing to say, nothing shown.
 */
export function DeskNotice({ desk }: { desk: { readonly status: string; readonly suspensionReason: string | null; readonly pageHiddenReason: string | null } }) {
  const told = [
    desk.status === 'SUSPENDED'
      ? { key: 'desk', title: 'INRP2P has suspended your desk', text: 'Clients cannot get a price or take a link until INRP2P lifts it. Deals already accepted settle as usual.', why: desk.suspensionReason }
      : null,
    desk.pageHiddenReason !== null
      ? { key: 'page', title: 'INRP2P has hidden your page', text: 'Nobody can open it until INRP2P shows it again. Change your desk’s name or words on Page, and INRP2P will look at it again.', why: desk.pageHiddenReason }
      : null,
  ].filter((x) => x !== null);
  return told.map((x) => (
    <section key={x.key} className={t.slip} data-tone="urgent" role="status" aria-label={x.title}>
      <h2 className={t.when}>{x.title}</h2>
      {x.why ? <p className={t.said}>“{x.why}”</p> : null}
      <p className={t.small}>{x.text}</p>
    </section>
  ));
}

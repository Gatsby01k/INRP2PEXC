import w from '../window/window.module.css';
import a from './ask.module.css';

/** The deal somebody wrote on the site, printed on the slip of the door they are at (DECISIONS D-52). */
export function AskedLines({ lines }: { lines: readonly (readonly [label: string, figure: string])[] }) {
  return (
    <dl className={`${w.fields} ${a.asked}`} data-testid="asked-deal">
      {lines.map(([label, figure]) => (
        <div key={label} className={w.field}>
          <dt>{label}</dt>
          <dd>{figure}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The address a trader picked for their exchange on the trader page, on the slip of their door: broken after its slash first. */
export function AddressLine({ label, host, name }: { label: string; host: string; name: string }) {
  return (
    <dl className={`${w.fields} ${a.asked} ${a.desk}`} data-testid="asked-name">
      <div className={w.field}>
        <dt>{label}</dt>
        <dd>
          {host}/<wbr />
          {name}
        </dd>
      </div>
    </dl>
  );
}

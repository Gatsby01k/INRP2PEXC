import type { ReactNode } from 'react';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { DeskTabs } from './DeskTabs.tsx';

/** A desk page's heading: the sign, and in the rail of the ledge under it the desk's sections. */
export function DeskHead({ eyebrow, title, status, lede, aside, waiting }: { eyebrow?: ReactNode; title: ReactNode; status?: ReactNode; lede?: ReactNode; aside?: ReactNode; waiting?: number }) {
  return <PageHead eyebrow={eyebrow} title={title} status={status} lede={lede} aside={aside} rail={<DeskTabs {...(waiting === undefined ? {} : { waiting })} />} />;
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ABOUT_PATH, pageForPath } from '../../../content/site.ts';
import { appOrigin } from '../../../server/site.ts';
import { AboutFirst, AboutSlip } from '../_landing/about/About.tsx';
import { pageMetadata } from '../metadata.ts';
import { SitePageView } from '../SitePageView.tsx';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const page = pageForPath(ABOUT_PATH);
  return page ? pageMetadata(page) : {};
}

/** Who runs INRP2P (DECISIONS D-50): a guide's own window and paper, with who is who and our accounts before the article. */
export default function Page() {
  const page = pageForPath(ABOUT_PATH);
  if (!page) notFound();
  const app = appOrigin();
  return <SitePageView page={page} slip={<AboutSlip into={(path) => `${app}${path}`} />} first={<AboutFirst />} />;
}

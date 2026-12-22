import 'server-only';
import { cookies, headers } from 'next/headers';
import { LANG_COOKIE, LANG_HEADER, type Lang, isLang } from './lang.ts';

/** The language this request is answered in: the link's, then the one chosen before, then English. */
export async function currentLang(): Promise<Lang> {
  const linked = (await headers()).get(LANG_HEADER);
  if (isLang(linked)) return linked;
  const kept = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(kept) ? kept : 'en';
}

import { LANG_PARAM, type Lang } from '../../i18n/lang.ts';

/** A link from the site into the app, in the language the window was speaking: each host keeps its own choice. */
export const speaking = (url: string, lang: Lang): string => (lang === 'en' ? url : `${url}${url.includes('?') ? '&' : '?'}${LANG_PARAM}=${lang}`);

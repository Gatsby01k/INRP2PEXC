import p from './print.module.css';
import w from './window.module.css';

/**
 * The classes of anything drawn over a page and outside its wall — a slip held up in front of it, a menu, a note: React
 * puts those at the end of the document, where the page's own names for its ink, its paper and its face do not reach.
 */
export const OVER = `${w.kit} ${p.print}`;

/** A room whose walls are the window's: the workspace, the entrance, a page of the site. */
export const ROOM = `${w.wall} ${p.print}`;

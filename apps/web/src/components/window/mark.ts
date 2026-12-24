/**
 * INRP2P's logo: the mark and the name, as shapes. It is the brand's and is never drawn anew: it is only placed, sized
 * and coloured. `Logo.tsx` stands it on a page; the page of a phone with no connection (`server/offline-page.ts`), the
 * share cards (`scripts/og-card.ts`) and the app's launch pictures (`scripts/app-splash.ts`), which have no React, take
 * the shapes from here, and the Android app keeps the same ones (`test/android-look.unit.test.ts`).
 */

/** The mark: `brand/inrp2p-mark.png` traced on its own 511 grid, one filled shape with the rupee cut out of the hub. */
export const MARK =
  'M100.35 267.71a157.25 157.25 0 0 1 90.19-156.23l11.12 23.84a130.95 130.95 0 0 0-75.11 130.09zM323.46 111.48a157.25 157.25 0 0 1 90.19 156.23l-26.2-2.3a130.95 130.95 0 0 0-75.11-130.09zM347.19 382.81a157.25 157.25 0 0 1-180.38 0l15.08-21.54a130.95 130.95 0 0 0 150.22 0zM244.79 204v-73h24.42v73zM305.42 270.13l63.22 36.5-12.24 21.2-63.22-36.5zM220.82 291.33l-63.22 36.5-12.24-21.2 63.22-36.5zM226.5 131.03a30.5 30.5 0 1 1 61 0 30.5 30.5 0 1 1-61 0zM333 315.49a30.5 30.5 0 1 1 61 0 30.5 30.5 0 1 1-61 0zM120 315.49a30.5 30.5 0 1 1 61 0 30.5 30.5 0 1 1-61 0zM187.5 254a69.5 69.5 0 1 1 139 0 69.5 69.5 0 1 1-139 0zM228.24 213.51a7.42 7.42 0 0 0 0 14.84h30.34a15.46 15.46 0 0 1 13.58 8.07h-43.92a7.42 7.42 0 0 0 0 14.84h43.9a15.46 15.46 0 0 1-13.56 8.02h-30.34a7.42 7.42 0 0 0 0 14.84h12.33l35.25 31.22a7.42 7.42 0 0 0 9.84-11.1l-23.02-20.39a30.3 30.3 0 0 0 25.41-22.93 7.42 7.42 0 0 0 0-14.16 30.3 30.3 0 0 0-3.41-8.41h1.18a7.42 7.42 0 0 0 0-14.84h-57.58z';
/** The ring with a hair of air around it, and the middle of the hub, on the same grid. */
export const MARK_BOX = '93 90 328 328';
export const MARK_MIDDLE = [257, 254] as const;

/** The name: "INRP2P" in Sora SemiBold set 0.02em tight, 1000 units to the size of the type, standing on 0. */
export const NAME =
  'M92 0v-730h142v730zM396 0v-730h232l308 612h33l-20 18v-630h134v730h-235l-306-612h-34l20-18v630zM1243 0v-735h142v735zM1688 0l-223-318h159l231 318zM1343-244v-115h185q40 0 68-16 29-16 45-45 15-28 15-66 0-38-15-67-16-29-45-45-28-16-68-16h-185v-121h171q88 0 152 26 64 27 100 79 34 53 34 134v16q0 80-35 132-35 52-99 78-64 26-152 26zM2065-224v-123h141q44 0 73-17 29-17 45-47 16-30 16-69 0-39-16-69-16-30-45-47-29-16-73-16h-141v-123h130q92 0 157 30 64 30 98 85 34 56 34 132v16q0 76-34 132-34 56-98 86-65 30-157 30zM1943 0v-735h142v735zM2556 0v-140q0-46 14-80 15-34 48-60 34-27 88-51l124-55q47-20 71-51 25-31 25-79 0-52-32-84-31-32-89-32-58 0-89 32-32 32-32 89h-137q0-67 29-122 28-55 86-86 57-32 143-32 85 0 143 31 56 31 86 83 28 51 28 115v12q0 82-45 137-46 55-135 94l-124 55q-36 16-49 32-14 16-14 44v64l-35-37h406v121zM3310-224v-123h142q42 0 72-17 30-17 45-47 16-30 16-69 0-39-16-69-15-30-45-47-30-16-72-16h-142v-123h130q92 0 156 30 65 30 99 85 34 56 34 132v16q0 76-34 132-34 56-99 86-64 30-156 30zM3188 0v-735h142v735z';
/** Where its first letter begins and its last one ends. */
export const NAME_EDGES = [92, 3729] as const;

/**
 * The two side by side, in the size of the type they stand in: the mark 1.7 of it, the name level with the hub. The
 * room between them is in the name's own box, so the logo is spaced the same wherever it stands.
 */
export const LOCKUP = {
  mark: { size: '1.7em', box: MARK_BOX },
  name: { width: '4.02em', height: '.774em', box: '-291 -752 4020 774' },
} as const;

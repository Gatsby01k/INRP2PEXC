/** A shutter's light (`Shutter.tsx`, and the page of a phone with no connection): how dark one rib is from its top edge to the next one's. */
export const RIB = [0.016, 0.054, 0.108, 0.164, 0.194, 0.152, 0.094, 0.043, 0.01, 0, 0.016] as const;
/** Its sides stand in the frame's shade. */
export const SHADE = [
  [0, 0.42],
  [0.035, 0.16],
  [0.085, 0],
  [0.915, 0],
  [0.965, 0.16],
  [1, 0.42],
] as const;

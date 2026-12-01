'use client';

import { openRobot } from '../../_robot/open.ts';
import { RobotFace } from '../../_robot/RobotFace.tsx';

/** Help on a deal, under the thumb: Bhai, who knows this deal and brings a person in when one is needed (ADR 0040). */
export function PhoneHelp({ className }: { className?: string | undefined }) {
  return (
    <button type="button" className={className} onClick={openRobot} aria-label="Help with this deal" aria-haspopup="dialog">
      <RobotFace face="calm" size={26} />
    </button>
  );
}

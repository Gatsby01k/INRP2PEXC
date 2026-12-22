import { Blank, BlankPapers } from './_window/Blank.tsx';
import { WaitFor } from './_window/WaitFor.tsx';

/**
 * What the workspace shows in the instant between a click and the server's answer: Bhai at his window with a slip not
 * written yet, or a counter with its sign dark and blank papers under it — whichever the page that comes is.
 */
export default function Loading() {
  return (
    <WaitFor exchange={<Blank />} deal={<Blank corner />}>
      <BlankPapers />
    </WaitFor>
  );
}

import { openConversation } from '@inrp2p/robot';
import { workspacePage } from '../../../server/client.ts';
import { robotSceneFor } from '../../../server/robot.ts';
import { PageHead } from '../_workspace/PageHead.tsx';
import { BhaiDialogue } from '../_robot/BhaiDialogue.tsx';
import styles from '../_robot/dialogue.module.css';

export const dynamic = 'force-dynamic';

/**
 * Bhai's own page (ADR 0034, ADR 0040): the conversation the masthead opens, with room — where a note from him or the
 * desk's answer to a question links to, and where a phone opens it. What he says first is read with the page.
 */
export default async function RobotPage() {
  const ctx = await workspacePage();
  const first = await openConversation(ctx.db, { ...(await robotSceneFor(ctx.db, ctx.access, null)), channel: 'APP' });
  return (
    <>
      <PageHead title="Bhai" lede="Your INRP2P robot: what is happening, and what he can do about it." />
      <div className={styles.page}>
        <BhaiDialogue focus={null} first={first} />
      </div>
    </>
  );
}

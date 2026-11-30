import { getImageProps } from 'next/image';
import icon from '../../../../../../../brand/app/icon-192.png';
import { APP_GET, APP_PATHS } from '../../../../content/site.ts';
import section from '../section.module.css';
import { IOS_SHEET_ID } from './ids.ts';
import { AndroidGlyph, ShareGlyph } from './IosSheet.tsx';
import { APP_QR_PATH, APP_QR_SIZE } from './qr.ts';
import styles from './app.module.css';
import { optic } from '../../../../components/optical.ts';

/** The phone's home screen around the app: other apps as quiet glass tiles, so INRP2P is the only one with a face. */
const GHOSTS = 11;

/**
 * The app (ADR 0035), on the home page after the workspace it is: get it on an Android phone straight from this site,
 * add it to an iPhone from Safari, or — on a computer — scan the code and do either on the phone. The page says which
 * phone it is on (AppReach.tsx sets `data-device`) and puts that phone's way first. Beside it, a phone's home screen
 * with INRP2P on it and the notifications the app brings: the reason to have it. Decorative; the buttons say it all.
 */
export function AppGet() {
  const { eyebrow, heading, lede, android, iphone, qr, mock } = APP_GET;
  const { props: iconProps } = getImageProps({ src: icon, alt: '', width: 64, height: 64 });
  const { props: smallIcon } = getImageProps({ src: icon, alt: '', width: 22, height: 22 });
  return (
    <section id="app" className={styles.app} aria-labelledby="app-title" data-device="other">
      <div className={section.inner}>
        <div className={styles.stage} data-field="">
          <div className={styles.copy}>
            <p className={styles.eyebrow}>
              <span className={styles.eyebrowChip} aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <rect x="7" y="2.75" width="10" height="18.5" rx="2.6" />
                  <path d="M10.6 18.1h2.8" />
                </svg>
              </span>
              {eyebrow}
            </p>
            <h2 id="app-title" className={styles.title} data-optic={optic(heading)}>
              {heading}
            </h2>
            <p className={styles.lede}>{lede}</p>

            <div className={styles.actions}>
              <a className={styles.get} data-kind="android" href={APP_PATHS.apk} download="INRP2P.apk" data-app-get="android">
                <AndroidGlyph className={styles.getGlyph} />
                <span className={styles.getText}>
                  <b>{android.label}</b>
                  <small>{android.detail}</small>
                </span>
                <svg className={styles.getArrow} viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 4v10m-4.5-4.5L10 14l4.5-4.5M5 16.5h10" />
                </svg>
              </a>
              <button type="button" className={styles.get} data-kind="iphone" popoverTarget={IOS_SHEET_ID} data-app-get="iphone">
                <ShareGlyph className={styles.getGlyph} />
                <span className={styles.getText}>
                  <b>{iphone.label}</b>
                  <small>{iphone.detail}</small>
                </span>
                <svg className={styles.getArrow} viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7.5 4.5 13 10l-5.5 5.5" />
                </svg>
              </button>
            </div>

            <div className={styles.qr}>
              <span className={styles.qrTile}>
                <svg viewBox={`-2 -2 ${APP_QR_SIZE + 4} ${APP_QR_SIZE + 4}`} shapeRendering="crispEdges" role="img" aria-label={qr.title}>
                  <path d={APP_QR_PATH} />
                </svg>
              </span>
              <span className={styles.qrText}>
                <b>{qr.title}</b>
                <small>{qr.body}</small>
              </span>
            </div>
          </div>

          <div className={styles.device} aria-hidden="true" data-app-phone="">
            <div className={styles.phone}>
              <span className={styles.island} />
              <span className={styles.status}>
                <b>9:41</b>
                <span className={styles.statusIcons}>
                  <svg viewBox="0 0 18 12">
                    <path d="M1 11h2V8H1zM5 11h2V6H5zM9 11h2V4H9zM13 11h2V1h-2z" />
                  </svg>
                  <svg viewBox="0 0 16 12">
                    <path d="M8 10.8 10 8.6a2.9 2.9 0 0 0-4 0zM8 1.2a10.4 10.4 0 0 0-7.3 3l1.5 1.6a8.2 8.2 0 0 1 11.6 0l1.5-1.6A10.4 10.4 0 0 0 8 1.2Zm0 3.6a6.8 6.8 0 0 0-4.8 2l1.5 1.5a4.6 4.6 0 0 1 6.6 0l1.5-1.5A6.8 6.8 0 0 0 8 4.8Z" />
                  </svg>
                  <span className={styles.battery}>
                    <i />
                  </span>
                </span>
              </span>

              <span className={styles.notes}>
                {mock.notes.map((n, i) => (
                  <span key={n.title} className={styles.note} style={{ ['--i' as string]: i }}>
                    <img {...smallIcon} className={styles.noteIcon} />
                    <span className={styles.noteText}>
                      <span className={styles.noteHead}>
                        {mock.app}
                        <small>{mock.now}</small>
                      </span>
                      <b>{n.title}</b>
                      <span>{n.body}</span>
                    </span>
                  </span>
                ))}
              </span>

              <span className={styles.grid}>
                {Array.from({ length: GHOSTS }, (_, i) => (
                  <span key={i} className={styles.ghost} />
                ))}
                <span className={styles.appTile}>
                  <span className={styles.appIcon}>
                    <img {...iconProps} />
                    <i className={styles.badge}>2</i>
                  </span>
                  <span className={styles.appName}>{mock.app}</span>
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

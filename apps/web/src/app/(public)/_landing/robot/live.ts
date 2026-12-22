/**
 * Whether this device should run the live robot or keep the still one it is already showing.
 *
 * The still robot is the same figure in the same pose, so nobody is shown less of the brand — only less motion.
 * It is kept for anyone who asked for reduced motion or for less data, for a connection the browser rates 3G or
 * slower (the live robot's code is about 150 KB compressed, fetched after the page — on such a link it would arrive long
 * after the visitor has moved on, and compete with what they did next), for small devices, and for any browser that
 * can only draw WebGL in software: there, a moving robot would cost the page its responsiveness, a bad trade on a
 * page somebody has work to do on. A device whose GPU turns out too slow once the robot is
 * drawing hands back to the still robot by itself (`governor.ts`).
 */
export function liveRobotAllowed(): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  if (nav.connection?.saveData) return false;
  if (/^(slow-2g|2g|3g)$/.test(nav.connection?.effectiveType ?? '')) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  if (nav.hardwareConcurrency < 4) return false;
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
}

/** Runs once the page has finished loading and the main thread is idle, so the robot never delays the page. */
export function whenSettled(run: () => void): () => void {
  let idle: number | undefined;
  let timer: number | undefined;
  const schedule = () => {
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run, { timeout: 2000 });
    else timer = window.setTimeout(run, 500);
  };
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
  return () => {
    window.removeEventListener('load', schedule);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) window.clearTimeout(timer);
  };
}

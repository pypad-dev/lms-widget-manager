// For the widget's side of sizing (SIZING.md): tells the host page how tall the widget's content is, as SYNC_HEIGHT, whenever it changes.
// The widget measures itself and the host only applies the number. It measures the body's own box, which is the content and nothing the host has set, and it does the work in
// requestAnimationFrame (not in the observer's callback, which avoids "ResizeObserver loop completed with undelivered notifications"). There is no timer to guess when to stop.
// The page needs automatic height (no `height: 100%` or `min-height: 100vh` on html or body), or the measurement includes the frame it is setting.

export interface ReportHeightOptions {
  /** The element whose box is the content. Default: the body. */
  element?: HTMLElement;
  /** Where the message goes. Default: the parent window, any origin. */
  post?: (message: { type: 'SYNC_HEIGHT'; payload: { height: number } }) => void;
  /** A change smaller than this (px) is not sent. Default 2. */
  minChange?: number;
}

/** Starts reporting; returns a function that stops. The first height is always sent (a host takes it as the sign the widget is up). A height of 0 (nothing to measure yet) is never sent. */
export function reportHeight(options: ReportHeightOptions = {}): () => void {
  const element = options.element ?? document.body;
  const post = options.post ?? ((message) => window.parent.postMessage(message, '*'));
  const minChange = options.minChange ?? 2;
  let last = NaN;
  let scheduled = false;

  const measure = () => {
    scheduled = false;
    const height = Math.ceil(element.getBoundingClientRect().height);
    if (!(height > 0) || height === last) return;
    if (Number.isFinite(last) && Math.abs(height - last) < minChange) return;
    last = height;
    post({ type: 'SYNC_HEIGHT', payload: { height } });
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(measure);
  };

  const observer = new ResizeObserver(schedule);
  observer.observe(element);
  schedule();
  return () => observer.disconnect();
}

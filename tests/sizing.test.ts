import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { WidgetController, DEFAULT_MIN_HEIGHT } from '../src/core/widget-controller';
import { reportHeight } from '../src/widget-client/report-height';
import type { IMessengerAdapter, IStorageAdapter, MessageHandler } from '../src/interfaces/contracts';

// Sizing (SIZING.md): the host applies only a height it can trust; the widget reports what it measures, only when it changed.

function makeController(options: ConstructorParameters<typeof WidgetController>[3] = {}, attributes: Record<string, string> = {}) {
  document.body.innerHTML = '<div id="mount" class="lms-widget-container"><iframe data-lms-widget></iframe></div>';
  const mount = document.getElementById('mount')!;
  for (const [name, value] of Object.entries(attributes)) mount.setAttribute(name, value);
  let handler: MessageHandler = () => {};
  const messenger = {
    sendLoadContent: () => {}, sendInsertContent: () => {}, sendSyncAck: () => {}, lockdown: () => {}, destroy: () => {},
    onMessage: (h: MessageHandler) => { handler = h; },
  } as unknown as IMessengerAdapter;
  const storage = { load: () => '', save: () => true, isReadOnly: () => false, getIdentifier: () => 'k', destroy: () => {}, onDisconnect: () => {} } as unknown as IStorageAdapter;
  const controller = new WidgetController(mount, storage, messenger, options);
  const frame = mount.querySelector('iframe')!;
  const report = (height: unknown) => handler('SYNC_HEIGHT', { height });
  return { controller, frame, report, handler };
}

describe('the host applying a reported height', () => {
  it('applies a good height, rounded up to a whole pixel', () => {
    const { frame, report } = makeController();
    report(310.2);
    expect(frame.style.height).toBe('311px');
  });
  it('accepts a bare number as the payload too', () => {
    const { frame, handler } = makeController();
    handler('SYNC_HEIGHT', 275);
    expect(frame.style.height).toBe('275px');
  });
  it('does not obey a report that is not a finite number, or is under the least', () => {
    const { frame, report } = makeController();
    report(400);
    for (const bad of [0, -20, 1, DEFAULT_MIN_HEIGHT - 1, NaN, Infinity, -Infinity, '500', null, undefined, {}]) {
      report(bad);
      expect(frame.style.height, String(bad)).toBe('400px');
    }
  });
  it('is idempotent: the same height twice changes nothing and calls the hook once', () => {
    const onHeight = vi.fn();
    const { frame, report } = makeController({ onHeight });
    report(300);
    report(300);
    report(300.0);
    expect(frame.style.height).toBe('300px');
    expect(onHeight).toHaveBeenCalledTimes(1);
    expect(onHeight).toHaveBeenCalledWith(300);
  });
  it('follows the widget both ways, taller and shorter', () => {
    const { frame, report } = makeController();
    report(600);
    report(250);
    expect(frame.style.height).toBe('250px');
  });
  it('uses the least height the host asks for, by option or by attribute, and the same one for every report', () => {
    const byOption = makeController({ minHeight: 180 });
    byOption.report(179);
    expect(byOption.frame.style.height).toBe('');
    byOption.report(180);
    expect(byOption.frame.style.height).toBe('180px');
    const byAttribute = makeController({}, { 'data-lms-min-height': '120' });
    byAttribute.report(119);
    expect(byAttribute.frame.style.height).toBe('');
    byAttribute.report(120);
    expect(byAttribute.frame.style.height).toBe('120px');
  });
  it('falls back to the default least height when the one asked for is not usable', () => {
    for (const minHeight of [0, -5, NaN, Infinity]) {
      const { frame, report } = makeController({ minHeight });
      report(DEFAULT_MIN_HEIGHT - 1);
      expect(frame.style.height).toBe('');
      report(DEFAULT_MIN_HEIGHT);
      expect(frame.style.height).toBe(`${DEFAULT_MIN_HEIGHT}px`);
    }
  });
});

describe('the widget reporting its height', () => {
  let callbacks: Array<() => void>;
  let frames: Array<() => void>;
  let height: number;
  let element: HTMLElement;
  let posted: number[];

  beforeEach(() => {
    callbacks = []; frames = []; height = 300; posted = [];
    (globalThis as any).ResizeObserver = class { constructor(cb: () => void) { callbacks.push(cb); } observe() {} disconnect() { callbacks.length = 0; } };
    (globalThis as any).requestAnimationFrame = (cb: () => void) => { frames.push(cb); return frames.length; };
    element = document.createElement('div');
    element.getBoundingClientRect = () => ({ height } as DOMRect);
  });
  afterEach(() => { delete (globalThis as any).ResizeObserver; });
  const start = (extra = {}) => reportHeight({ element, post: (m) => posted.push(m.payload.height), ...extra });
  const flush = () => { const run = frames.splice(0); run.forEach((f) => f()); };
  const resize = (to: number) => { height = to; callbacks.forEach((cb) => cb()); flush(); };

  it('sends the first height at once, from the element\'s own box (rounded up)', () => {
    height = 300.4;
    start();
    flush();
    expect(posted).toEqual([301]);
  });
  it('does its work in a frame, not inside the observer\'s callback', () => {
    start();
    flush();
    posted.length = 0;
    height = 500;
    callbacks.forEach((cb) => cb());
    expect(posted).toEqual([]); // (nothing yet: the callback only asked for a frame)
    flush();
    expect(posted).toEqual([500]);
  });
  it('sends many changes in one frame as one report', () => {
    start();
    flush();
    posted.length = 0;
    height = 400; callbacks.forEach((cb) => cb());
    height = 450; callbacks.forEach((cb) => cb());
    height = 480; callbacks.forEach((cb) => cb());
    flush();
    expect(posted).toEqual([480]);
  });
  it('skips a change under 2px and a repeat, and sends both a growth and a shrink', () => {
    start();
    flush();
    resize(301);
    resize(300);
    expect(posted).toEqual([300]);
    resize(520);
    resize(260);
    expect(posted).toEqual([300, 520, 260]);
  });
  it('never sends a height of 0 (nothing to measure yet, or a hidden frame)', () => {
    height = 0;
    start();
    flush();
    expect(posted).toEqual([]);
    resize(0);
    expect(posted).toEqual([]);
    resize(350);
    expect(posted).toEqual([350]);
  });
  it('stops when asked', () => {
    const stop = start();
    flush();
    stop();
    expect(callbacks).toEqual([]);
  });
});

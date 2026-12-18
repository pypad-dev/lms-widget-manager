/**
 * Extensions: optional features that attach to the manager without being part of its core (grading is the first: src/grading). The core knows nothing of what an extension does. It
 * offers one hook, called when a widget has been set up, and an extension is in the bundle only if the entry file registers it (src/index.ts: take its line out, and it is gone).
 */

import type { IWidgetConfig } from '../interfaces/contracts';
import type { WidgetController } from './widget-controller';

/** A message for a widget: `{ type, payload }`, the shape every message here has. */
export interface WidgetMessage {
  type: string;
  payload?: unknown;
}

/** What the core gives an extension about the page. */
export interface ManagerContext {
  document: Document;
  /** Every widget set up on the page so far. */
  controllers(): readonly WidgetController[];
}

export interface ManagerExtension {
  name: string;
  /** A widget has been set up (its messenger is ready). */
  widgetReady?(controller: WidgetController, context: ManagerContext): void;
  /**
   * The message that starts a widget this extension knows (its own kind of widget), sent in place of the core's LOAD_CONTENT, or null for a widget it does not know.
   * `content` is the answer as stored, already decoded; `config` says what the page is (runMode, isReadOnly). Called whenever the core would send LOAD_CONTENT.
   */
  startMessage?(controller: WidgetController, content: string, config: IWidgetConfig): WidgetMessage | null | undefined;
}

const extensions: ManagerExtension[] = [];

/** Adds an extension (once: a second one of the same name is ignored). */
export function registerExtension(extension: ManagerExtension): void {
  if (!extensions.some((e) => e.name === extension.name)) extensions.push(extension);
}

/** Takes an extension away again (for a page that no longer wants it, and for tests). */
export function unregisterExtension(name: string): void {
  const at = extensions.findIndex((e) => e.name === name);
  if (at !== -1) extensions.splice(at, 1);
}

/** The start message an extension gives for this widget, or null when none knows it (the core then sends LOAD_CONTENT). One that fails is passed over. */
export function startMessageFor(controller: WidgetController, content: string, config: IWidgetConfig): WidgetMessage | null {
  for (const extension of extensions) {
    try {
      const message = extension.startMessage?.(controller, content, config);
      if (message) return message;
    } catch (error) { console.error(`[LMS Widget Manager] The ${extension.name} extension failed to start a widget:`, error); }
  }
  return null;
}

/**
 * Extensions a page set out before the manager loaded: `window.LMSWidgetManagerExtensions = [extension, ...]`. A widget's loader loads the manager itself, after the
 * widget's frame may already have said it is ready, so an extension registered after loading could miss the first widget. Those queued are registered now, and one pushed
 * later is registered at once.
 */
export function registerQueuedExtensions(scope: { LMSWidgetManagerExtensions?: ManagerExtension[] } = globalThis as never): void {
  const queued = Array.isArray(scope.LMSWidgetManagerExtensions) ? scope.LMSWidgetManagerExtensions : [];
  for (const extension of queued) registerExtension(extension);
  const live = [...queued] as ManagerExtension[];
  live.push = (...more: ManagerExtension[]): number => { for (const extension of more) registerExtension(extension); return Array.prototype.push.apply(live, more); };
  scope.LMSWidgetManagerExtensions = live;
}

/** Tells the extensions a widget is ready. One that fails does not stop the others, or the widget. */
export function notifyWidgetReady(controller: WidgetController, context: ManagerContext): void {
  for (const extension of extensions) {
    try { extension.widgetReady?.(controller, context); } catch (error) { console.error(`[LMS Widget Manager] The ${extension.name} extension failed:`, error); }
  }
}

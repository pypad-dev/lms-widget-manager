import { test, expect, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { WidgetController } from '../src/core/widget-controller.ts';
import { registerExtension, unregisterExtension, registerQueuedExtensions, type ManagerExtension } from '../src/core/extensions.ts';
import type { IStorageAdapter, IMessengerAdapter, MessageHandler, IWidgetConfig } from '../src/interfaces/contracts.ts';

// An extension may start the widgets it knows with a message of their own (in place of LOAD_CONTENT); extensions a loader queued before the manager loaded are registered.

function setup(withSend = true) {
  const dom = new JSDOM('<!DOCTYPE html><div id="m" data-kind="mine"></div><div id="o"></div>');
  const sent: { type: string; payload?: unknown }[] = [];
  const loads: string[] = [];
  const storage: IStorageAdapter = { load: () => 'the answer', save: () => true, isReadOnly: () => false, getIdentifier: () => 'id' };
  const messenger = (): IMessengerAdapter => ({
    sendLoadContent: (content: string) => { loads.push(content); },
    sendInsertContent: () => {},
    sendSyncAck: () => {},
    onMessage: (_handler: MessageHandler) => {},
    lockdown: () => {},
    ...(withSend ? { send: (message: { type: string; payload?: unknown }) => { sent.push(message); } } : {}),
  });
  return { dom, sent, loads, storage, messenger };
}

const mine: ManagerExtension = {
  name: 'test-mine',
  startMessage: (controller, content, config: IWidgetConfig) => controller.getMountPoint().dataset.kind === 'mine' ? { type: 'MINE_START', payload: { answer: content, mode: config.runMode } } : null,
};

afterEach(() => unregisterExtension('test-mine'));

test('an extension starts a widget it knows with its own message, given the decoded answer and the page\'s mode; the core sends no LOAD_CONTENT', () => {
  registerExtension(mine);
  const { dom, sent, loads, storage, messenger } = setup();
  new WidgetController(dom.window.document.getElementById('m')!, storage, messenger(), { runMode: 'review' });
  expect(sent).toEqual([{ type: 'MINE_START', payload: { answer: 'the answer', mode: 'review' } }]);
  expect(loads).toEqual([]);
});

test('a widget no extension knows gets LOAD_CONTENT as before', () => {
  registerExtension(mine);
  const { dom, sent, loads, storage, messenger } = setup();
  new WidgetController(dom.window.document.getElementById('o')!, storage, messenger());
  expect(sent).toEqual([]);
  expect(loads).toEqual(['the answer']);
});

test('a messenger that cannot send a message of its own gets LOAD_CONTENT, extension or not', () => {
  registerExtension(mine);
  const { dom, loads, storage, messenger } = setup(false);
  new WidgetController(dom.window.document.getElementById('m')!, storage, messenger());
  expect(loads).toEqual(['the answer']);
});

test('an extension that throws is passed over, and the widget still starts', () => {
  registerExtension({ name: 'test-mine', startMessage: () => { throw new Error('broken'); } });
  const { dom, loads, storage, messenger } = setup();
  const errors = console.error; console.error = () => {};
  try { new WidgetController(dom.window.document.getElementById('m')!, storage, messenger()); } finally { console.error = errors; }
  expect(loads).toEqual(['the answer']);
});

test('extensions queued before the manager loaded are registered, and one pushed later is registered at once', () => {
  const scope: { LMSWidgetManagerExtensions?: ManagerExtension[] } = { LMSWidgetManagerExtensions: [mine] };
  registerQueuedExtensions(scope);
  const { dom, sent, storage, messenger } = setup();
  new WidgetController(dom.window.document.getElementById('m')!, storage, messenger());
  expect(sent.map((m) => m.type)).toEqual(['MINE_START']);
  unregisterExtension('test-mine');
  scope.LMSWidgetManagerExtensions!.push(mine);
  const again = setup();
  new WidgetController(again.dom.window.document.getElementById('m')!, again.storage, again.messenger());
  expect(again.sent.map((m) => m.type)).toEqual(['MINE_START']);
});

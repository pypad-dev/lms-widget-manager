import { describe, it, expect, afterEach } from 'vitest';
import { hostField } from '../src/adapters/fields/host-field.ts';
import { MoodleTextareaAdapter } from '../src/adapters/storage/moodle-textarea.ts';

// A field of the host's page, whatever draws it (src/adapters/fields/host-field.ts): a plain textarea, TinyMCE or Atto. Fakes behave as the editors do where it matters: TinyMCE throws
// when given content before it has started, rewrites what it is given as HTML (a line break is not kept), and writes its own content into the textarea when saved.

/** A TinyMCE over `textarea`: `started` false until `start()`. */
function fakeTiny(textarea: HTMLTextAreaElement) {
  let content = '';
  let onInit: (() => void) | null = null;
  const editor = {
    initialized: undefined as boolean | undefined,
    setContent: (html: string) => { if (!editor.initialized) throw new TypeError("undefined is not an object (evaluating 'e.parser.parse')"); content = html.replace(/\n/g, ' '); },     // (as HTML: a line break is a space)
    getContent: () => content,
    save: () => { textarea.value = content; },
    fire: () => undefined,
    on: (name: string, then: () => void) => { if (name === 'init') onInit = then; },
  };
  (window as any).tinymce = { get: (id: string) => (id === textarea.id ? editor : null) };
  return { editor, start: () => { content = textarea.value; editor.initialized = true; onInit?.(); } };
}
const box = (): HTMLTextAreaElement => { document.body.innerHTML = '<form><textarea id="q1_answer_id" name="q1:1_answer"></textarea></form>'; return document.querySelector('textarea')!; };

afterEach(() => { delete (window as any).tinymce; document.body.innerHTML = ''; });

describe('a field of the host\'s page', () => {
  it('a plain textarea: what is written is what is read', () => {
    const field = hostField(box());
    expect(field.kind).toBe('textarea');
    expect(field.writeText('a\nb < c')).toBe('a\nb < c');
    expect(field.read()).toBe('a\nb < c');
  });

  it('TinyMCE that has not started: the text goes into the textarea now, and into the editor when it starts', () => {
    const textarea = box();
    const tiny = fakeTiny(textarea);
    const field = hostField(textarea);
    expect(field.kind).toBe('tinymce');
    expect(field.writeHtml('<p>comment</p>')).toBe('<p>comment</p>');
    tiny.start();
    expect(tiny.editor.getContent()).toBe('<p>comment</p>');
    expect(field.readHtml()).toBe('<p>comment</p>');
  });

  it('TinyMCE: text is read back as text (tags and entities taken out), and what the editor changed is seen in what is read back', () => {
    const textarea = box();
    fakeTiny(textarea).start();
    const field = hostField(textarea);
    expect(field.writeText('x < y\nnext line')).toBe('x < y next line');                     // (the editor did not keep the line break)
  });

  it('Atto: its editable area and the textarea both get it', () => {
    const textarea = box();
    const atto = document.createElement('div');
    atto.id = `${textarea.id}editable`;
    document.body.append(atto);
    const field = hostField(textarea);
    expect(field.kind).toBe('atto');
    field.writeHtml('<p>there</p>');
    expect(atto.innerHTML).toBe('<p>there</p>');
    expect(textarea.value).toBe('<p>there</p>');
  });
});

describe('an answer in a box an editor draws (docs/RELIABILITY-PLAN.md: the field layer)', () => {
  it('is kept whole: written so the editor cannot change it, and read back as it was written', () => {
    const textarea = box();
    fakeTiny(textarea).start();
    const store = new MoodleTextareaAdapter(textarea, { localBackup: false });
    const answer = '# %% [pypad-start] v1\n\nprint(1 < 2)\n';
    expect(store.save(answer)).toBe(true);
    expect(new MoodleTextareaAdapter(textarea, { localBackup: false }).load()).toBe(answer);
  });

  it('in a plain textarea is stored as plain text, as before', () => {
    const textarea = box();
    const store = new MoodleTextareaAdapter(textarea, { localBackup: false });
    expect(store.save('print(1)\n')).toBe(true);
    expect(textarea.value).toBe('print(1)\n');
  });
});

describe('a marker\'s comment kept only in its editor', () => {
  it('counts as their work, so a run of the tests does not write over it (in WebKit the textarea is empty until the form is sent)', async () => {
    const { moodleGradingAdapter } = await import('../src/adapters/grading/moodle.ts');
    document.body.innerHTML = '<textarea id="q1:1_-comment_id" name="q1:1_-comment"></textarea>';
    const comment = document.querySelector('textarea')!;
    const tiny = fakeTiny(comment);
    tiny.start();
    tiny.editor.setContent('<p>Well done</p>');
    expect(comment.value).toBe('');
    expect(moodleGradingAdapter.hasWork({ mark: null, maxMark: null, comment }, 'comment')).toBe(true);
  });
});

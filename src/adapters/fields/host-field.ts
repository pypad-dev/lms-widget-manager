/**
 * A field of the host's page, whatever draws it: a plain textarea, TinyMCE (Moodle's editor), or Atto (Moodle's editor before 5). The answer store and the grading adapter write and read
 * through this, so neither needs to know which: TinyMCE that has not started yet drops what it is given (in WebKit it throws "e.parser.parse"), it rewrites what it is given as HTML (a line
 * break is not kept), and it writes its own content into the textarea when the form is sent; Atto keeps its text in an editable area of its own. Every write says what reads back, so a
 * caller can see whether what it wrote was kept as it was.
 */

export type FieldKind = 'textarea' | 'tinymce' | 'atto';

interface TinyEditor {
  setContent(html: string): void;
  getContent?(): string;
  save(): void;
  fire?(name: string): void;
  initialized?: boolean;
  on?(name: string, then: () => void): void;
}

export interface HostField {
  readonly kind: FieldKind;
  /** The field's text: what is in it, without an editor's tags and entities. */
  read(): string;
  /** The field's content as it is (an editor's HTML). */
  readHtml(): string;
  /** Writes `text` as text (an editor is given it escaped); returns what reads back as text. */
  writeText(text: string): string;
  /** Writes `html` (a comment); returns what reads back. */
  writeHtml(html: string): string;
}

/** Puts a value in a textarea or input as if it had been typed (the form and Moodle's own scripts see the change). */
export function setFieldValue(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML as the text it shows: tags out, a paragraph or line break as a line break, entities read. */
export function textOf(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n')}</body>`, 'text/html');
  return doc.body.textContent ?? '';
}

export function hostField(textarea: HTMLTextAreaElement): HostField {
  const view = textarea.ownerDocument.defaultView as (Window & { tinymce?: { get(id: string): TinyEditor | null } }) | null;
  const tiny = (): TinyEditor | null => (textarea.id ? view?.tinymce?.get(textarea.id) ?? null : null);
  const atto = (): HTMLElement | null => (textarea.id ? textarea.ownerDocument.getElementById(`${textarea.id}editable`) : null);
  const kind = (): FieldKind => (tiny() ? 'tinymce' : atto() ? 'atto' : 'textarea');

  const readHtml = (): string => {
    const editor = tiny();
    if (editor && editor.initialized === true && typeof editor.getContent === 'function') return editor.getContent();
    const area = atto();
    if (area && !editor) return area.innerHTML;
    return textarea.value;
  };
  const writeHtml = (html: string): string => {
    const editor = tiny();
    if (editor) {
      const apply = (): void => { editor.setContent(html); editor.save(); editor.fire?.('change'); };       // (save: the textarea the form sends)
      const later = (): void => { setFieldValue(textarea, html); editor.on?.('init', apply); };            // (it reads the textarea when it starts, and is given it then)
      if (editor.initialized !== true) later();                                    // (an editor that has not started cannot take content)
      else { try { apply(); } catch { later(); } }
      return readHtml();
    }
    const area = atto();
    if (area) area.innerHTML = html;
    setFieldValue(textarea, html);
    return readHtml();
  };
  return {
    get kind() { return kind(); },
    readHtml,
    read: () => (kind() === 'textarea' ? textarea.value : textOf(readHtml())),
    writeHtml,
    writeText: (text: string) => {
      if (kind() === 'textarea') { setFieldValue(textarea, text); return textarea.value; }
      return textOf(writeHtml(escapeHtml(text)));
    },
  };
}

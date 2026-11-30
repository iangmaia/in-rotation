import { Parser } from 'htmlparser2';

const BLOCKS = new Set(['p', 'div', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol']);

/** Plain text from a fragment of HTML: paragraphs become blank lines, <br> a newline, entities decoded. */
export function htmlToText(html: string): string {
  let out = '';
  const breakParagraph = () => { if (out && !out.endsWith('\n\n')) out = out.replace(/\n?$/, '\n\n'); };
  const parser = new Parser({
    onopentag(name) { if (name === 'br') out += '\n'; else if (BLOCKS.has(name)) breakParagraph(); },
    ontext(text) { out += text; },
    onclosetag(name) { if (BLOCKS.has(name)) breakParagraph(); },
  }, { decodeEntities: true });
  parser.write(html);
  parser.end();
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when `text` contains one of the muted words or phrases as a whole word, ignoring case. */
export function isMuted(text: string, mute: string[]): boolean {
  return mute.some(term => term.trim() && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term.trim())}($|[^\\p{L}\\p{N}])`, 'iu').test(text));
}

// Regressions from the export-variant bug bash: line endings, encodings, HTML links, /_u/ handles.
import { describe, expect, it } from 'vitest';
import { decodeText, igUsername, parseFiles, parseInstagramFollowingJson, parseInstagramHtml, parseLinkedInConnectionsCsv } from '..';

const HEADER = 'First Name,Last Name,URL,Email Address,Company,Position,Connected On';

describe('export variants', () => {
  it('finds the Connections header when lines end in a bare CR (CSV re-saved on a Mac)', () => {
    const csv = `Notes:\r"When exporting your connection data..."\r\r${HEADER}\rAli,K,https://www.linkedin.com/in/ali-k,,Shopify,Designer,05 Dec 2024\r`;
    const r = parseLinkedInConnectionsCsv(csv);
    expect(r.warnings).toEqual([]);
    expect(r.connections).toEqual([{ slug: 'ali-k', firstName: 'Ali', lastName: 'K', company: 'Shopify', position: 'Designer', connectedOn: '2024-12-05' }]);
  });

  it('ignores Instagram links that are not profiles (HTML export)', () => {
    const html = '<a href="https://www.instagram.com/accounts/login">x</a><a href="https://www.instagram.com/p/Cx1/">post</a>'
      + '<a target="_blank" href="https://www.instagram.com/foo.bar">foo.bar</a><a href="https://www.instagram.com/_u/baz">baz</a>';
    expect(parseInstagramHtml(html).refs.map((r) => r.username)).toEqual(['foo.bar', 'baz']);
    expect(igUsername('https://www.instagram.com/explore/tags/x')).toBeNull();
    expect(igUsername('explore.more')).toBe('explore.more');
  });

  it('decodes UTF-16 and Windows-1252 files instead of garbling names', async () => {
    const csv = `${HEADER}\nZoë,Müller,https://www.linkedin.com/in/zoe-m,,Café Co,Barista,05 Dec 2024\n`;
    const utf16 = new Uint8Array(2 + csv.length * 2);
    utf16[0] = 0xff; utf16[1] = 0xfe;
    for (let i = 0; i < csv.length; i++) { utf16[2 + i * 2] = csv.charCodeAt(i) & 0xff; utf16[3 + i * 2] = csv.charCodeAt(i) >> 8; }
    const cp1252 = Uint8Array.from(csv, (c) => c.charCodeAt(0)); // all chars here are < 0x100
    expect(decodeText(utf16)).toBe(csv);
    expect(decodeText(cp1252)).toBe(csv);
    expect(decodeText(new TextEncoder().encode(csv))).toBe(csv);
    for (const bytes of [utf16, cp1252]) {
      const { partial } = await parseFiles([new File([bytes as BlobPart], 'Connections.csv')]);
      expect(partial.linkedin?.connections[0]).toMatchObject({ firstName: 'Zoë', lastName: 'Müller', company: 'Café Co' });
    }
  });

  it('keeps a follow whose username is only in the title (empty string_list_data)', () => {
    const json = JSON.stringify({ relationships_following: [
      { title: 'Only.Title', string_list_data: [] },
      { title: '', string_list_data: [] },
    ] });
    const r = parseInstagramFollowingJson(json);
    expect(r.refs).toEqual([{ username: 'only.title' }]);
    expect(r.rowsDropped).toBe(1);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  classifyByName, finalizeUpload, fixMojibake, hasUsableData, igTimestampToIso, igUsername, igUsernameFromZipName,
  liSlugFromUrl, parseFiles, parseInstagramFollowersJson, parseInstagramFollowingJson, parseInstagramHtml,
  parseInstagramProfileJson, parseLinkedInConnectionsCsv, parseLinkedInDate, parseLinkedInEducationCsv,
  parseLinkedInInvitationsCsv, parseLinkedInPositionsCsv, parseLinkedInProfileCsv, parseLinkedInSkillsCsv, sniffContent,
} from '../index';

const PREAMBLE =
  'Notes:\n"When exporting your connection data, you may notice that some of the email addresses are missing. You will only see email addresses for connections who have allowed their connections to see or download their email address using this setting https://www.linkedin.com/psettings/privacy/email. You can learn more here https://www.linkedin.com/help/linkedin/answer/261"\n\n';
const CONNECTIONS = `${PREAMBLE}First Name,Last Name,URL,Email Address,Company,Position,Connected On
Priya,Raman,https://www.linkedin.com/in/priya-raman-4b12a9,,Northwind Labs,Senior Data Scientist,05 Dec 2024
Marcus,"O'Neil, PhD",https://www.linkedin.com/in/marcusoneil,marcus@example.com,"Acme, Inc.",VP of Engineering,17 Nov 2023
Zoë 🚀,Müller,https://www.linkedin.com/in/zo%C3%AB-m%C3%BCller-77,,,Founder,1 Jan 2020
,,,,,,02 Feb 2019
No,Url,,nourl@example.com,Ghost Co,Ghost,03 Mar 2021
Priya,Raman,https://www.linkedin.com/in/Priya-Raman-4b12a9/,,Northwind Labs,Senior Data Scientist,05 Dec 2023
`;
const PROFILE = `First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers
Sam,Okafor,,"12 Fake St, Palo Alto",Mar 3,CS student at Example University,"Builder.
Second line of summary.",Computer Software,94301,"Palo Alto, California, United States",[samok],[PORTFOLIO:https://example.com],
`;
const POSITIONS = `Company Name,Title,Description,Location,Started On,Finished On
Northwind Labs,Software Engineering Intern,"Built things, shipped things",San Francisco Bay Area,Jun 2025,Sep 2025
Example University,Teaching Assistant,,Stanford,Jan 2026,
`;
const EDUCATION = `School Name,Start Date,End Date,Notes,Degree Name,Activities
Example University,2023,2027,,BS Computer Science,"Robotics Club, Hack Club"
`;
const SKILLS = 'Name\nTypeScript\nGraph Theory\ntypescript\n';
const INVITATIONS = `From,To,Sent At,Message,Direction,inviterProfileUrl,inviteeProfileUrl
Sam Okafor,Lena Park,"11/20/26, 4:15 PM",,OUTGOING,https://www.linkedin.com/in/Sam-Okafor,https://www.linkedin.com/in/lenapark
Dev Shah,Sam Okafor,"11/02/26, 9:01 AM","Great meeting you! Call me at +1 415 555 0100",INCOMING,https://www.linkedin.com/in/devshah,https://www.linkedin.com/in/sam-okafor
`;
const FOLLOWERS = JSON.stringify([
  { title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/lena.park', value: 'lena.park', timestamp: 1699900000 }] },
  { title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/dev_shah99', value: 'dev_shah99', timestamp: 1712345678 }] },
  { title: '', media_list_data: [], string_list_data: [] },
]);
const FOLLOWING = JSON.stringify({
  relationships_following: [
    { title: 'lena.park', string_list_data: [{ href: 'https://www.instagram.com/_u/lena.park', timestamp: 1699800000 }] },
    { title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/natgeo', value: 'natgeo', timestamp: 1650000000 }] },
    { title: 'Mixed.Case_User', string_list_data: [{ href: 'https://www.instagram.com/_u/Mixed.Case_User/', timestamp: 0 }] },
    { title: '', string_list_data: [{ href: 'https://www.instagram.com/_u/href.only/?hl=en', timestamp: 1731000000000 }] },
  ],
});
// Raw text exactly as Meta writes it: UTF-8 bytes as \u00XX escapes.
const IG_PROFILE = String.raw`{ "profile_user": [ { "title": "", "media_map_data": {}, "string_map_data": {
  "Email": { "href": "", "value": "sam@example.com", "timestamp": 0 },
  "Phone Number": { "href": "", "value": "+15550100", "timestamp": 0 },
  "Username": { "href": "", "value": "Sam.Okafor", "timestamp": 0 },
  "Name": { "href": "", "value": "Sam ð\u009f\u009a\u0080 JosÃ©", "timestamp": 0 },
  "Private Account": { "href": "", "value": "False", "timestamp": 0 } } } ] }`;

const noEmail = (v: unknown) => expect(JSON.stringify(v)).not.toMatch(/@[a-z0-9-]+\.[a-z]/i);

describe('normalizers', () => {
  it('liSlugFromUrl', () => {
    expect(liSlugFromUrl('https://www.linkedin.com/in/Ali-K/')).toBe('ali-k');
    expect(liSlugFromUrl('http://uk.linkedin.com/in/ali-k/en?trk=x')).toBe('ali-k');
    expect(liSlugFromUrl('linkedin.com/in/ali-k')).toBe('ali-k');
    expect(liSlugFromUrl('Ali-K')).toBe('ali-k');
    expect(liSlugFromUrl('https://www.linkedin.com/in/zo%C3%AB-m%C3%BCller-77')).toBe('zoë-müller-77');
    expect(liSlugFromUrl('https://www.linkedin.com/company/acme')).toBeNull();
    expect(liSlugFromUrl('https://evil.com/in/ali-k')).toBeNull();
    expect(liSlugFromUrl('')).toBeNull();
  });
  it('igUsername', () => {
    expect(igUsername('@Ali.K')).toBe('ali.k');
    expect(igUsername('https://www.instagram.com/_u/Ali.K/?hl=en')).toBe('ali.k');
    expect(igUsername('instagram.com/ali_k')).toBe('ali_k');
    expect(igUsername('not a handle')).toBeNull();
    expect(igUsername('')).toBeNull();
  });
});

describe('LinkedIn Connections.csv', () => {
  it('handles the Notes preamble, quoting, dates, missing URLs and duplicates', () => {
    const r = parseLinkedInConnectionsCsv(CONNECTIONS);
    expect(r.rowsSeen).toBe(6);
    expect(r.connections.map((c) => c.slug)).toEqual(['priya-raman-4b12a9', 'marcusoneil', 'zoë-müller-77']);
    expect(r.droppedNoUrl).toBe(2);
    expect(r.duplicates).toBe(1);
    expect(r.rowsDropped).toBe(3);
    expect(r.connections[0]).toEqual({
      slug: 'priya-raman-4b12a9', firstName: 'Priya', lastName: 'Raman',
      company: 'Northwind Labs', position: 'Senior Data Scientist', connectedOn: '2023-12-05', // earliest of the duplicates
    });
    expect(r.connections[1]).toMatchObject({ lastName: "O'Neil, PhD", company: 'Acme, Inc.', connectedOn: '2023-11-17' });
    expect(r.connections[2]).toMatchObject({ firstName: 'Zoë 🚀', position: 'Founder', connectedOn: '2020-01-01' });
    expect(r.connections[2].company).toBeUndefined();
    expect(r.hasCompanyColumns).toBe(true);
  });
  it('never outputs an email address', () => {
    const r = parseLinkedInConnectionsCsv(CONNECTIONS + 'Eve bob@example.com,Mail,https://www.linkedin.com/in/eve,eve@example.com,Mail Co,write to eve@example.com,01 Jan 2021\n');
    noEmail(r);
    expect(r.connections.find((c) => c.slug === 'eve')).toMatchObject({ firstName: 'Eve', position: 'write to' });
  });
  it('handles BOM + CRLF + no preamble + missing Company/Position columns (post 2026-12-20)', () => {
    const text = '﻿First Name,Last Name,URL,Connected On\r\nPriya,Raman,https://www.linkedin.com/in/priya-raman-4b12a9,05 Dec 2024\r\n';
    const r = parseLinkedInConnectionsCsv(text);
    expect(r.connections).toEqual([{ slug: 'priya-raman-4b12a9', firstName: 'Priya', lastName: 'Raman', connectedOn: '2024-12-05' }]);
    expect(r.hasCompanyColumns).toBe(false);
    expect(r.warnings.join(' ')).toMatch(/Company/);
  });
  it('tolerates header drift and a changed preamble', () => {
    const text = 'Some new localized note\n"blah, blah"\n\n url , FIRST NAME ,Last Name,Connected On\nhttps://www.linkedin.com/in/a-b,A,B,bad date\n';
    const r = parseLinkedInConnectionsCsv(text);
    expect(r.connections).toEqual([{ slug: 'a-b', firstName: 'A', lastName: 'B' }]);
  });
  it('does not throw on junk', () => {
    expect(parseLinkedInConnectionsCsv('').connections).toEqual([]);
    expect(parseLinkedInConnectionsCsv('a,b,c\n1,2,3\n').connections).toEqual([]);
    expect(parseLinkedInConnectionsCsv('{"not":"csv"}').connections).toEqual([]);
  });
  it('parses 30k rows quickly', () => {
    const rows: string[] = [];
    for (let i = 0; i < 30000; i++) rows.push(`F${i},L${i},https://www.linkedin.com/in/person-${i},,Company ${i % 500},Engineer,${String((i % 28) + 1).padStart(2, '0')} Mar 2021`);
    const t = Date.now();
    const r = parseLinkedInConnectionsCsv(`${PREAMBLE}First Name,Last Name,URL,Email Address,Company,Position,Connected On\n${rows.join('\n')}\n`);
    expect(r.connections).toHaveLength(30000);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

describe('LinkedIn dates', () => {
  it('parses known shapes and rejects the rest', () => {
    expect(parseLinkedInDate('05 Dec 2024')).toBe('2024-12-05');
    expect(parseLinkedInDate('5 Dec 2024')).toBe('2024-12-05');
    expect(parseLinkedInDate('Jan 2022')).toBe('2022-01');
    expect(parseLinkedInDate('2023')).toBe('2023');
    expect(parseLinkedInDate('12/5/24, 3:04 PM')).toBe('2024-12-05');
    expect(parseLinkedInDate('45 Foo 2024')).toBeUndefined();
    expect(parseLinkedInDate('')).toBeUndefined();
    expect(parseLinkedInDate(undefined)).toBeUndefined();
  });
});

describe('other LinkedIn files', () => {
  it('Profile.csv keeps only name, headline, industry, location', () => {
    const p = parseLinkedInProfileCsv(PROFILE);
    expect(p).toEqual({
      firstName: 'Sam', lastName: 'Okafor', name: 'Sam Okafor', headline: 'CS student at Example University',
      industry: 'Computer Software', location: 'Palo Alto, California, United States',
    });
    expect(JSON.stringify(p)).not.toMatch(/Fake St|94301|samok|Builder/);
    expect(parseLinkedInProfileCsv('')).toBeNull();
  });
  it('Positions.csv', () => {
    expect(parseLinkedInPositionsCsv(POSITIONS)).toEqual([
      { company: 'Northwind Labs', title: 'Software Engineering Intern', start: '2025-06', end: '2025-09' },
      { company: 'Example University', title: 'Teaching Assistant', start: '2026-01' },
    ]);
  });
  it('Education.csv', () => {
    expect(parseLinkedInEducationCsv(EDUCATION)).toEqual([
      { school: 'Example University', degree: 'BS Computer Science', fieldOfStudy: 'Computer Science', start: '2023', end: '2027' },
    ]);
  });
  it('Skills.csv de-dupes', () => {
    expect(parseLinkedInSkillsCsv(SKILLS)).toEqual(['TypeScript', 'Graph Theory']);
  });
  it('Invitations.csv yields only the own slug and name, never the message', () => {
    const r = parseLinkedInInvitationsCsv(INVITATIONS);
    expect(r).toEqual({ ownSlug: 'sam-okafor', ownName: 'Sam Okafor', rows: 2 });
  });
});

describe('Instagram', () => {
  it('followers: bare array, classic shape, skips empty entries', () => {
    const r = parseInstagramFollowersJson(FOLLOWERS);
    expect(r.refs).toEqual([{ username: 'lena.park', at: '2023-11-13' }, { username: 'dev_shah99', at: '2024-04-05' }]);
    expect(r.rowsSeen).toBe(3);
    expect(r.rowsDropped).toBe(1);
  });
  it('followers: old wrapped shape and shard de-dupe', () => {
    const wrapped = JSON.stringify({ relationships_followers: JSON.parse(FOLLOWERS).concat(JSON.parse(FOLLOWERS)) });
    expect(parseInstagramFollowersJson('﻿' + wrapped).refs).toHaveLength(2);
  });
  it('following: title + /_u/ shape, classic shape, href-only, ms timestamps', () => {
    const r = parseInstagramFollowingJson(FOLLOWING);
    expect(r.refs).toEqual([
      { username: 'lena.park', at: '2023-11-12' },
      { username: 'natgeo', at: '2022-04-15' },
      { username: 'mixed.case_user' },
      { username: 'href.only', at: '2024-11-07' },
    ]);
  });
  it('does not throw on junk', () => {
    expect(parseInstagramFollowersJson('not json').refs).toEqual([]);
    expect(parseInstagramFollowingJson('{"a":1}').refs).toEqual([]);
    expect(parseInstagramFollowersJson('[1,null,"x",{"string_list_data":[{"value":"bad name!"}]}]').refs).toEqual([]);
  });
  it('timestamps', () => {
    expect(igTimestampToIso(1678886400)).toBe('2023-03-15');
    expect(igTimestampToIso(1678886400000)).toBe('2023-03-15');
    expect(igTimestampToIso(0)).toBeUndefined();
    expect(igTimestampToIso(undefined)).toBeUndefined();
  });
  it('repairs mojibake without double-decoding', () => {
    expect(fixMojibake('JosÃ©')).toBe('José');
    expect(fixMojibake('José')).toBe('José');
    expect(fixMojibake('Zoë 🚀')).toBe('Zoë 🚀');
    expect(fixMojibake('plain')).toBe('plain');
  });
  it('personal_information.json: username + repaired name, no email or phone', () => {
    const p = parseInstagramProfileJson(IG_PROFILE);
    expect(p).toEqual({ username: 'sam.okafor', name: 'Sam 🚀 José', isPrivate: false });
    noEmail(p);
  });
  it('HTML fallback and zip-name username', () => {
    const html = '<html><a target="_blank" href="https://www.instagram.com/lena.park">lena.park</a><a href="https://www.instagram.com/_u/Dev_Shah99/">x</a></html>';
    expect(parseInstagramHtml(html).refs).toEqual([{ username: 'lena.park' }, { username: 'dev_shah99' }]);
    expect(igUsernameFromZipName('instagram-Jordan.Avery-2026-12-05-aB3xK9Qz.zip')).toBe('jordan.avery');
    expect(igUsernameFromZipName('photos.zip')).toBeNull();
  });
});

describe('detection', () => {
  it('by name', () => {
    expect(classifyByName('Connections (1).csv')).toBe('li.connections');
    expect(classifyByName('some/dir/Connections-2.csv')).toBe('li.connections');
    expect(classifyByName('profile.CSV')).toBe('li.profile');
    expect(classifyByName('followers_12.json')).toBe('ig.followers');
    expect(classifyByName('following.json')).toBe('ig.following');
    expect(classifyByName('followers_and_more.json')).toBe('unknown');
    expect(classifyByName('messages.csv')).toBe('li.messages');
    expect(classifyByName('Contacts.csv')).toBe('li.ignored');
    expect(classifyByName('blocked_profiles.json')).toBe('ig.ignored');
    expect(classifyByName('cat.png')).toBe('unknown');
  });
  it('by content', () => {
    expect(sniffContent(CONNECTIONS)).toBe('li.connections');
    expect(sniffContent(PROFILE)).toBe('li.profile');
    expect(sniffContent(POSITIONS)).toBe('li.positions');
    expect(sniffContent(EDUCATION)).toBe('li.education');
    expect(sniffContent(SKILLS)).toBe('li.skills');
    expect(sniffContent(INVITATIONS)).toBe('li.invitations');
    expect(sniffContent('CONVERSATION ID,CONVERSATION TITLE,FROM,CONTENT\n1,x,y,secret\n')).toBe('li.messages');
    expect(sniffContent(FOLLOWERS)).toBe('ig.followers');
    expect(sniffContent(FOLLOWING)).toBe('ig.following');
    expect(sniffContent(IG_PROFILE)).toBe('ig.profile');
    expect(sniffContent('{"relationships_blocked_users":[]}')).toBe('ig.ignored');
    expect(sniffContent('<html><a href="https://www.instagram.com/x">x</a>')).toBe('ig.html');
    expect(sniffContent('a,b\n1,2\n')).toBe('unknown');
    expect(sniffContent('[1,2,3]')).toBe('unknown');
  });
});

describe('parseFiles', () => {
  const f = (name: string, text: string) => new File([text], name);

  it('loose files in any mix, with renamed files detected by content', async () => {
    const calls: [number, string][] = [];
    const { partial, summary } = await parseFiles(
      [
        f('export.csv', CONNECTIONS), f('Profile.csv', PROFILE), f('Positions.csv', POSITIONS), f('Education.csv', EDUCATION),
        f('Skills.csv', SKILLS), f('Invitations.csv', INVITATIONS), f('followers_1.json', FOLLOWERS),
        f('followers_2.json', JSON.stringify([{ string_list_data: [{ value: 'shard.two', timestamp: 1700000000 }] }])),
        f('data.json', FOLLOWING), f('personal_information.json', IG_PROFILE), f('notes.txt', 'hello'), f('cat.png', 'x'),
        f('messages.csv', 'CONVERSATION ID,CONTENT\n1,secret\n'),
      ],
      (pct, label) => calls.push([pct, label]),
    );
    expect(summary.linkedin).toEqual({ connections: 3, positions: 2, education: 1, skills: 2 });
    expect(summary.instagram).toEqual({ followers: 3, following: 4, mutual: 1 });
    expect(summary.guess).toEqual({
      name: 'Sam Okafor', linkedin: 'sam-okafor', instagram: 'sam.okafor',
      headline: 'CS student at Example University', location: 'Palo Alto, California, United States',
    });
    const kinds = Object.fromEntries(summary.files.map((d) => [d.name, `${d.source}/${d.kind}/${d.rows}`]));
    expect(kinds['export.csv']).toBe('linkedin/connections/3');
    expect(kinds['data.json']).toBe('instagram/following/4');
    expect(kinds['notes.txt']).toBe('unknown/unknown/0');
    expect(kinds['cat.png']).toBe('unknown/unknown/0');
    expect(kinds['messages.csv']).toBe('linkedin/messages/0'); // read only to count; nothing countable here
    expect(partial.stats.rowsSeen).toBe(6 + 3 + 1 + 4);
    expect(partial.stats.rowsDropped).toBe(3 + 1);
    expect(calls.length).toBeGreaterThan(5);
    expect(calls[calls.length - 1][0]).toBe(100);
    noEmail(partial);
    noEmail(summary.guess);
    expect(JSON.stringify(partial)).not.toMatch(/555|secret|Great meeting/);
  });

  it('zips: LinkedIn + Instagram, wrapper folder, __MACOSX, zip detected by magic bytes', async () => {
    const li = new JSZip();
    li.file('export/Connections.csv', CONNECTIONS);
    li.file('export/Profile.csv', PROFILE);
    li.file('export/messages.csv', 'CONVERSATION ID,CONTENT\n1,secret@example.com\n');
    li.file('__MACOSX/export/Connections.csv', 'garbage');
    li.file('export/.DS_Store', 'x');
    const ig = new JSZip();
    ig.file('connections/followers_and_following/followers_1.json', FOLLOWERS);
    ig.file('connections/followers_and_following/following.json', FOLLOWING);
    ig.file('connections/followers_and_following/blocked_profiles.json', '{"relationships_blocked_users":[]}');
    ig.file('media/posts/1.jpg', 'x');
    const files = [
      new File([await li.generateAsync({ type: 'arraybuffer' })], 'download'), // no extension
      new File([await ig.generateAsync({ type: 'arraybuffer' })], 'instagram-sam.okafor-2026-12-05-abc123.zip'),
    ];
    const { partial, summary } = await parseFiles(files);
    expect(summary.linkedin?.connections).toBe(3);
    expect(summary.instagram).toEqual({ followers: 2, following: 4, mutual: 1 });
    expect(summary.guess.instagram).toBe('sam.okafor');
    expect(summary.guess.name).toBe('Sam Okafor');
    expect(summary.files.map((d) => d.name).sort()).toEqual(['Connections.csv', 'Profile.csv', 'followers_1.json', 'following.json', 'messages.csv']);
    expect(JSON.stringify({ partial, summary })).not.toMatch(/secret/);
    noEmail(partial);
  });

  it('unknown or broken input is never an error', async () => {
    const r = await parseFiles([f('random.csv', 'a,b\n1,2\n'), f('broken.zip', 'PK not really'), f('followers_1.json', '{oops')]);
    expect(hasUsableData(r.partial)).toBe(false);
    expect(r.summary.files.filter((d) => d.kind === 'unknown').length).toBeGreaterThanOrEqual(2);
    expect(r.summary.warnings.length).toBeGreaterThan(0);
    const empty = await parseFiles([]);
    expect(empty.partial).toEqual({ stats: { rowsSeen: 0, rowsDropped: 0 } });
    expect(empty.summary.warnings).toEqual(['No files selected.']);
  });
});

describe('finalizeUpload', () => {
  it('normalizes identity and builds the payload', async () => {
    const { partial } = await parseFiles([new File([CONNECTIONS], 'Connections.csv'), new File([FOLLOWERS], 'followers_1.json')]);
    const up = finalizeUpload(partial, {
      name: '  Sam   Okafor ', linkedin: 'https://www.linkedin.com/in/MarcusONeil/', instagram: '@Lena.Park',
      headline: 'Hi', location: '', niches: ['Climate', 'climate', ' '],
    });
    expect(up.version).toBe(1);
    expect(up.uploader).toEqual({ name: 'Sam Okafor', linkedin: 'marcusoneil', instagram: 'lena.park', headline: 'Hi' });
    expect(up.consent.shareContactsInWeb).toBe(true);
    expect(new Date(up.consent.acceptedAt).getTime()).not.toBeNaN();
    expect(up.niches).toEqual(['Climate']);
    // the uploader never lists themself
    expect(up.linkedin?.connections.map((c) => c.slug)).toEqual(['priya-raman-4b12a9', 'zoë-müller-77']);
    expect(up.instagram).toEqual({ followers: [{ username: 'dev_shah99', at: '2024-04-05' }], following: [] });
    expect(up.linkedin?.positions).toEqual([]);
  });
  it('throws a readable error without any identity', () => {
    expect(() => finalizeUpload({ stats: { rowsSeen: 0, rowsDropped: 0 } }, { name: 'X', linkedin: 'https://example.com' })).toThrow(/LinkedIn/);
  });
});

describe('sample-data on disk', () => {
  const dir = join(process.cwd(), 'sample-data');
  const read = (p: string) => readFileSync(join(dir, p), 'utf8');
  const igDir = 'instagram/connections/followers_and_following/';

  it('LinkedIn sample files', () => {
    const c = parseLinkedInConnectionsCsv(read('linkedin/Connections.csv'));
    expect(c.connections).toHaveLength(120);
    expect(c.droppedNoUrl).toBe(1);
    expect(c.duplicates).toBe(1);
    const slugs = new Set(c.connections.map((r) => r.slug));
    for (const s of ['maya-chen-to', 'omar-haddad', 'priya-nair-design', 'daniel-okafor', 'sofia-rossi-mktg']) expect(slugs.has(s)).toBe(true);
    expect(c.connections.every((r) => !r.connectedOn || /^\d{4}-\d{2}-\d{2}$/.test(r.connectedOn))).toBe(true);
    expect(read('linkedin/Connections.csv')).toMatch(/@example\.com/); // the raw file has emails...
    noEmail(c); // ...the output does not
    expect(parseLinkedInProfileCsv(read('linkedin/Profile.csv'))).toMatchObject({ name: 'Jordan Avery', location: 'Toronto, Ontario, Canada' });
    expect(parseLinkedInPositionsCsv(read('linkedin/Positions.csv'))).toHaveLength(3);
    expect(parseLinkedInEducationCsv(read('linkedin/Education.csv'))[0]).toMatchObject({ school: 'Toronto Metropolitan University', fieldOfStudy: 'Marketing Management' });
    expect(parseLinkedInSkillsCsv(read('linkedin/Skills.csv'))).toHaveLength(10);
    expect(parseLinkedInInvitationsCsv(read('linkedin/Invitations.csv')).ownSlug).toBe('jordan-avery');
  });

  it('Instagram sample files', () => {
    const followers = parseInstagramFollowersJson(read(igDir + 'followers_1.json')).refs;
    const following = parseInstagramFollowingJson(read(igDir + 'following.json')).refs;
    expect(followers).toHaveLength(150);
    expect(following).toHaveLength(100);
    const fset = new Set(followers.map((r) => r.username));
    expect(following.filter((r) => fset.has(r.username))).toHaveLength(35);
    const all = new Set([...fset, ...following.map((r) => r.username)]);
    for (const u of ['maya.builds', 'omarhaddad', 'priya.draws', 'sofiarossi.co', 'lena.films']) expect(all.has(u)).toBe(true);
    expect(followers.every((r) => r.at && /^\d{4}-\d{2}-\d{2}$/.test(r.at))).toBe(true);
  });

  it('sample zips through parseFiles', async () => {
    const zip = (n: string) => new File([new Uint8Array(readFileSync(join(dir, n)))], n);
    const { partial, summary } = await parseFiles([
      zip('Basic_LinkedInDataExport_12-05-2026.zip'), zip('instagram-jordan.avery-2026-12-05-aB3xK9Qz.zip'),
    ]);
    expect(summary.linkedin).toEqual({ connections: 120, positions: 3, education: 2, skills: 10 });
    expect(summary.instagram).toEqual({ followers: 150, following: 100, mutual: 35 });
    expect(summary.guess).toMatchObject({ name: 'Jordan Avery', linkedin: 'jordan-avery', instagram: 'jordan.avery', location: 'Toronto, Ontario, Canada' });
    expect(summary.guess.headline).toMatch(/Stan/);
    const up = finalizeUpload(partial, { name: summary.guess.name!, linkedin: summary.guess.linkedin, instagram: summary.guess.instagram });
    expect(up.uploader).toMatchObject({ linkedin: 'jordan-avery', instagram: 'jordan.avery' });
    noEmail(up);
  });
});

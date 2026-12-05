import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { LiSignals } from '../../types';
import {
  attachLiSignals, buildLiSignals, classifyByName, finalizeUpload, liNameKey, parseFiles, parseLinkedInConnectionsCsv,
  parseLinkedInEndorsementsCsv, parseLinkedInInvitationSignals, parseLinkedInMessagesCsv, parseLinkedInRecommendationsCsv,
  sniffContent, tallyLinkedInMessages,
} from '../index';

const li = (slug: string) => `https://www.linkedin.com/in/${slug}`;
const CONNECTIONS = `First Name,Last Name,URL,Email Address,Company,Position,Connected On
Priya,Raman,${li('priya-raman')},priya@example.com,Northwind Labs,Data Scientist,05 Dec 2024
Marcus,"O'Neil, PhD",${li('marcusoneil')},,Acme,VP of Engineering,17 Nov 2023
Zoë 🚀,Müller,${li('zoe-m')},,,Founder,01 Jan 2020
Alex,Kim,${li('alex-kim-1')},,Shopify,Designer,02 Feb 2022
Alex,Kim,${li('alex-kim-2')},,Stripe,Engineer,03 Mar 2021
Lena,Park,${li('lenapark')},,Figma,PM,04 Apr 2022
Dev,Shah,${li('devshah')},,Stan,Creator Lead,05 May 2023
`;
const MSG_HEAD = 'CONVERSATION ID,CONVERSATION TITLE,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,SUBJECT,CONTENT,FOLDER';
const ME = ['Sam Okafor', li('sam-okafor')];
const msg = (from: string[], to: string[], date: string, content: string, extra: Partial<{ subject: string; folder: string; id: string; title: string }> = {}) =>
  [extra.id ?? 'CONVID-abc123==', extra.title ?? '', from[0], from[1], to[0], to[1], date, extra.subject ?? '', content, extra.folder ?? 'INBOX']
    .map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',');
const MESSAGES = [
  MSG_HEAD,
  msg(ME, ['Priya Raman', li('priya-raman')], '2024-03-01 14:22:10 UTC', 'TOPSECRET-BODY-1 lunch?', { subject: 'SUBJECT-LEAK-1' }),
  msg(['Priya Raman', li('Priya-Raman/')], ME, '2024-03-02 09:00:00 UTC', 'Sure, "TOPSECRET-BODY-2",\nmail me at priya.private@example.com'),
  msg(['Priya Raman', li('priya-raman')], ME, '2025-01-09 08:30:00 UTC', 'TOPSECRET-BODY-3'),
  msg(ME, ['Lena Park', li('lenapark')], '2023-06-01 10:00:00 UTC', 'TOPSECRET-BODY-4, with a comma'),
  // no profile URLs at all: matched by exact name
  msg(["Marcus O'Neil, PhD", ''], ['Sam Okafor', ''], '2022-02-02 02:02:02 UTC', 'TOPSECRET-BODY-5'),
  msg(['ZOE  Muller', ''], ['Sam Okafor', ''], '2022-05-05 05:05:05 UTC', 'TOPSECRET-BODY-6'),
  // a name two connections share: skipped
  msg(['Alex Kim', ''], ['Sam Okafor', ''], '2022-06-06 06:06:06 UTC', 'TOPSECRET-BODY-7'),
  // the same shared name, but with a URL: counted
  msg(ME, ['Alex Kim', li('alex-kim-2')], '2022-07-07 07:07:07 UTC', 'TOPSECRET-BODY-8'),
  // not a connection, a group thread, spam and a draft
  msg(['Rando Person', li('rando')], ME, '2026-01-01 00:00:00 UTC', 'TOPSECRET-BODY-9'),
  msg(ME, ['Priya Raman,Lena Park', `${li('priya-raman')},${li('lenapark')}`], '2026-02-01 00:00:00 UTC', 'TOPSECRET-BODY-10', { title: 'TITLE-LEAK' }),
  msg(['Dev Shah', li('devshah')], ME, '2026-03-01 00:00:00 UTC', 'TOPSECRET-BODY-11', { folder: 'SPAM' }),
  msg(ME, ['Dev Shah', li('devshah')], '2026-03-02 00:00:00 UTC', 'TOPSECRET-BODY-12', { folder: 'DRAFTS' }),
  '',
].join('\r\n');
const END_RECEIVED = `Endorsement Date,Skill Name,Endorser First Name,Endorser Last Name,Endorser Public Url,Endorsement Status
2024/03/01 12:00:00 UTC,TypeScript,Priya,Raman,www.linkedin.com/in/priya-raman,ACCEPTED
2024/03/02 12:00:00 UTC,Graphs,Priya,Raman,www.linkedin.com/in/priya-raman,ACCEPTED
2024/03/03 12:00:00 UTC,React,Lena,Park,,ACCEPTED
2024/03/04 12:00:00 UTC,React,Alex,Kim,,ACCEPTED
2024/03/05 12:00:00 UTC,React,Dev,Shah,www.linkedin.com/in/devshah,REJECTED
2024/03/06 12:00:00 UTC,React,No,Body,www.linkedin.com/in/nobody,ACCEPTED
`;
const END_GIVEN = `Endorsement Date,Skill Name,Endorsee First Name,Endorsee Last Name,Endorsee Public Url,Endorsement Status
2024/04/01 12:00:00 UTC,Leadership,Dev,Shah,www.linkedin.com/in/devshah,ACCEPTED
`;
const REC_RECEIVED = `First Name,Last Name,Company,Job Title,Text,Creation Date,Status
Marcus,"O'Neil, PhD",Acme,VP of Engineering,"REC-TEXT-LEAK Sam is great,
truly.","03/01/24, 10:22 AM",VISIBLE
Alex,Kim,Shopify,Designer,REC-TEXT-LEAK ambiguous,"03/02/24, 10:22 AM",VISIBLE
Lena,Park,Figma,PM,REC-TEXT-LEAK pending,"03/03/24, 10:22 AM",PENDING
`;
const REC_GIVEN = `First Name,Last Name,Company,Job Title,Text,Creation Date,Status
Zoë,Müller,,Founder,REC-TEXT-LEAK given,"03/04/24, 10:22 AM",VISIBLE
`;
const INVITATIONS = `From,To,Sent At,Message,Direction,inviterProfileUrl,inviteeProfileUrl
Sam Okafor,Lena Park,"11/20/26, 4:15 PM",,OUTGOING,${li('Sam-Okafor')},${li('lenapark')}
Dev Shah,Sam Okafor,"11/02/26, 9:01 AM","INVITE-NOTE-LEAK call me at +1 415 555 0100",INCOMING,${li('devshah')},${li('sam-okafor')}
Sam Okafor,Stranger Danger,"10/02/26, 9:01 AM",,OUTGOING,${li('sam-okafor')},${li('stranger')}
`;
const PROFILE = `First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers
Sam,Okafor,,,,Student,,Software,,"Palo Alto, California",,,
`;

const LEAK = /TOPSECRET|SUBJECT-LEAK|TITLE-LEAK|REC-TEXT-LEAK|INVITE-NOTE-LEAK|CONVID|lunch|555|@[a-z0-9-]+\.[a-z]/i;
/** Serializes Maps too, so the intermediate tallies can be checked as well. */
const dump = (v: unknown) => JSON.stringify(v, (_k, x) => (x instanceof Map ? [...x] : x instanceof Set ? [...x] : x));
const SIGNAL_KEYS = new Set([
  'messagesSent', 'messagesReceived', 'lastMessageAt', 'endorsementsReceived', 'endorsementsGiven',
  'recommendationReceived', 'recommendationGiven', 'invitedBy',
]);
function assertOnlyNumbers(s: LiSignals) {
  for (const [k, v] of Object.entries(s)) {
    expect(SIGNAL_KEYS.has(k)).toBe(true);
    if (k === 'lastMessageAt') expect(v).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    else if (k === 'invitedBy') expect(['me', 'them']).toContain(v);
    else if (k.startsWith('recommendation')) expect(v).toBe(true);
    else expect(Number.isInteger(v) && (v as number) > 0).toBe(true);
  }
}
const conns = () => parseLinkedInConnectionsCsv(CONNECTIONS).connections;
const f = (name: string, text: string) => new File([text], name);

describe('signal file detection', () => {
  it('by name', () => {
    expect(classifyByName('messages.csv')).toBe('li.messages');
    expect(classifyByName('x/Messages (2).csv')).toBe('li.messages');
    expect(classifyByName('Endorsement_Received_Info.csv')).toBe('li.endorsements_received');
    expect(classifyByName('Endorsement_Given_Info.csv')).toBe('li.endorsements_given');
    expect(classifyByName('Recommendations_Received.csv')).toBe('li.recommendations_received');
    expect(classifyByName('recommendations_given (1).csv')).toBe('li.recommendations_given');
    expect(classifyByName('Contacts.csv')).toBe('li.ignored');
  });
  it('by content', () => {
    expect(sniffContent(MESSAGES)).toBe('li.messages');
    expect(sniffContent(END_RECEIVED)).toBe('li.endorsements_received');
    expect(sniffContent(END_GIVEN)).toBe('li.endorsements_given');
    // both recommendation files have the same columns: only the file name gives the direction
    expect(sniffContent(REC_RECEIVED, 'li.recommendations_received')).toBe('li.recommendations_received');
    expect(sniffContent(REC_GIVEN, 'li.recommendations_given')).toBe('li.recommendations_given');
    expect(sniffContent(REC_GIVEN)).toBe('li.ignored');
    expect(sniffContent(INVITATIONS)).toBe('li.invitations');
    expect(sniffContent(CONNECTIONS)).toBe('li.connections');
  });
});

describe('name keys', () => {
  it('ignore case, accents, emoji and punctuation', () => {
    expect(liNameKey('Zoë 🚀', 'Müller')).toBe('zoe muller');
    expect(liNameKey('ZOE  Muller')).toBe('zoe muller');
    expect(liNameKey('Marcus', "O'Neil, PhD")).toBe(liNameKey("Marcus O'Neil, PhD"));
    expect(liNameKey('', undefined, ' 🚀 ')).toBe('');
  });
});

describe('messages.csv', () => {
  it('counts per pair and keeps no text, subject, title or conversation id', () => {
    const t = parseLinkedInMessagesCsv(MESSAGES);
    expect(t.rows).toBe(10); // 12 rows minus spam and draft
    expect(t.counted).toBe(9); // the group thread is not counted
    expect(dump(t)).not.toMatch(LEAK);
    const pair = t.pairs.get('u:priya-raman\nu:sam-okafor');
    expect(pair).toEqual({ from: 'u:priya-raman', to: 'u:sam-okafor', n: 2, last: '2025-01-09' });
  });

  it('sent vs received, latest date, URL match first then exact name, ambiguous names skipped', () => {
    const { signals, summary, warnings } = buildLiSignals(conns(), { messages: parseLinkedInMessagesCsv(MESSAGES) }, { slug: 'sam-okafor' });
    expect(Object.fromEntries(signals)).toEqual({
      'priya-raman': { messagesSent: 1, messagesReceived: 2, lastMessageAt: '2025-01-09' },
      lenapark: { messagesSent: 1, lastMessageAt: '2023-06-01' },
      marcusoneil: { messagesReceived: 1, lastMessageAt: '2022-02-02' },
      'zoe-m': { messagesReceived: 1, lastMessageAt: '2022-05-05' },
      'alex-kim-2': { messagesSent: 1, lastMessageAt: '2022-07-07' },
    });
    expect(summary).toMatchObject({ connectionsWithSignals: 5, messaged: 5, twoWayMessages: 1, messages: 7, ambiguousNames: 1 });
    expect(warnings.join(' ')).toMatch(/1 name is shared/);
    expect(warnings.join(' ')).not.toMatch(/alex|kim/i);
  });

  it('finds the uploader side from the slug, from the name, or with no hint at all', () => {
    const t = parseLinkedInMessagesCsv(MESSAGES);
    const expected = dump(buildLiSignals(conns(), { messages: t }, { slug: 'sam-okafor' }).signals);
    expect(dump(buildLiSignals(conns(), { messages: t }, { slug: li('Sam-Okafor') + '/' }).signals)).toBe(expected);
    expect(dump(buildLiSignals(conns(), { messages: t }, { name: 'sam OKAFOR' }).signals)).toBe(expected);
    expect(dump(buildLiSignals(conns(), { messages: t }).signals)).toBe(expected);
    // a wrong hint falls back to the participant who is in every message
    expect(dump(buildLiSignals(conns(), { messages: t }, { slug: 'someone-else', name: 'Nobody Here' }).signals)).toBe(expected);
  });

  it('a single conversation: the uploader is the side that is not a connection', () => {
    const text = [MSG_HEAD,
      msg(ME, ['Priya Raman', li('priya-raman')], '2024-03-01 14:22:10 UTC', 'a'),
      msg(['Priya Raman', li('priya-raman')], ME, '2024-03-02 14:22:10 UTC', 'b'),
      msg(['Priya Raman', li('priya-raman')], ME, '2024-03-03 14:22:10 UTC', 'c'),
    ].join('\n');
    const { signals } = buildLiSignals(conns(), { messages: parseLinkedInMessagesCsv(text) });
    expect(Object.fromEntries(signals)).toEqual({ 'priya-raman': { messagesSent: 1, messagesReceived: 2, lastMessageAt: '2024-03-03' } });
  });

  it('refuses to guess when the uploader side is unclear', () => {
    const text = [MSG_HEAD,
      msg(['Priya Raman', li('priya-raman')], ['Lena Park', li('lenapark')], '2024-03-01 14:22:10 UTC', 'a'),
      msg(['Lena Park', li('lenapark')], ['Priya Raman', li('priya-raman')], '2024-03-02 14:22:10 UTC', 'b'),
    ].join('\n');
    const r = buildLiSignals(conns(), { messages: parseLinkedInMessagesCsv(text) });
    expect(r.signals.size).toBe(0);
    expect(r.warnings.join(' ')).toMatch(/which side/);
  });

  it('handles odd input', () => {
    expect(parseLinkedInMessagesCsv('').rows).toBe(0);
    expect(parseLinkedInMessagesCsv('a,b\n1,2\n').rows).toBe(0);
    expect(parseLinkedInMessagesCsv('﻿' + MESSAGES).counted).toBe(9);
    expect(parseLinkedInMessagesCsv(`${MSG_HEAD}\nid,,Sam,,Priya,,2024-01-01,,"unterminated quote`).counted).toBe(1);
  });

  it('50,000 messages: stays responsive, reports progress, keeps nothing but counts', async () => {
    const lines = [MSG_HEAD];
    for (let i = 0; i < 50_000; i++) {
      const who = [`Person ${i % 400}`, li(`person-${i % 400}`)];
      const day = `20${20 + (i % 6)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')} 10:00:00 UTC`;
      lines.push(i % 3 ? msg(ME, who, day, `BULKSECRET ${i}, "quoted"\nsecond line`) : msg(who, ME, day, `BULKSECRET ${i}`));
    }
    const text = lines.join('\n');
    const fractions: number[] = [];
    let yields = 0;
    const timer = setInterval(() => yields++, 0);
    const started = Date.now();
    const t = await tallyLinkedInMessages(text, undefined, (fr) => fractions.push(fr));
    clearInterval(timer);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(t.counted).toBe(50_000);
    expect(fractions.length).toBeGreaterThanOrEqual(12);
    expect(fractions[fractions.length - 1]).toBe(1);
    expect([...fractions].sort((a, b) => a - b)).toEqual(fractions);
    expect(yields).toBeGreaterThan(5); // other tasks got to run in between
    expect(t.pairs.size).toBe(800);
    expect(dump(t)).not.toMatch(/BULKSECRET|quoted|second line/);
    const people = Array.from({ length: 400 }, (_, i) => ({ slug: `person-${i}`, firstName: 'Person', lastName: String(i) }));
    const { summary } = buildLiSignals(people, { messages: t });
    expect(summary).toMatchObject({ messaged: 400, twoWayMessages: 400, messages: 50_000 });
  });
});

describe('endorsements, recommendations, invitations', () => {
  it('Endorsement_Received_Info.csv: counts per endorser, skips rejected', () => {
    const r = parseLinkedInEndorsementsCsv(END_RECEIVED, 'received');
    expect(r.rows).toBe(6);
    expect(r.people).toContainEqual({ slug: 'priya-raman', nameKey: 'priya raman', n: 2 });
    expect(r.people).toContainEqual({ nameKey: 'lena park', n: 1 });
    expect(r.people.some((p) => p.slug === 'devshah')).toBe(false);
    expect(dump(r)).not.toMatch(/TypeScript|React|Graphs/);
    expect(parseLinkedInEndorsementsCsv(END_RECEIVED, 'given').rows).toBe(0); // wrong side: no header match
  });
  it('Endorsement_Given_Info.csv', () => {
    expect(parseLinkedInEndorsementsCsv(END_GIVEN, 'given')).toEqual({ people: [{ slug: 'devshah', nameKey: 'dev shah', n: 1 }], rows: 1 });
  });
  it('Recommendations: names only, pending skipped, text never kept', () => {
    const r = parseLinkedInRecommendationsCsv(REC_RECEIVED);
    expect(r).toEqual({ people: [{ nameKey: 'marcus o neil phd', n: 1 }, { nameKey: 'alex kim', n: 1 }], rows: 3 });
    expect(parseLinkedInRecommendationsCsv(REC_GIVEN).people).toEqual([{ nameKey: 'zoe muller', n: 1 }]);
    expect(dump(r)).not.toMatch(LEAK);
  });
  it('Invitations.csv: who invited whom', () => {
    const r = parseLinkedInInvitationSignals(INVITATIONS);
    expect(r.rows).toBe(3);
    expect(r.invites).toEqual([
      { slug: 'lenapark', nameKey: 'lena park', n: 1, by: 'me' },
      { slug: 'devshah', nameKey: 'dev shah', n: 1, by: 'them' },
      { slug: 'stranger', nameKey: 'stranger danger', n: 1, by: 'me' },
    ]);
    expect(dump(r)).not.toMatch(LEAK);
  });
  it('matched onto connections; a name shared by two connections is skipped', () => {
    const rows = conns();
    const { summary } = attachLiSignals(rows, {
      endorsementsReceived: parseLinkedInEndorsementsCsv(END_RECEIVED, 'received').people,
      endorsementsGiven: parseLinkedInEndorsementsCsv(END_GIVEN, 'given').people,
      recommendationsReceived: parseLinkedInRecommendationsCsv(REC_RECEIVED).people,
      recommendationsGiven: parseLinkedInRecommendationsCsv(REC_GIVEN).people,
      invitations: parseLinkedInInvitationSignals(INVITATIONS).invites,
    });
    const by = Object.fromEntries(rows.map((r) => [r.slug, r.signals]));
    expect(by).toEqual({
      'priya-raman': { endorsementsReceived: 2 },
      marcusoneil: { recommendationReceived: true },
      'zoe-m': { recommendationGiven: true },
      'alex-kim-1': undefined,
      'alex-kim-2': undefined,
      lenapark: { endorsementsReceived: 1, invitedBy: 'me' },
      devshah: { endorsementsGiven: 1, invitedBy: 'them' },
    });
    expect(summary).toEqual({
      connectionsWithSignals: 5, messaged: 0, twoWayMessages: 0, messages: 0,
      endorsements: 4, endorsed: 3, recommendations: 2, invitations: 2, ambiguousNames: 1,
    });
  });
});

describe('parseFiles with signal files', () => {
  const all = () => [
    f('Connections.csv', CONNECTIONS), f('messages.csv', MESSAGES), f('Endorsement_Received_Info.csv', END_RECEIVED),
    f('Endorsement_Given_Info.csv', END_GIVEN), f('Recommendations_Received.csv', REC_RECEIVED),
    f('Recommendations_Given.csv', REC_GIVEN), f('Invitations.csv', INVITATIONS), f('Profile.csv', PROFILE),
  ];
  const expected = {
    'priya-raman': { messagesSent: 1, messagesReceived: 2, lastMessageAt: '2025-01-09', endorsementsReceived: 2 },
    marcusoneil: { messagesReceived: 1, lastMessageAt: '2022-02-02', recommendationReceived: true },
    'zoe-m': { messagesReceived: 1, lastMessageAt: '2022-05-05', recommendationGiven: true },
    'alex-kim-1': undefined,
    'alex-kim-2': { messagesSent: 1, lastMessageAt: '2022-07-07' },
    lenapark: { messagesSent: 1, lastMessageAt: '2023-06-01', endorsementsReceived: 1, invitedBy: 'me' },
    devshah: { endorsementsGiven: 1, invitedBy: 'them' },
  };

  it('loose files: signals attached, summary counts, progress, and nothing private in the output', async () => {
    const labels: string[] = [];
    const { partial, summary } = await parseFiles(all(), (_p, label) => labels.push(label));
    expect(Object.fromEntries(partial.linkedin!.connections.map((c) => [c.slug, c.signals]))).toEqual(expected);
    expect(summary.signals).toEqual({
      connectionsWithSignals: 6, messaged: 5, twoWayMessages: 1, messages: 7,
      endorsements: 4, endorsed: 3, recommendations: 2, invitations: 2, ambiguousNames: 1,
    });
    const kinds = Object.fromEntries(summary.files.map((d) => [d.name, `${d.source}/${d.kind}/${d.rows}`]));
    expect(kinds).toMatchObject({
      'messages.csv': 'linkedin/messages/9', 'Endorsement_Received_Info.csv': 'linkedin/endorsements received/6',
      'Endorsement_Given_Info.csv': 'linkedin/endorsements given/1', 'Recommendations_Received.csv': 'linkedin/recommendations received/3',
      'Recommendations_Given.csv': 'linkedin/recommendations given/1', 'Invitations.csv': 'linkedin/invitations/3',
    });
    expect(labels.some((l) => /^Counting messages/.test(l))).toBe(true);

    // The privacy rule: no message text, subject, title, conversation id, recommendation text, note or email anywhere.
    const up = finalizeUpload(partial, { name: 'Sam Okafor', linkedin: 'sam-okafor' });
    for (const out of [partial, summary, up]) expect(dump(out)).not.toMatch(LEAK);
    for (const c of up.linkedin!.connections) {
      expect(Object.keys(c).every((k) => ['slug', 'firstName', 'lastName', 'company', 'position', 'connectedOn', 'signals'].includes(k))).toBe(true);
      if (c.signals) assertOnlyNumbers(c.signals);
    }
  });

  it('renamed files are found by content, in any order', async () => {
    const { partial, summary } = await parseFiles([
      f('a.csv', MESSAGES), f('b.csv', END_RECEIVED), f('c.csv', END_GIVEN), f('d.csv', INVITATIONS), f('e.csv', CONNECTIONS),
      f('Recommendations_Received.csv', REC_RECEIVED), f('Recommendations_Given.csv', REC_GIVEN),
    ]);
    expect(Object.fromEntries(partial.linkedin!.connections.map((c) => [c.slug, c.signals]))).toEqual(expected);
    expect(summary.files.find((d) => d.name === 'a.csv')?.kind).toBe('messages');
    expect(dump({ partial, summary })).not.toMatch(LEAK);
  });

  it('inside a zip', async () => {
    const zip = new JSZip();
    for (const file of all()) zip.file(`Complete_LinkedInDataExport/${file.name}`, await file.text());
    const { partial, summary } = await parseFiles([new File([await zip.generateAsync({ type: 'arraybuffer' })], 'Complete_LinkedInDataExport_12-05-2026.zip')]);
    expect(Object.fromEntries(partial.linkedin!.connections.map((c) => [c.slug, c.signals]))).toEqual(expected);
    expect(summary.signals?.twoWayMessages).toBe(1);
    expect(dump({ partial, summary })).not.toMatch(LEAK);
  });

  it('only Connections.csv: exactly as before, no signals anywhere', async () => {
    const { partial, summary } = await parseFiles([f('Connections.csv', CONNECTIONS)]);
    expect(summary.signals).toBeUndefined();
    expect(partial.linkedin!.connections.every((c) => !('signals' in c))).toBe(true);
    expect(partial.linkedin!.connections).toEqual(parseLinkedInConnectionsCsv(CONNECTIONS).connections);
  });

  it('signal files without Connections.csv: a warning, no data', async () => {
    const { partial, summary } = await parseFiles([f('messages.csv', MESSAGES)]);
    expect(partial.linkedin).toBeUndefined();
    expect(summary.signals).toBeUndefined();
    expect(summary.warnings.join(' ')).toMatch(/Connections\.csv/);
    expect(dump({ partial, summary })).not.toMatch(LEAK);
  });
});

describe('sample-data signals', () => {
  const dir = join(process.cwd(), 'sample-data');
  const names = [
    'Connections.csv', 'Profile.csv', 'Positions.csv', 'Education.csv', 'Skills.csv', 'Invitations.csv', 'messages.csv',
    'Endorsement_Received_Info.csv', 'Endorsement_Given_Info.csv', 'Recommendations_Received.csv', 'Recommendations_Given.csv',
  ];
  const want = {
    connectionsWithSignals: 26, messaged: 13, twoWayMessages: 6, messages: 68,
    endorsements: 19, endorsed: 12, recommendations: 2, invitations: 4, ambiguousNames: 0,
  };

  it('zip and loose files give the same signals, with no sample message text in the payload', async () => {
    const zipName = 'Basic_LinkedInDataExport_12-05-2026.zip';
    const zipped = await parseFiles([new File([new Uint8Array(readFileSync(join(dir, zipName)))], zipName)]);
    const loose = await parseFiles(names.map((n) => f(n, readFileSync(join(dir, 'linkedin', n), 'utf8'))));
    expect(zipped.summary.signals).toEqual(want);
    expect(loose.summary.signals).toEqual(want);
    expect(loose.partial).toEqual(zipped.partial);
    expect(zipped.summary.linkedin?.connections).toBe(120);

    const up = finalizeUpload(zipped.partial, { name: 'Jordan Avery', linkedin: 'jordan-avery' });
    const by = Object.fromEntries(up.linkedin!.connections.map((c) => [c.slug, c.signals]));
    expect(by['maya-chen-to']).toMatchObject({ messagesSent: 9, messagesReceived: 8, endorsementsReceived: 3, endorsementsGiven: 2 });
    expect(by['hugo-clarke']).toMatchObject({ messagesSent: 2, messagesReceived: 2 }); // rows without URLs, matched by name
    expect(by['sofia-rossi-mktg']?.recommendationReceived).toBe(true);
    expect(by['daniel-okafor']).toMatchObject({ messagesSent: 3, recommendationGiven: true });
    expect(by['thandi-abdi']).toEqual({ invitedBy: 'me' });
    expect(by['samir-chaudhry']).toEqual({ invitedBy: 'them' });
    expect(by['ravi-park']).toEqual({ invitedBy: 'me' }); // the draft message is not counted
    expect(by['ravi-novak']).toBeUndefined(); // rejected endorsement
    for (const s of Object.values(by)) if (s) assertOnlyNumbers(s);
    expect(dump(up)).not.toMatch(/coffee|creator brief|Dinner is at|limited time|Unsent draft|Fake sample text|Great meeting|storefront|@example\.com|2-[A-Za-z0-9]{20}/);
  });

  it('public/samples mirrors sample-data', () => {
    const pub = join(process.cwd(), 'public', 'samples');
    for (const n of names) expect(readFileSync(join(pub, 'linkedin', n), 'utf8')).toBe(readFileSync(join(dir, 'linkedin', n), 'utf8'));
    expect(readFileSync(join(pub, 'Basic_LinkedInDataExport_12-05-2026.zip')).equals(readFileSync(join(dir, 'Basic_LinkedInDataExport_12-05-2026.zip')))).toBe(true);
  });
});

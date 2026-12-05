import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creatorDashboard } from '../index';
import { requestIntro } from '../../intros';

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-dash-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('creator dashboard', () => {
  it('shows a seed persona views, demo earnings, credit and personality', async () => {
    const d = await creatorDashboard('li:lena-park-films', null);
    expect(d.person.name).toBe('Lena Park');
    expect(d.stats.viewsTotal).toBeGreaterThan(0);
    expect(d.earnings.final).toBe(false);
    expect(d.earnings.earnedUsd).toBeGreaterThan(0);
    expect(d.campaigns.some((c) => c.demo && c.status === 'completed')).toBe(true);
    expect(d.credit.score).toBeGreaterThanOrEqual(300);
    expect(d.personality?.archetype).toBeTruthy();
  });
  it('lists an intro waiting on the introducer as an actionable notification', async () => {
    const r = await requestIntro({ viewer: 'li:maya-chen-to', target: 'li:omar-haddad' });
    const intro = r.introducer!.id;
    const d = await creatorDashboard(intro, null);
    expect(d.intros.waitingOnYou).toBeGreaterThan(0);
    expect(d.notifications.some((n) => n.kind === 'intro_to_approve' && n.actionable)).toBe(true);
    expect(d.unread).toBeGreaterThan(0);
  });
  it('needs a member', async () => {
    await expect(creatorDashboard('li:nobody-zz', null)).rejects.toThrow(/Upload your data/);
  });
});

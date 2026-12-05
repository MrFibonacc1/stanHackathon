// Shared hand-built web for the lens and roadmap tests.
import { buildIndex } from '../index';
import type { GraphIndex } from '../types';
import { NOW, upload } from './fixtures';

/**
 * Vera (viewer, LinkedIn + Instagram) knows Ann (messaged both ways), Bob (old, quiet) and Cal (Shopify colleague).
 * Ann knows Tara (Acme, where Vera used to work) and Dan. Bob is the only way to four finance people.
 * Gina (Instagram only) follows Vera back and has three more followers; both follow "star".
 * Zed uploaded but is linked to nobody.
 */
export function lensFixture(): GraphIndex {
  return buildIndex([
    upload({
      name: 'Vera Viewer', li: 'v', ig: 'vig',
      positions: [{ company: 'Shopify', title: 'Software Engineer', start: '2021-01-01' }, { company: 'Acme', title: 'Engineer', start: '2017-01-01', end: '2020-12-01' }],
      education: [{ school: 'Waterloo' }],
      conns: [
        { slug: 'a', name: 'Ann Able', company: 'Acme', position: 'Product Designer', on: '2020-01-01', signals: { messagesSent: 5, messagesReceived: 4, lastMessageAt: '2026-11-01' } },
        { slug: 'b', name: 'Bob Bridge', company: 'Bank Co', position: 'Investment Banker', on: '2012-01-01' },
        { slug: 'c', name: 'Cal Coder', company: 'Shopify', position: 'Software Engineer', on: '2022-01-01' },
      ],
      following: ['star', 'gina'], followers: ['gina'],
    }),
    upload({
      name: 'Ann Able', li: 'a', positions: [{ company: 'Acme', title: 'Product Designer', start: '2019-01-01' }],
      conns: [
        { slug: 'v', name: 'Vera Viewer', company: 'Shopify', position: 'Software Engineer', on: '2020-01-01' },
        { slug: 't', name: 'Tara Target', company: 'Acme', position: 'Head of Design', on: '2019-01-01' },
        { slug: 'd', name: 'Dan Deep', company: 'Other Co', position: 'Engineer', on: '2018-01-01' },
      ],
    }),
    upload({
      name: 'Bob Bridge', li: 'b', positions: [{ company: 'Bank Co', title: 'Investment Banker', start: '2010-01-01' }],
      conns: [
        { slug: 'v', name: 'Vera Viewer', on: '2012-01-01' },
        { slug: 'e1', name: 'Eve One', company: 'Fund One', position: 'Venture Partner', on: '2020-01-01' },
        { slug: 'e2', name: 'Eli Two', company: 'Fund Two', position: 'Investment Analyst', on: '2020-01-01' },
        { slug: 'e3', name: 'Ema Three', company: 'Fund Three', position: 'Venture Capital Associate', on: '2020-01-01' },
        { slug: 'e4', name: 'Eon Four', company: 'Fund Four', position: 'Wealth Advisor', on: '2020-01-01' },
      ],
    }),
    upload({ name: 'Gina Gram', ig: 'gina', followers: ['vig', 'x1', 'x2', 'x3'], following: ['vig', 'star'] }),
    upload({ name: 'Zed Alone', li: 'z', conns: [{ slug: 'zz', name: 'Zz Top' }] }),
  ], 3, NOW);
}

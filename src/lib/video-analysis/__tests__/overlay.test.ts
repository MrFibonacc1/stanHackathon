import { describe, expect, it } from 'vitest';
import { overlayText } from '../index';

describe('overlayText', () => {
  it('uses the exact words when the model gave them', () => {
    expect(overlayText('  Average hiding spots... ', 'Text at the top')).toBe('Average hiding spots...');
  });
  it('falls back to the quoted part of a description', () => {
    expect(overlayText('', "Headline text reads 'He absolutely deserved that' above a blue player")).toBe('He absolutely deserved that');
  });
  it('treats a short line with no describing words as the overlay itself', () => {
    expect(overlayText(undefined, 'The seeker was NOT ready for Michael Jackson')).toBe('The seeker was NOT ready for Michael Jackson');
  });
  it('returns nothing for a plain description or "none"', () => {
    expect(overlayText('none', 'A player carefully poses under a sink')).toBe('');
  });
});

import { speedEffectKind, voiceSpeedKind } from '../index';
describe('speed kinds', () => {
  it('normalises voice speed', () => {
    expect(voiceSpeedKind('Sped-up (chipmunk)')).toBe('sped up');
    expect(voiceSpeedKind('slowed down')).toBe('slowed');
    expect(voiceSpeedKind('rapid')).toBe('fast');
    expect(voiceSpeedKind('')).toBeUndefined();
  });
  it('normalises picture speed effects and drops unknown ones', () => {
    expect(speedEffectKind('slow_motion')).toBe('slow motion');
    expect(speedEffectKind('timelapse')).toBe('fast forward');
    expect(speedEffectKind('zoom')).toBeUndefined();
  });
});

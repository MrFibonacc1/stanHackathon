import type { CampaignGroup } from '@/lib/api-client';

/** Keeps the group strip and the Top matches cards in step without sharing state. */
const EVENT = 'weft:campaign-group';

export function announceGroup(group: CampaignGroup) {
  window.dispatchEvent(new CustomEvent<CampaignGroup>(EVENT, { detail: group }));
}

export function onGroup(fn: (group: CampaignGroup) => void) {
  const h = (e: Event) => fn((e as CustomEvent<CampaignGroup>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

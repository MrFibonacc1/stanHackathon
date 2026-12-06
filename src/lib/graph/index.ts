// Web engine: pure functions over an in-memory index built from all uploads. No I/O, no Node-only APIs.
// Interface: docs/plan/build-contract.md ("Web engine"). Design: docs/plan/graph-model.md sections 3-6.
export type { GraphIndex } from './types';
export { buildIndex } from './build-index';
export { getGraphFor, graphOfPeople, expand, DEFAULT_NODE_BUDGET } from './select';
export { getPath, getShortestPath, getHops } from './path';
export { rankIntroducers } from './introducers';
export { listPeople, listUploaders, getPerson } from './people';
export { nicheCloseness } from './niches';
export { MAX_HOPS } from './traverse';
export { getDirectContacts } from './profile';
export { getOutreach } from './outreach';
export { listCompanies, getCompanyReach } from './companies';
export { analyzeGaps } from './gaps';
export { buildCoachContext } from './coach';
export { findMatches, isSharedKind, SHARED_KINDS, DEFAULT_MATCH_LIMIT, MAX_MATCH_LIMIT } from './match';
export { rankLens, listLenses, isLensId, followersSeen, LENS_IDS, LENS_META, DEFAULT_LENS_LIMIT, MAX_LENS_LIMIT } from './lenses';

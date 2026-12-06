/** Shared copy and sample data for the landing design previews. Names are sample personas. */
import type { CampaignLook } from "@/components/campaigns/discoverData";
import { FACES, type Face } from "../people";

export const LINKS = {
  start: "/onboarding",
  creator: "/signup?role=creator",
  brand: "/signup?role=advertiser",
  demo: "/explore?demo=1",
  login: "/login",
};

export const STEPS = [
  { title: "Upload your exports", body: "Your LinkedIn and Instagram downloads. It takes about a minute." },
  { title: "See who you can reach", body: "Friends, friends of friends, and the warmest path to anyone." },
  { title: "Team up and film", body: "Join a brand campaign with a creator one friend away." },
];

export const WHY = [
  { title: "First 10 seconds", body: "Opens on the finished dish, then “you’ve been making rice wrong.”" },
  { title: "Every voice", body: "Host on camera, a friend laughing off screen." },
  { title: "Moments", body: "0:09 the crunch reveal. 0:19 the taste test." },
  { title: "Your script", body: "Same hook, your kitchen, your collab partner as the second voice." },
];

export const CAMPAIGNS: (CampaignLook & { title: string; est: string; meta: string; team: Face[] })[] = [
  { id: "pv-oat", brand: "Oat & Ember", category: "food", niche: "creator_media", title: "Crispy rice week", est: "~$380", meta: "Food · teams of 2", team: [FACES.maya, FACES.omar] },
  { id: "pv-glow", brand: "Glowlab", category: "beauty", niche: "creator_media", title: "Morning routine, honestly", est: "~$520", meta: "Beauty · teams of 2", team: [FACES.zoe, FACES.kofi] },
  { id: "pv-loop", brand: "Loop Run Club", category: "fitness", niche: "health", title: "First 5K with a friend", est: "~$290", meta: "Fitness · teams of 2", team: [FACES.jordan, FACES.lena] },
];

export const STORIES: { f: Face; niche: string; quote: string }[] = [
  { f: FACES.ana, niche: "Fashion", quote: "I didn’t know my old roommate’s cousin made videos. Now we film every Friday." },
  { f: FACES.sam, niche: "Comedy", quote: "Asked Stan who could get me into a sketch group. It found two paths in a minute." },
  { f: FACES.lena, niche: "Beauty", quote: "The breakdown showed my hooks were too slow. I fixed the first three seconds." },
];

export const OPTIONS = [
  { n: 1, name: "Clean light", line: "White, one blue accent, Inter, a tidy bento of real UI cards. Calm and product-first." },
  { n: 2, name: "Soft gradient", line: "Light page with a soft colour glow behind a big app screenshot and frosted glass cards." },
  { n: 3, name: "Editorial", line: "Big serif headlines, lots of whitespace, led by photos of people and video stills." },
  { n: 4, name: "Dark premium", line: "Near-black with one lime accent and softly glowing product shots." },
];

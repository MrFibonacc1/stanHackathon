import { FACES } from "./people";

/** The one campaign the page follows from start to finish (sample data, amounts are estimates). */
export const CAMPAIGN = {
  id: "lp-pantry-club",
  brand: "Pantry Club",
  title: "30-second weeknight recipes",
  niche: "creator_media" as const,
  category: "food" as const,
  categoryLabel: "Food & Cooking",
  rate: "$3.00 / 1K views",
  teamCap: "up to $900 per team",
  ends: "Ends Dec 20",
  bonus: "+$60",
  cover: FACES.shoot,
};

export const ME = { face: FACES.maya, name: "Maya Chen" };
export const PARTNER = { face: FACES.omar, name: "Omar Haddad" };
export const MUTUAL = { face: FACES.mateo, name: "Mateo" };

/** Open campaigns shown in the "Pick a campaign" list. */
export const CAMPAIGNS = [
  { brand: CAMPAIGN.brand, niche: "Food", rate: "$3.00 / 1K", ends: "Dec 20", hue: 48, pick: true },
  { brand: "Lumen Skincare", niche: "Beauty", rate: "$2.40 / 1K", ends: "Dec 28", hue: 0 },
  { brand: "Stride Run Club", niche: "Fitness", rate: "$2.80 / 1K", ends: "Jan 4", hue: 150 },
  { brand: "Pixel Forge", niche: "Gaming", rate: "$1.90 / 1K", ends: "Jan 10", hue: 275 },
];

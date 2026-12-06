/**
 * Sample people for the landing page. Names are made up (they echo the demo web);
 * photos are free photos from Unsplash (Unsplash License), credited in the footer.
 */
export interface Face {
  name: string;
  photo: string; // images.unsplash.com id, without "photo-"
  alt: string;
  by: string;
  page: string;
}

export const FACES = {
  maya: { name: "Maya", photo: "1662850886700-4ec19bd30d11", alt: "Maya, smiling, with curly hair and a green t-shirt", by: "Nolan Manning", page: "https://unsplash.com/photos/Ll9YOG20UFI" },
  omar: { name: "Omar", photo: "1757744705465-ea08b0ddc38a", alt: "Omar, laughing, in a dark blue sweater", by: "Josias Garibay", page: "https://unsplash.com/photos/rifCUO-4X8k" },
  mateo: { name: "Mateo", photo: "1625241152315-4a698f74ceb7", alt: "Mateo, smiling, in a red t-shirt", by: "Nicolas Horn", page: "https://unsplash.com/photos/ARBQCe2GrjQ" },
  lena: { name: "Lena", photo: "1758600587811-e9a20851cf7d", alt: "Lena, smiling, in a white shirt against a colourful wall", by: "Vitaly Gariev", page: "https://unsplash.com/photos/TE-hl5u8qkA" },
  jordan: { name: "Jordan", photo: "1522529599102-193c0d76b5b6", alt: "Jordan, smiling outdoors on a sunny day", by: "Elizeu Dias", page: "https://unsplash.com/photos/2EGNqazbAMk" },
  ana: { name: "Ana", photo: "1623717217554-72ca676de535", alt: "Ana, laughing with her eyes closed", by: "Igor Rodrigues", page: "https://unsplash.com/photos/6IGd3-F3Cao" },
  sam: { name: "Sam", photo: "1611695434369-a8f5d76ceb7b", alt: "Sam, laughing, in a blue shirt", by: "nrd", page: "https://unsplash.com/photos/y3kC_7Qhmjk" },
  kofi: { name: "Kofi", photo: "1588560979004-a4de3190506e", alt: "Kofi, smiling over his shoulder", by: "Jassir Jonis", page: "https://unsplash.com/photos/Xo-gWpCmgDw" },
  zoe: { name: "Zoe", photo: "1758523672333-12a4099a60b0", alt: "Zoe, smiling against a blue wall", by: "Vitaly Gariev", page: "https://unsplash.com/photos/RN59TfStJWg" },
  shoot: { name: "Kitchen shoot", photo: "1695408247109-3bf125ad0538", alt: "A creator filming a cooking video in a bright kitchen", by: "Wesley Tingey", page: "https://unsplash.com/photos/RAH1ipSQh24" },
  shoot2: { name: "Kitchen shoot", photo: "1695408246612-584543865997", alt: "A friend filming a creator in a kitchen", by: "Wesley Tingey", page: "https://unsplash.com/photos/K2eShE-1yGw" },
} satisfies Record<string, Face>;

/** Unsplash image URL, cropped around faces. */
export function photoUrl(f: Face, w: number, h = w): string {
  return `https://images.unsplash.com/photo-${f.photo}?w=${w}&h=${h}&fit=crop&crop=faces&auto=format&q=75`;
}

/** One credit per photographer, for the footer credit line. */
export const CREDITS: Face[] = Object.values(FACES).filter((f, i, all) => all.findIndex((g) => g.by === f.by) === i);

import { Inter, Plus_Jakarta_Sans } from "next/font/google";

/** Landing-only fonts: Inter for headings, Plus Jakarta Sans for body. Scoped via CSS variables on the landing root. */
export const lpHead = Inter({ subsets: ["latin"], variable: "--font-lp-head", display: "swap" });
export const lpBody = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-lp-body", display: "swap" });

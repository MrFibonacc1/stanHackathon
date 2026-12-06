import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";

/** Landing-only fonts: Bricolage Grotesque for headings, Plus Jakarta Sans for body. Scoped via CSS variables on the landing root. */
export const lpHead = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-lp-head", display: "swap" });
export const lpBody = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-lp-body", display: "swap" });

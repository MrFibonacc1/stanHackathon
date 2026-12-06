/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photos, sized by the URL */
import { FACES, photoUrl, type Face } from "./people";
import { Container, Heading, Tag } from "./parts";
import { Reveal } from "./Reveal";

const STORIES: { f: Face; niche: string; quote: string; bg: string; tilt: string }[] = [
  { f: FACES.ana, niche: "Fashion", quote: "I didn’t know my old roommate’s cousin made videos. Now we film every Friday.", bg: "var(--sun)", tilt: "-2deg" },
  { f: FACES.sam, niche: "Comedy", quote: "Asked Stan who could get me into a sketch group. It found two paths in a minute.", bg: "var(--sky)", tilt: "1.5deg" },
  { f: FACES.lena, niche: "Beauty", quote: "The breakdown showed my hooks were too slow. Fixed the first three seconds and it took off.", bg: "var(--mint)", tilt: "-1deg" },
  { f: FACES.kofi, niche: "Music", quote: "Teamed up with a producer Zoe introduced. The intro bonus was a nice surprise.", bg: "var(--pink)", tilt: "2deg" },
];

export function Faces() {
  return (
    <Container id="stories" label="stories-title" className="pt-28 md:pt-36">
      <div className="flex flex-col items-start gap-5">
        <Tag className="bg-[var(--lilac)]">From the demo web</Tag>
        <Heading id="stories-title">Better with friends.</Heading>
        <p className="max-w-[520px] text-[16px] leading-[24px] text-[var(--lp-body)]">Sample creators from our demo. Their stories show how it works.</p>
      </div>
      <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {STORIES.map((s, i) => (
          <li key={s.f.photo}>
            <Reveal delay={i * 90}>
              <figure className="sc-sticker overflow-hidden p-0" style={{ rotate: s.tilt }}>
                <img src={photoUrl(s.f, 520, 480)} alt={s.f.alt} loading="lazy" className="aspect-[16/10] w-full border-b-2 sm:aspect-[13/12] border-[var(--ink)] object-cover" />
                <div className="p-5" style={{ background: s.bg }}>
                  <blockquote className="text-[16px] font-semibold leading-[23px]">&ldquo;{s.quote}&rdquo;</blockquote>
                  <figcaption className="mt-4 flex items-center justify-between text-[14px] font-extrabold">
                    {s.f.name}
                    <span className="rounded-full border-2 border-[var(--ink)] bg-white px-2 py-0.5 text-[12px]">{s.niche}</span>
                  </figcaption>
                </div>
              </figure>
            </Reveal>
          </li>
        ))}
      </ul>
    </Container>
  );
}

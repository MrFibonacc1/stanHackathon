import { Avatar, Container } from "./parts";
import { FACES } from "./people";
import { Reveal } from "./Reveal";

const STORIES = [
  {
    face: FACES.lena,
    name: "Lena Park",
    meta: "Beauty · 24K followers",
    campaign: "Lumen Skincare",
    quote:
      "I picked the Lumen Skincare campaign and Stan matched me with Zoe through my old flatmate. We filmed it in one afternoon and both earned from the same views.",
  },
  {
    face: FACES.jordan,
    name: "Jordan Reyes",
    meta: "Fitness · 51K followers",
    campaign: "Stride Run Club",
    quote:
      "Stride Run Club wanted duo runs. Stan found Kofi, who trains with my cousin. The cousin did the intro, our first video passed 400K.",
  },
  {
    face: FACES.sam,
    name: "Sam Okafor",
    meta: "Comedy · 18K followers",
    campaign: "Pantry Club",
    quote:
      "I don't cook, but the Pantry Club brief was funny. Stan paired me with Ana via Mateo. She cooks, I narrate, and the trending videos told us how to open.",
  },
];

export function Testimonials() {
  return (
    <Container label="stories-title" className="mt-28 md:mt-40">
      <div className="mx-auto max-w-[760px]">
        <Reveal>
          <h2 id="stories-title" className="text-[30px] font-semibold leading-[36px] tracking-[-0.04em] md:text-[40px] md:leading-[46px]">
            Loved by <span className="text-[var(--lp-muted)]">creators who post every week.</span>
          </h2>
        </Reveal>
        <ul className="mt-10 flex flex-col divide-y divide-[var(--lp-hair)]">
          {STORIES.map((s, i) => (
            <li key={s.name}>
              <Reveal delay={i * 80} className="flex gap-4 py-6">
                <Avatar face={s.face} size={40} />
                <div className="min-w-0">
                  <p className="text-[16px] leading-[26px] md:text-[17px] md:leading-[27px]">&ldquo;{s.quote}&rdquo;</p>
                  <p className="mt-2 text-[13.5px]">
                    <span className="font-semibold">{s.name}</span>{" "}
                    <span className="text-[var(--lp-muted)]">
                      {s.meta} · {s.campaign} campaign
                    </span>
                  </p>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-[var(--lp-muted)]">Sample personas for illustration. Amounts on this page are estimates.</p>
      </div>
    </Container>
  );
}

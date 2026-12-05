import { Face } from "./AppMock";
import { Container, Heading } from "./parts";

const STORIES = [
  {
    name: "Amara Osei",
    role: "Food creator",
    meta: "38K followers",
    quote:
      "I asked for a coffee roaster who films. Stan Campaigns showed me my old roommate knew one. We shot the collab that weekend and the intro bonus paid for the beans.",
  },
  {
    name: "Theo Lindqvist",
    role: "Founder",
    meta: "pre-seed",
    quote: "I had the investor list. I didn't have the route. Stan Campaigns found two warm paths I had completely forgotten about.",
  },
  {
    name: "Rina Patel",
    role: "Product designer",
    meta: "12K followers",
    quote: "It lines up LinkedIn and Instagram in one web. The person I needed was two steps away the whole time, through my gym friend.",
  },
];

export function Testimonials() {
  return (
    <Container label="stories-title" className="mt-36 md:mt-44">
      <div className="max-w-[720px]">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <Heading id="stories-title">
            Built for <strong className="font-bold">creators</strong> who grow through people.
          </Heading>
        </div>
        <p className="mt-2 text-[13px] text-[var(--lp-muted)]">Sample stories</p>
        <ul className="mt-10 space-y-8">
          {STORIES.map((s, i) => (
            <li key={s.name} className="flex gap-4">
              <Face name={s.name} tone={i + 1} size={32} />
              <figure className="min-w-0">
                <blockquote className="text-[15px] leading-[24px] text-[var(--lp-text)] md:text-[16px]">
                  &ldquo;{s.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-1.5 text-[13px] leading-5">
                  <span className="font-semibold">{s.name}</span> <span className="text-[var(--lp-muted)]">{s.role}</span>{" "}
                  <span className="text-[var(--lp-muted)]">({s.meta})</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </Container>
  );
}

/**
 * Fictional discovery corpus. Every company, person, channel, and domain is invented.
 * Domains use .example. Nothing here is a real business or a real creator.
 */

export const DEFAULT_ICP =
  "Series A consumer apps in the US that sponsor YouTube creators";

export interface CorpusHit {
  sourceId: "web" | "x" | "funding" | "conference" | "sponsorship" | "csv";
  name: string;
  domain: string;
  evidence: string;
  sourceUrl: string;
}

export const CORPUS_HITS: CorpusHit[] = [
  {
    sourceId: "web",
    name: "Lumenpantry",
    domain: "lumenpantry.example",
    evidence:
      "Fictional US pantry app. A public page says it raised a Series A and sponsors the cooking channels Weeknight Skillet and Tiny Grocer.",
    sourceUrl: "https://lumenpantry.example/sponsors",
  },
  {
    sourceId: "web",
    name: "Driftloop",
    domain: "driftloop.example",
    evidence:
      "Fictional US running app. The site says Series A and names two trail YouTube channels it sponsors, Switchback Hour and Mile Marker.",
    sourceUrl: "https://driftloop.example/creators",
  },
  {
    sourceId: "web",
    name: "Snipstack",
    domain: "snipstack.example",
    evidence:
      "Fictional US collage app. A launch note says Series A and a standing sponsorship of the art channel Paper Terrace.",
    sourceUrl: "https://snipstack.example/news",
  },
  {
    sourceId: "x",
    name: "Snipstack",
    domain: "snipstack.example",
    evidence:
      "Fictional post from @example_snipstack_demo: 'Paper Terrace's next season is on us.' Profile bio says Series A, United States.",
    sourceUrl: "https://x.example/snipstack/status/1001",
  },
  {
    sourceId: "x",
    name: "Driftloop",
    domain: "driftloop.example",
    evidence:
      "Fictional post from @example_driftloop_demo thanking Switchback Hour for a sponsored series. Bio says Series A consumer app.",
    sourceUrl: "https://x.example/driftloop/status/1002",
  },
  {
    sourceId: "funding",
    name: "Driftloop",
    domain: "driftloop.example",
    evidence: "Fictional funding note: Driftloop, Series A, consumer fitness, United States.",
    sourceUrl: "https://news.example/driftloop-series-a",
  },
  {
    sourceId: "funding",
    name: "Brineworks",
    domain: "brineworks.example",
    evidence:
      "Fictional funding note: Brineworks, Series B, industrial sensors for factories. No creator program is mentioned.",
    sourceUrl: "https://news.example/brineworks-series-b",
  },
  {
    sourceId: "conference",
    name: "Kettleband",
    domain: "kettleband.example",
    evidence:
      "Fictional exhibitor list for a creator summit. Kettleband is listed as pre-seed audio, with one podcast sponsorship and no YouTube program.",
    sourceUrl: "https://summit.example/exhibitors",
  },
  {
    sourceId: "sponsorship",
    name: "Lumenpantry",
    domain: "lumenpantry.example",
    evidence:
      "Fictional sponsorship footprint: Weeknight Skillet's about page lists Lumenpantry as a Series A sponsor.",
    sourceUrl: "https://skillet-demo.example/about",
  },
  {
    sourceId: "sponsorship",
    name: "Snipstack",
    domain: "snipstack.example",
    evidence: "Fictional sponsorship footprint: Paper Terrace lists Snipstack as the season sponsor.",
    sourceUrl: "https://paperterrace.example/sponsors",
  },
  {
    sourceId: "csv",
    name: "Marrowmail",
    domain: "marrowmail.example",
    evidence:
      "Fictional CSV row: Marrowmail, Series A newsletter app in the US, already contacted in a prior pass.",
    sourceUrl: "csv:import",
  },
];

export const COMPANY_SCORES = [
  {
    domain: "lumenpantry.example",
    score: 92,
    fit_summary: "Series A US consumer app with two named YouTube cooking sponsors.",
    reasons: [
      "Series A consumer app based in the US",
      "Names Weeknight Skillet and Tiny Grocer as sponsored channels",
    ],
    disqualifiers: [],
  },
  {
    domain: "driftloop.example",
    score: 88,
    fit_summary: "Series A US consumer fitness app that sponsors trail YouTube channels.",
    reasons: [
      "Series A and a consumer running product",
      "Sponsors Switchback Hour and Mile Marker",
    ],
    disqualifiers: [],
  },
  {
    domain: "snipstack.example",
    score: 81,
    fit_summary: "Series A US consumer app with a standing YouTube art sponsorship.",
    reasons: ["Series A collage app in the US", "Paper Terrace lists it as the season sponsor"],
    disqualifiers: [],
  },
  {
    domain: "marrowmail.example",
    score: 84,
    fit_summary: "Series A US consumer newsletter app. Fit is real, but the row says it was already contacted.",
    reasons: ["Series A consumer product in the US", "The CSV itself flags a prior contact"],
    disqualifiers: ["Already contacted, so quality check should suppress the domain"],
  },
  {
    domain: "kettleband.example",
    score: 46,
    fit_summary: "Consumer audio, but pre-seed, and the sponsorship is a podcast rather than YouTube.",
    reasons: ["Consumer product with some creator activity"],
    disqualifiers: ["Pre-seed, not Series A", "Podcast sponsorship, no YouTube program in the evidence"],
  },
  {
    domain: "brineworks.example",
    score: 24,
    fit_summary: "Series B industrial sensors. Not a consumer app and no creator program.",
    reasons: ["Recently funded, which is the only overlap"],
    disqualifiers: ["Sells sensors to factories", "No YouTube sponsorship in the evidence"],
  },
];

export const PEOPLE = [
  {
    domain: "lumenpantry.example",
    name: "Nia Quell",
    title: "Head of Partnerships",
    role_fit: "buyer",
    why: "Partnerships owns creator deals, which is the desk that would buy a reply-to-call tool.",
  },
  {
    domain: "lumenpantry.example",
    name: "Ren Sato",
    title: "iOS engineer",
    role_fit: "not_buyer",
    why: "Builds the app. The evidence does not put creator contracts on this desk.",
  },
  {
    domain: "driftloop.example",
    name: "Calder Voss",
    title: "VP Growth",
    role_fit: "buyer",
    why: "Growth owns the creator program named on the site.",
  },
  {
    domain: "snipstack.example",
    name: "Juniper Hale",
    title: "Creator Partnerships",
    role_fit: "buyer",
    why: "The title is the sponsorship desk.",
  },
  {
    domain: "marrowmail.example",
    name: "Willa Trent",
    title: "Head of Growth",
    role_fit: "buyer",
    why: "Growth would own a creator reply desk, if the domain were not already suppressed.",
  },
];

export const CAMPAIGN_NOTES = [
  {
    domain: "lumenpantry.example",
    subject: "Weeknight Skillet already says yes",
    why_fit:
      "Series A US consumer app, and the public footprint names two YouTube cooking channels it sponsors. Nia Quell owns partnerships.",
    body: [
      "Nia,",
      "",
      "Lumenpantry's public notes say the app sponsors Weeknight Skillet and Tiny Grocer. The stall is usually the reply after a creator says yes: someone still has to turn that note into a time.",
      "",
      "Relay reads the reply, drafts the rest, and books a call only when the note is a yes.",
      "",
      "If that is the gap, I can show it in 20 minutes.",
      "",
      "Rowan Keel",
      "Relay",
    ].join("\n"),
  },
  {
    domain: "driftloop.example",
    subject: "After Switchback Hour writes back",
    why_fit:
      "Series A US running app that sponsors Switchback Hour and Mile Marker. Calder Voss runs growth, so the creator replies land there.",
    body: [
      "Calder,",
      "",
      "Driftloop sponsors Switchback Hour and Mile Marker. A sponsored creator who replies is a different pile from the first outreach: most notes are logistics, and a few are a real yes.",
      "",
      "Relay sorts that pile and books time only for the yes.",
      "",
      "Worth 20 minutes if the desk is buried?",
      "",
      "Rowan Keel",
      "Relay",
    ].join("\n"),
  },
  {
    domain: "snipstack.example",
    subject: "Paper Terrace's season sponsor",
    why_fit:
      "Series A US consumer app with a named YouTube season sponsor. Juniper Hale's title is creator partnerships.",
    body: [
      "Juniper,",
      "",
      "Paper Terrace lists Snipstack as the season sponsor. The next hard part is not the logo. It is the reply thread: questions, delays, and the occasional yes that should become a call.",
      "",
      "Relay classifies those notes and holds a time only when someone wants to talk.",
      "",
      "I can show the path in 20 minutes.",
      "",
      "Rowan Keel",
      "Relay",
    ].join("\n"),
  },
];

export const CSV_TEXT = `company,domain,note
Marrowmail,marrowmail.example,Series A newsletter app in the US. Already contacted in a prior pass.
`;

export const SCORE_FLOOR = 70;

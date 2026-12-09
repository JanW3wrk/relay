import type { InboundReply, Prospect, Sender } from "../types.js";

/**
 * Fictional sample world. Every person, company, and mailbox is invented.
 * Domains use .example, which is reserved and does not deliver mail.
 * Nothing here is a customer list or a real company.
 */

export const SENDER: Sender = {
  name: "Rowan Keel",
  email: "rowan.keel@relay.example",
  product: "Relay",
};

export const DEMO_CLOCK = "2026-12-07T18:00:00.000Z";

export const PROSPECTS: Prospect[] = [
  {
    id: "brack-loom",
    name: "Soren Pellam",
    title: "VP Partnerships",
    company: "Brack Loom",
    email: "soren.pellam@brackloom.example",
    dossier: [
      "Brack Loom is a fictional product-design studio that sells multi-month retainers to software teams.",
      "The studio site describes a reply desk covered by two partners during critique weeks.",
      "Soren Pellam is listed as the person who answers new-business mail.",
      "A careers note says the open role is a producer, not an account executive.",
      "The dossier does not state headcount, revenue, or funding.",
    ],
  },
  {
    id: "mirelight",
    name: "Indra Solt",
    title: "Director of Operations",
    company: "Mirelight",
    email: "indra.solt@mirelight.example",
    dossier: [
      "Mirelight is a fictional analytics product for independent clinics.",
      "Indra Solt runs operations and owns the tools stack.",
      "A public changelog says onboarding email goes out from the company domain through a shared sequencer.",
      "The same note asks for fewer tabs between a reply and a scheduled visit.",
      "No pricing or contract details are in the dossier.",
    ],
  },
  {
    id: "rookglass",
    name: "Cassian Drewe",
    title: "Owner",
    company: "Rookglass Mercantile",
    email: "cassian.drewe@rookglass.example",
    dossier: [
      "Rookglass Mercantile is a fictional distributor of architectural glass.",
      "Cassian Drewe owns the company and still reads new-business mail.",
      "A directory blurb says the company retains an outside studio for letters to architects.",
      "The dossier does not name that studio or the contract.",
      "No street address or phone number is included.",
    ],
  },
  {
    id: "lowtide",
    name: "Oren Hale",
    title: "Head of Network Operations",
    company: "Lowtide Freight",
    email: "oren.hale@lowtidefreight.example",
    dossier: [
      "Lowtide Freight is a fictional software company for regional freight networks.",
      "Oren Hale leads network operations.",
      "A status note says a network cutover is planned through the first quarter.",
      "The note asks vendors to avoid scheduling new work until the cutover is done.",
      "No customer list is included.",
    ],
  },
  {
    id: "tallyfern",
    name: "Leona Vetch",
    title: "Finance Lead",
    company: "Tallyfern",
    email: "leona.vetch@tallyfern.example",
    dossier: [
      "Tallyfern is a fictional ledger product for independent studios.",
      "Leona Vetch leads finance.",
      "The public site talks to studio owners, not to buyers of finance tools.",
      "A help article says invoice reminders are sent by the product, not by a sales team.",
      "Leona is an unlikely buyer for a partnerships tool.",
    ],
  },
  {
    id: "inkroom",
    name: "Mateo Quill",
    title: "Studio Director",
    company: "Inkroom",
    email: "mateo.quill@inkroom.example",
    dossier: [
      "Inkroom is a fictional post-production studio.",
      "Mateo Quill directs the studio.",
      "A public booking page says client reviews are scheduled by the studio desk, not by Mateo.",
      "The dossier has no away note. Any away reply would arrive later, in the inbox.",
      "No client names are included.",
    ],
  },
  {
    id: "copperwhistle",
    name: "Hana Briscoe",
    title: "Production Manager",
    company: "Copperwhistle Press",
    email: "hana.briscoe@copperwhistle.example",
    dossier: [
      "Copperwhistle Press is a fictional independent publisher.",
      "Hana Briscoe manages production.",
      "The masthead lists Jules Fenwick as publisher for commercial notes.",
      "No mailbox for Jules Fenwick is published.",
      "Hana's page is about print schedules, not partnerships.",
    ],
  },
  {
    id: "cinderroute",
    name: "Theo Maren",
    title: "CX Lead",
    company: "Cinderroute",
    email: "theo.maren@cinderroute.example",
    dossier: [
      "Cinderroute is a fictional software product for parcel-exception queues. It is not a carrier.",
      "Theo Maren leads customer experience.",
      "A help article says exception mail is still read by a person before a case opens.",
      "The article does not describe a sales process.",
      "No carrier contracts or customer names are included.",
    ],
  },
];

export const OUTREACH_SUBJECTS: Record<string, string> = {
  "brack-loom": "Your reply desk during critique week",
  mirelight: "Fewer tabs after a clinic writes back",
  rookglass: "After the architect writes back",
  lowtide: "Reply handling after the cutover",
  tallyfern: "This may be the wrong desk",
  inkroom: "When a client reply should become a review",
  copperwhistle: "Commercial notes, pointed at the wrong person",
  cinderroute: "The person still reading exception mail",
};

export const INBOUND: InboundReply[] = [
  {
    prospectId: "brack-loom",
    from: "soren.pellam@brackloom.example",
    subject: `Re: ${OUTREACH_SUBJECTS["brack-loom"]}`,
    body: "Rowan, this is timely. I am the one clearing the reply desk, and we are not hiring an account executive this year. Can we do a 20 minute walkthrough next week?",
    receivedAt: "2026-12-07T14:05:00.000Z",
  },
  {
    prospectId: "mirelight",
    from: "indra.solt@mirelight.example",
    subject: `Re: ${OUTREACH_SUBJECTS.mirelight}`,
    body: "Before we look at anything, two questions. Does this replace our sequencer, or does it sit on top? And what does the first week of setup actually involve?",
    receivedAt: "2026-12-07T14:18:00.000Z",
  },
  {
    prospectId: "rookglass",
    from: "cassian.drewe@rookglass.example",
    subject: `Re: ${OUTREACH_SUBJECTS.rookglass}`,
    body: "We already pay a firm to write our outbound. I am not looking to add another tool on top of that spend.",
    receivedAt: "2026-12-07T15:02:00.000Z",
  },
  {
    prospectId: "lowtide",
    from: "oren.hale@lowtidefreight.example",
    subject: `Re: ${OUTREACH_SUBJECTS.lowtide}`,
    body: "We are heads down on the network cutover through the end of the first quarter. Please circle back in March.",
    receivedAt: "2026-12-07T15:26:00.000Z",
  },
  {
    prospectId: "tallyfern",
    from: "leona.vetch@tallyfern.example",
    subject: `Re: ${OUTREACH_SUBJECTS.tallyfern}`,
    body: "Please remove me from this list and do not email me again.",
    receivedAt: "2026-12-07T15:41:00.000Z",
  },
  {
    prospectId: "inkroom",
    from: "mateo.quill@inkroom.example",
    subject: `Re: ${OUTREACH_SUBJECTS.inkroom}`,
    body: "I am out of the office until January 12 with limited access to email. I will read notes when I am back. This is not an urgent production matter.",
    receivedAt: "2026-12-07T16:05:00.000Z",
  },
  {
    prospectId: "copperwhistle",
    from: "hana.briscoe@copperwhistle.example",
    subject: `Re: ${OUTREACH_SUBJECTS.copperwhistle}`,
    body: "I handle production, not partnerships. You want our publisher, Jules Fenwick, for anything commercial. Please do not continue with me.",
    receivedAt: "2026-12-07T16:22:00.000Z",
  },
];

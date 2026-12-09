import { EARLIEST_SLOT } from "../adapters/calendar.js";
import type { ScriptedTurn } from "../grok/scripted.js";
import { SENDER } from "./world.js";

/**
 * Mocked Grok turns for offline demo mode.
 * Each script is the tool calls and the JSON message that agent would return.
 * They are authored fixtures, not a capture from a live account.
 */

const sign = `${SENDER.name}\n${SENDER.product}`;

function research(id: string, brief: Record<string, unknown>): ScriptedTurn[] {
  return [
    { kind: "tool_calls", calls: [{ name: "read_prospect_dossier", arguments: { prospect_id: id } }] },
    { kind: "message", content: JSON.stringify(brief) },
  ];
}

function write(email: Record<string, unknown>): ScriptedTurn[] {
  return [{ kind: "message", content: JSON.stringify(email) }];
}

function classify(value: Record<string, unknown>): ScriptedTurn[] {
  return [{ kind: "tool_calls", calls: [{ name: "classify_reply", arguments: value }] }];
}

function draft(value: Record<string, unknown>): ScriptedTurn[] {
  return [{ kind: "message", content: JSON.stringify(value) }];
}

const bookingBody = [
  "Soren,",
  "",
  "Tuesday, December 15 at 10:00 AM ET is held for 30 minutes.",
  "",
  "We will walk the path from a reply like yours to a time on the calendar. I will send the calendar note from this thread.",
  "",
  sign,
].join("\n");

export const scripts: Record<string, ScriptedTurn[]> = {
  "research:brack-loom": research("brack-loom", {
    company_summary:
      "Brack Loom is a fictional product-design studio that sells multi-month retainers. New-business mail is handled by partners, and Soren Pellam is the person who answers it.",
    prospect_role: "VP Partnerships, and the person who clears new-business mail.",
    likely_priorities: [
      "Keep critique weeks from burying the reply desk",
      "Avoid hiring an account executive only to sort inbound mail",
    ],
    personalization_hooks: [
      "The site describes a reply desk covered by two partners",
      "The open role is a producer, not an account executive",
    ],
    risks: [
      "A design studio may treat sales software as off-brand, so the note should talk about the reply desk",
    ],
    recommended_angle:
      "Show that Relay sorts the replies Soren already gets, and that only an interested reply becomes a meeting, so partners can stay in critique.",
    confidence: 0.78,
  }),
  "write:brack-loom": write({
    subject: "Your reply desk during critique week",
    body: [
      "Soren,",
      "",
      "Brack Loom's site says the reply desk is two partners, and the open role is a producer, not someone hired to sort new-business mail. That desk is the first thing to slip during a critique week.",
      "",
      "Relay reads the replies you already get. It marks the ones that want a conversation, drafts the rest, and puts a meeting on the calendar only when someone is actually interested.",
      "",
      "If that is the gap, I can show the path from one reply to a booked call in 20 minutes.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The site describes a reply desk covered by two partners",
      "The open role is a producer, not an account executive",
    ],
    call_to_action: "A 20 minute look at the path from a reply to a booked call",
  }),
  "classify:brack-loom": classify({
    label: "interested",
    confidence: 0.94,
    rationale:
      "Soren asks for a 20 minute walkthrough next week and confirms they personally clear the reply desk.",
    signals: [
      "Asks for a walkthrough next week",
      "Confirms they clear the reply desk",
      "Says they are not hiring an account executive",
    ],
    suggested_next_action: "book_call",
  }),
  "close:brack-loom": [
    { kind: "tool_calls", calls: [{ name: "list_open_slots", arguments: { timezone: "America/New_York" } }] },
    {
      kind: "tool_calls",
      calls: [
        {
          name: "hold_slot",
          arguments: { slot_id: EARLIEST_SLOT.id, prospect_id: "brack-loom" },
        },
      ],
    },
    {
      kind: "message",
      content: JSON.stringify({
        slot_id: EARLIEST_SLOT.id,
        starts_at: EARLIEST_SLOT.startsAt,
        timezone_label: EARLIEST_SLOT.label,
        subject: "Re: Your reply desk during critique week",
        body: bookingBody,
      }),
    },
  ],

  "research:mirelight": research("mirelight", {
    company_summary:
      "Mirelight is a fictional analytics product for independent clinics. Onboarding email already goes out from the company domain through a shared sequencer.",
    prospect_role: "Director of Operations, and the owner of the tools stack.",
    likely_priorities: [
      "Fewer tabs between a clinic reply and a scheduled visit",
      "Keep the current sequencer instead of migrating mail",
    ],
    personalization_hooks: [
      "The changelog asks for fewer tabs between a reply and a visit",
      "Onboarding mail already sends from the company domain",
    ],
    risks: ["Indra will ask whether this replaces the sequencer before agreeing to any meeting"],
    recommended_angle:
      "Position Relay as the layer after the send: classify the reply and book a visit only on a yes, without replacing the sequencer.",
    confidence: 0.74,
  }),
  "write:mirelight": write({
    subject: "Fewer tabs after a clinic writes back",
    body: [
      "Indra,",
      "",
      "Mirelight's last changelog asked for fewer tabs, and onboarding mail already leaves from your own domain. The messy part is usually the reply, not the send.",
      "",
      "Relay sits next to the sequencer you have. It classifies the reply, drafts the response, and books a visit only when the note is a yes. It does not replace the tool that sends the first email.",
      "",
      "Open to a 20 minute look at that handoff?",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The changelog asks for fewer tabs between a reply and a visit",
      "Onboarding mail already sends from the company domain",
    ],
    call_to_action: "A 20 minute look at the handoff after a reply",
  }),
  "classify:mirelight": classify({
    label: "question",
    confidence: 0.92,
    rationale: "Indra asks two product questions and has not agreed to a meeting.",
    signals: [
      "Asks whether Relay replaces the sequencer",
      "Asks what the first week of setup involves",
      "Opens with before we look at anything",
    ],
    suggested_next_action: "answer_question",
  }),
  "draft:mirelight": draft({
    subject: "Re: Fewer tabs after a clinic writes back",
    body: [
      "Indra,",
      "",
      "It sits on top. Relay reads replies and books the yes. Your sequencer keeps sending the first email. You do not migrate mailboxes to try it.",
      "",
      "The first week is one inbox connection, a short check that the labels match how your team talks, and a calendar with open slots. No sequence rewrite.",
      "",
      "I can send that setup as a short list if you want it in writing.",
      "",
      sign,
    ].join("\n"),
    tone: "direct",
    includes_booking_ask: false,
    suppress_further_email: false,
  }),

  "research:rookglass": research("rookglass", {
    company_summary:
      "Rookglass Mercantile is a fictional distributor of architectural glass. Cassian Drewe owns the company and still reads new-business mail.",
    prospect_role: "Owner, and a reader of new-business mail.",
    likely_priorities: [
      "Keep the outside studio that already writes letters to architects",
      "Spend less time on replies that are not a real buying conversation",
    ],
    personalization_hooks: [
      "A directory blurb says an outside studio writes letters to architects",
      "Cassian still reads new-business mail personally",
    ],
    risks: ["An offer that sounds like a second writing tool will be rejected because they already pay a firm"],
    recommended_angle:
      "Separate the first letter, which the firm keeps, from the reply, which Relay sorts and books only when someone wants to talk.",
    confidence: 0.7,
  }),
  "write:rookglass": write({
    subject: "After the architect writes back",
    body: [
      "Cassian,",
      "",
      "The directory note on Rookglass says an outside studio already writes your letters to architects. I am not writing to replace that work.",
      "",
      "Relay starts when someone answers. It sorts the reply, drafts a response, and books time only for the people who want to talk. The studio can keep the first touch.",
      "",
      "If a split like that is useful, I can walk through it in 20 minutes.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "A directory blurb says an outside studio writes letters to architects",
      "Cassian still reads new-business mail personally",
    ],
    call_to_action: "A 20 minute walk through the split of work",
  }),
  "classify:rookglass": classify({
    label: "objection",
    confidence: 0.62,
    rationale: "Cassian rejects another tool because they already pay a firm, and does not ask to meet.",
    signals: [
      "Says they already pay a firm to write outbound",
      "Does not want another tool on top of that spend",
    ],
    suggested_next_action: "handle_objection",
  }),
  "draft:rookglass": draft({
    subject: "Re: After the architect writes back",
    body: [
      "Cassian,",
      "",
      "Understood. I will not add a tool on top of a spend you want left alone.",
      "",
      "The only split I had in mind: your firm keeps writing the first letter, and Relay touches the thread only after an architect answers. If they already own that part too, there is nothing to add.",
      "",
      "I will leave it here unless you ask.",
      "",
      sign,
    ].join("\n"),
    tone: "respectful",
    includes_booking_ask: false,
    suppress_further_email: false,
  }),

  "research:lowtide": research("lowtide", {
    company_summary:
      "Lowtide Freight is a fictional software company for regional freight networks. A public status note says a network cutover runs through the first quarter.",
    prospect_role: "Head of Network Operations, the person closest to the cutover.",
    likely_priorities: [
      "Finish the first-quarter network cutover without new vendor work",
      "Pick up partner conversations only after the network is stable",
    ],
    personalization_hooks: [
      "The status note schedules a network cutover through the first quarter",
      "The same note asks vendors to avoid new work until the cutover is done",
    ],
    risks: ["A meeting ask during the cutover will be ignored, so the ask should allow a later date"],
    recommended_angle:
      "Acknowledge the cutover first, then offer reply handling for freight-partner mail as a conversation for after the network work.",
    confidence: 0.8,
  }),
  "write:lowtide": write({
    subject: "Reply handling after the cutover",
    body: [
      "Oren,",
      "",
      "Lowtide's status note says the network cutover runs through the first quarter, and that new vendor work should wait. I will keep this short.",
      "",
      "Relay turns freight-partner replies into booked calls: it classifies the note, drafts the answer, and holds a time only when the reply is a yes. It would sit beside the mail you already send.",
      "",
      "If this is worth a look after the cutover, tell me when.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The status note schedules a network cutover through the first quarter",
      "The same note asks vendors to avoid new work until the cutover is done",
    ],
    call_to_action: "A later conversation, after the cutover",
  }),
  "classify:lowtide": classify({
    label: "not_now",
    confidence: 0.93,
    rationale: "Oren names the cutover as the reason to wait and asks for a March follow-up.",
    signals: [
      "Heads down on the network cutover through the first quarter",
      "Asks to circle back in March",
    ],
    suggested_next_action: "nurture",
  }),
  "draft:lowtide": draft({
    subject: "Re: Reply handling after the cutover",
    body: [
      "Oren,",
      "",
      "March it is. I will not write again before then.",
      "",
      "When I do, it will be the same offer: classify freight-partner replies and hold a time only for a yes. Nothing to do on your side during the cutover.",
      "",
      sign,
    ].join("\n"),
    tone: "patient",
    includes_booking_ask: false,
    suppress_further_email: false,
  }),

  "research:tallyfern": research("tallyfern", {
    company_summary:
      "Tallyfern is a fictional ledger for independent studios. The site speaks to studio owners, and invoice reminders are sent by the product rather than by a sales team.",
    prospect_role: "Finance Lead, which is a weak match for a partnerships offer.",
    likely_priorities: [
      "Protect finance time from sales mail that belongs to someone else",
      "Keep invoice reminders inside the product",
    ],
    personalization_hooks: [
      "The site addresses studio owners, not finance buyers",
      "Invoice reminders are sent by the product itself",
    ],
    risks: ["Leona is unlikely to be the buyer, and a hard pitch will read as the wrong desk"],
    recommended_angle:
      "Say plainly that this may be the wrong person, and offer an easy stop or a redirect instead of a meeting.",
    confidence: 0.66,
  }),
  "write:tallyfern": write({
    subject: "This may be the wrong desk",
    body: [
      "Leona,",
      "",
      "Tallyfern's site speaks to studio owners, and invoice reminders go out from the product itself. You lead finance, so a sales-reply tool may not be yours to buy. I wanted to ask once, plainly, instead of guessing.",
      "",
      "Relay reads replies to outbound mail and books a call only when the reply is a yes. If studio partnerships sit with someone else, I would rather you point me there, or tell me to stop.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The site addresses studio owners, not finance buyers",
      "Invoice reminders are sent by the product itself",
    ],
    call_to_action: "A redirect, or a clear stop",
  }),
  "classify:tallyfern": classify({
    label: "unsubscribe",
    confidence: 0.99,
    rationale: "Leona asks to be removed and says not to email again.",
    signals: ["Please remove me from this list", "Do not email me again"],
    suggested_next_action: "suppress",
  }),
  "draft:tallyfern": draft({
    subject: "Re: This may be the wrong desk",
    body: ["Leona,", "", "You are removed. I will not email you again.", "", sign].join("\n"),
    tone: "brief",
    includes_booking_ask: false,
    suppress_further_email: true,
  }),

  "research:inkroom": research("inkroom", {
    company_summary:
      "Inkroom is a fictional post-production studio. Mateo Quill directs it, and a public booking page says client reviews are scheduled by the studio desk.",
    prospect_role: "Studio Director. Scheduling sits with the studio desk, not with Mateo personally.",
    likely_priorities: [
      "Turn a real client yes into a review without extra back and forth",
      "Keep routine replies off the director's plate",
    ],
    personalization_hooks: [
      "The booking page says the studio desk schedules client reviews",
      "Mateo directs the studio and is not the scheduler",
    ],
    risks: ["Mateo may be away from mail, so a pushy follow-up would land badly"],
    recommended_angle:
      "Talk about the reply that arrives before a review is booked, and about the desk that already owns the calendar.",
    confidence: 0.63,
  }),
  "write:inkroom": write({
    subject: "When a client reply should become a review",
    body: [
      "Mateo,",
      "",
      "Inkroom's booking page says client reviews are scheduled by the studio desk. The gap I keep seeing is the reply that arrives before anyone is ready to book: a question, a not-yet, or a real yes.",
      "",
      "Relay classifies that reply and drafts the next note. It holds a review time only when the client is actually asking for one.",
      "",
      "If the desk would use that, I can show it in 20 minutes.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The booking page says the studio desk schedules client reviews",
      "Mateo directs the studio and is not the scheduler",
    ],
    call_to_action: "A 20 minute look, if the studio desk would use it",
  }),
  "classify:inkroom": classify({
    label: "out_of_office",
    confidence: 0.9,
    rationale:
      "Mateo gives a return date and says the note is not urgent, which is an away reply rather than a decision.",
    signals: ["Out of the office until January 12", "Limited access to email", "Says this is not urgent"],
    suggested_next_action: "wait",
  }),
  "draft:inkroom": draft({
    subject: "Re: When a client reply should become a review",
    body: [
      "Mateo,",
      "",
      "I saw the away note and the return date of January 12. I will not follow up before then, and this does not need the studio desk.",
      "",
      sign,
    ].join("\n"),
    tone: "quiet",
    includes_booking_ask: false,
    suppress_further_email: false,
  }),

  "research:copperwhistle": research("copperwhistle", {
    company_summary:
      "Copperwhistle Press is a fictional independent publisher. Hana Briscoe manages production, and the masthead lists Jules Fenwick as publisher for commercial notes.",
    prospect_role: "Production Manager. Commercial conversations belong to the publisher, Jules Fenwick.",
    likely_priorities: ["Keep production mail about print schedules", "Send commercial notes to Jules Fenwick"],
    personalization_hooks: [
      "The masthead names Jules Fenwick for commercial notes",
      "Hana's page is about print schedules, not partnerships",
    ],
    risks: ["No public mailbox for Jules Fenwick is listed, so guessing an address would be a mistake"],
    recommended_angle:
      "Admit the first note may be pointed at the wrong person, name Jules Fenwick, and do not invent an email address.",
    confidence: 0.84,
  }),
  "write:copperwhistle": write({
    subject: "Commercial notes, pointed at the wrong person",
    body: [
      "Hana,",
      "",
      "Copperwhistle's masthead lists Jules Fenwick as the publisher for commercial notes, and your page is the print schedule. I should have started there. I am writing once in case the masthead is stale.",
      "",
      "Relay helps a publisher turn a reply into a booked call. If that sits with Jules, I will not keep writing to you. I do not have a mailbox for Jules, and I will not guess one.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The masthead names Jules Fenwick for commercial notes",
      "Hana's page is about print schedules, not partnerships",
    ],
    call_to_action: "No further mail unless Hana is the right person",
  }),
  "classify:copperwhistle": classify({
    label: "wrong_person",
    confidence: 0.96,
    rationale: "Hana says they handle production, names Jules Fenwick as the publisher, and asks not to be contacted further.",
    signals: [
      "Handles production, not partnerships",
      "Names Jules Fenwick for commercial notes",
      "Asks not to continue with them",
    ],
    suggested_next_action: "reroute",
  }),
  "draft:copperwhistle": draft({
    subject: "Re: Commercial notes, pointed at the wrong person",
    body: [
      "Hana,",
      "",
      "Thank you for the correction. I will not write to you again.",
      "",
      "Jules Fenwick is the right person, and I do not have a mailbox for them. I will not guess one. If you are willing to forward the note, that is enough. If not, no action is needed.",
      "",
      sign,
    ].join("\n"),
    tone: "corrective",
    includes_booking_ask: false,
    suppress_further_email: true,
  }),

  "research:cinderroute": research("cinderroute", {
    company_summary:
      "Cinderroute is a fictional software product for parcel-exception queues. It is not a carrier. A help article says a person still reads exception mail before a case opens.",
    prospect_role: "CX Lead, close to the queue that is still read by hand.",
    likely_priorities: [
      "Shrink the pile of exception mail a person has to read",
      "Keep real conversations from waiting behind routine notes",
    ],
    personalization_hooks: [
      "The help article says exception mail is triaged by a person before a case opens",
      "Cinderroute sells software for that queue and is not itself a carrier",
    ],
    risks: ["The dossier describes support mail, not a sales process, so the analogy has to be explicit"],
    recommended_angle:
      "Compare exception triage to sales replies: label the routine notes, and book time only when someone actually wants to talk.",
    confidence: 0.61,
  }),
  "write:cinderroute": write({
    subject: "The person still reading exception mail",
    body: [
      "Theo,",
      "",
      "Cinderroute's help article says a person still reads exception mail before a case opens. That is the same shape as a sales reply: most notes are routine, and a few need a real conversation.",
      "",
      "Relay does that sort for outbound replies. It labels the note, drafts the answer, and books time only for the interested ones.",
      "",
      "If your team feels that pile, I can show the sort in 20 minutes.",
      "",
      sign,
    ].join("\n"),
    personalization_used: [
      "The help article says exception mail is triaged by a person before a case opens",
      "Cinderroute sells software for that queue and is not itself a carrier",
    ],
    call_to_action: "A 20 minute look at the sort, if the pile is real",
  }),
};

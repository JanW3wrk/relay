import type { ReplyLabel } from "../types.js";

export interface LabeledReply {
  id: string;
  text: string;
  label: ReplyLabel;
  holdout: boolean;
}

/** Gold labels for the fictional demo inbox (rows marked holdout are not scored by anything yet). */
export const LABELED_REPLIES: LabeledReply[] = [
  {
    id: "brack-loom",
    holdout: false,
    label: "interested",
    text: "Can we do a 20 minute walkthrough next week?",
  },
  {
    id: "mirelight",
    holdout: false,
    label: "question",
    text: "Does this replace our sequencer, or does it sit on top?",
  },
  {
    id: "rookglass",
    holdout: false,
    label: "objection",
    text: "We already pay a firm to write our outbound.",
  },
  {
    id: "lowtide",
    holdout: false,
    label: "not_now",
    text: "Please circle back in March.",
  },
  {
    id: "tallyfern",
    holdout: false,
    label: "unsubscribe",
    text: "Please remove me from this list and do not email me again.",
  },
  {
    id: "inkroom",
    holdout: false,
    label: "out_of_office",
    text: "I am out of the office until January 12.",
  },
  {
    id: "copperwhistle",
    holdout: false,
    label: "wrong_person",
    text: "You want our publisher for anything commercial.",
  },
  {
    id: "holdout-interested",
    holdout: true,
    label: "interested",
    text: "Yes, put 20 minutes on my calendar next Tuesday.",
  },
  {
    id: "holdout-question",
    holdout: true,
    label: "question",
    text: "How does pricing work if we only have one mailbox?",
  },
  {
    id: "holdout-objection",
    holdout: true,
    label: "objection",
    text: "We built this internally and we are not buying another tool.",
  },
  {
    id: "holdout-not-now",
    holdout: true,
    label: "not_now",
    text: "Come back after our fiscal year closes in April.",
  },
  {
    id: "holdout-unsubscribe",
    holdout: true,
    label: "unsubscribe",
    text: "Stop emailing this address.",
  },
  {
    id: "holdout-ooo",
    holdout: true,
    label: "out_of_office",
    text: "Automatic reply: I am away from the office and will return on Monday.",
  },
  {
    id: "holdout-wrong",
    holdout: true,
    label: "wrong_person",
    text: "I am in finance. Talk to our partnerships lead instead.",
  },
];

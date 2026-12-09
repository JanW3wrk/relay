import type { CalendarProvider, HoldPayload } from "../adapters/calendar.js";
import type { GrokClient } from "../grok/client.js";
import {
  SCHEMA_NAMES,
  bookingReplySchema,
  holdSlotParameters,
  listSlotsParameters,
  parseBookingReply,
} from "../schema.js";
import type { Booking, InboundReply, Prospect, Sender, ToolTrace } from "../types.js";

export const CLOSER_SYSTEM = `You are the Closer on Relay. The prospect is interested. Book one 30 minute call and write the reply that confirms it.

Do these steps in order:
1. Call list_open_slots with timezone America/New_York.
2. Choose the earliest slot in the list.
3. Call hold_slot with that slot_id and the prospect_id from the user message.
4. Respond with JSON matching booking_reply.

Copy slot_id, starts_at, and label from the hold_slot result into slot_id, starts_at, and timezone_label. Do not reformat them.
The email confirms the held time, says it is 30 minutes, and does not pitch.
If hold_slot returns ok false, stop and say what the tool returned. Do not invent a time.
Sign off with the sender name and Relay on separate lines.
Use plain punctuation. Do not use an em dash.`;

export async function bookCall(
  client: GrokClient,
  prospect: Prospect,
  inbound: InboundReply,
  sender: Sender,
  calendar: CalendarProvider,
): Promise<{ booking: Booking; tools: ToolTrace[] }> {
  const result = await client.run({
    fixtureKey: `close:${prospect.id}`,
    system: CLOSER_SYSTEM,
    user: JSON.stringify({
      sender,
      prospect_id: prospect.id,
      prospect: { name: prospect.name, company: prospect.company },
      inbound: { subject: inbound.subject, body: inbound.body },
    }),
    tools: [
      {
        name: "list_open_slots",
        description: "List open 30 minute slots. Pass timezone America/New_York.",
        parameters: listSlotsParameters,
      },
      {
        name: "hold_slot",
        description: "Hold one open slot for this prospect. Call list_open_slots first.",
        parameters: holdSlotParameters,
      },
    ],
    responseSchema: { name: SCHEMA_NAMES.booking, schema: bookingReplySchema },
    executeTool: async (name, args) => {
      if (name === "list_open_slots") {
        const timezone = typeof args.timezone === "string" ? args.timezone : "America/New_York";
        const slots = await calendar.listOpenSlots(timezone);
        return {
          timezone,
          slots: slots.map((slot) => ({
            slot_id: slot.id,
            starts_at: slot.startsAt,
            ends_at: slot.endsAt,
            label: slot.label,
            timezone: slot.timezone,
          })),
        };
      }
      if (name === "hold_slot") {
        const slotId = typeof args.slot_id === "string" ? args.slot_id : "";
        const prospectId = typeof args.prospect_id === "string" ? args.prospect_id : "";
        return calendar.holdSlot(slotId, prospectId);
      }
      throw new Error(`Closer does not have tool ${name}.`);
    },
  });

  if (!result.toolRounds.some((round) => round.name === "list_open_slots")) {
    throw new Error(`Closer for ${prospect.id} did not list open slots.`);
  }
  const hold = result.toolRounds.find((round) => round.name === "hold_slot");
  const held = hold?.result as HoldPayload | undefined;
  if (!hold || !held?.ok || !held.slot_id || !held.starts_at || !held.ends_at || !held.label || !held.booking_id) {
    throw new Error(held?.message ?? `Closer for ${prospect.id} did not hold a slot.`);
  }

  const reply = parseBookingReply(result.json);
  if (reply.slotId !== held.slot_id || reply.startsAt !== held.starts_at || reply.timezoneLabel !== held.label) {
    throw new Error(`Booking reply for ${prospect.id} does not match the held slot.`);
  }

  return {
    booking: {
      bookingId: held.booking_id,
      slotId: held.slot_id,
      startsAt: held.starts_at,
      endsAt: held.ends_at,
      label: held.label,
      subject: reply.subject,
      body: reply.body,
    },
    tools: result.toolRounds.map((round) => ({ name: round.name, arguments: round.arguments })),
  };
}

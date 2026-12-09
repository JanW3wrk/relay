export interface Slot {
  id: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  label: string;
}

export interface HoldPayload {
  ok: boolean;
  message: string;
  booking_id?: string;
  slot_id?: string;
  starts_at?: string;
  ends_at?: string;
  label?: string;
  timezone?: string;
}

export interface CalendarProvider {
  readonly id: string;
  readonly label: string;
  listOpenSlots(timezone: string): Promise<Slot[]>;
  holdSlot(slotId: string, prospectId: string): Promise<HoldPayload>;
}

/** Fixed demo week. Tuesday 15 December 2026 is the earliest open slot. */
export const EARLIEST_SLOT: Slot = {
  id: "slot-2026-12-15-1000",
  startsAt: "2026-12-15T15:00:00.000Z",
  endsAt: "2026-12-15T15:30:00.000Z",
  timezone: "America/New_York",
  label: "Tue Dec 15, 10:00 AM ET",
};

export const DEMO_SLOTS: Slot[] = [
  EARLIEST_SLOT,
  {
    id: "slot-2026-12-15-1400",
    startsAt: "2026-12-15T19:00:00.000Z",
    endsAt: "2026-12-15T19:30:00.000Z",
    timezone: "America/New_York",
    label: "Tue Dec 15, 2:00 PM ET",
  },
  {
    id: "slot-2026-12-16-1100",
    startsAt: "2026-12-16T16:00:00.000Z",
    endsAt: "2026-12-16T16:30:00.000Z",
    timezone: "America/New_York",
    label: "Wed Dec 16, 11:00 AM ET",
  },
];

export class FixtureCalendar implements CalendarProvider {
  readonly id = "demo-calendar";
  readonly label = "Demo calendar";
  private readonly held = new Map<string, string>();

  constructor(private readonly slots: Slot[] = DEMO_SLOTS.map((slot) => ({ ...slot }))) {}

  async listOpenSlots(timezone: string): Promise<Slot[]> {
    const open = this.slots.filter((slot) => !this.held.has(slot.id));
    if (timezone === "America/New_York") return open.map((slot) => ({ ...slot }));
    return open.map((slot) => ({
      ...slot,
      label: `${slot.label} (calendar is America/New_York)`,
    }));
  }

  async holdSlot(slotId: string, prospectId: string): Promise<HoldPayload> {
    const slot = this.slots.find((item) => item.id === slotId);
    if (!slot) {
      return { ok: false, message: `No open slot with id ${slotId}.` };
    }
    const owner = this.held.get(slot.id);
    if (owner) {
      return { ok: false, message: `That slot is already held for ${owner}.` };
    }
    this.held.set(slot.id, prospectId);
    return {
      ok: true,
      message: `Held ${slot.label}.`,
      booking_id: `hold-${prospectId}-${slot.id}`,
      slot_id: slot.id,
      starts_at: slot.startsAt,
      ends_at: slot.endsAt,
      label: slot.label,
      timezone: slot.timezone,
    };
  }

  holds(): { slotId: string; prospectId: string }[] {
    return [...this.held.entries()].map(([slotId, prospectId]) => ({ slotId, prospectId }));
  }
}

const STUB_MESSAGE =
  "Google Calendar adapter is a stub. It does not read credentials and it does not create events.";

export function createGoogleCalendarStub(): CalendarProvider {
  return {
    id: "google-calendar",
    label: "Google Calendar",
    async listOpenSlots() {
      throw new Error(STUB_MESSAGE);
    },
    async holdSlot() {
      throw new Error(STUB_MESSAGE);
    },
  };
}

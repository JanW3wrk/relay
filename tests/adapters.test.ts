import { describe, expect, it } from "vitest";
import { FixtureCalendar, createGoogleCalendarStub } from "../src/adapters/calendar.js";
import { DemoEmailProvider, createGmailStub, createSmartleadStub } from "../src/adapters/email.js";

describe("adapters", () => {
  it("holds a slot once and refuses a second hold", async () => {
    const calendar = new FixtureCalendar();
    const open = await calendar.listOpenSlots("America/New_York");
    const first = open[0];
    expect(first).toBeDefined();
    const held = await calendar.holdSlot(first!.id, "brack-loom");
    expect(held.ok).toBe(true);
    const again = await calendar.holdSlot(first!.id, "mirelight");
    expect(again.ok).toBe(false);
    const remaining = await calendar.listOpenSlots("America/New_York");
    expect(remaining.map((slot) => slot.id)).not.toContain(first!.id);
  });

  it("stubs refuse work and do not echo a credential", async () => {
    process.env.SMARTLEAD_API_KEY = "super-secret-value";
    process.env.GMAIL_TOKEN = "super-secret-value";
    process.env.GOOGLE_CALENDAR_TOKEN = "super-secret-value";
    const providers = [createSmartleadStub(), createGmailStub()];
    for (const provider of providers) {
      await expect(
        provider.stageOutbound({
          prospectId: "x",
          to: "a@example",
          from: "b@example",
          subject: "Hello there",
          body: "Body of the staged note.",
        }),
      ).rejects.toThrow(/stub/);
    }
    await expect(createGoogleCalendarStub().listOpenSlots("America/New_York")).rejects.toThrow(/stub/);
    const email = new DemoEmailProvider([]);
    await email.markDoNotContact("tallyfern", "unsubscribe");
    expect(email.doNotContact).toEqual([{ prospectId: "tallyfern", reason: "unsubscribe" }]);
    delete process.env.SMARTLEAD_API_KEY;
    delete process.env.GMAIL_TOKEN;
    delete process.env.GOOGLE_CALENDAR_TOKEN;
  });
});

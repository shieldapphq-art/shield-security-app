import { describe, expect, it } from "vitest";
import { requestIncidentReport } from "./requestIncidentReport";

type Recorded = { table: string; values: any };

function fakeSupabase({ chat = { id: "chat-1" }, updateError = null } = {}) {
  const inserts: Recorded[] = [];
  const updates: Recorded[] = [];

  const client: any = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from(table: string) {
      return {
        update(values: any) {
          updates.push({ table, values });
          return { eq: async () => ({ error: table === "shifts" ? updateError : null }) };
        },
        insert(values: any) {
          inserts.push({ table, values });
          return Promise.resolve({ error: null });
        },
        select() {
          const chain: any = {
            eq: () => chain,
            maybeSingle: async () => ({ data: chat }),
          };
          return chain;
        },
      };
    },
  };

  return { client, inserts, updates };
}

describe("requestIncidentReport", () => {
  it("flags the shift so the booking screen shows it as awaiting a report", async () => {
    const { client, updates } = fakeSupabase();

    await requestIncidentReport(client, { shiftId: "shift-1", bookingId: "booking-1" });

    const shiftUpdate = updates.find(u => u.table === "shifts");
    expect(shiftUpdate?.values.incident_report_requested).toBe(true);
    expect(shiftUpdate?.values.incident_report_requested_by).toBe("user-1");
    expect(shiftUpdate?.values.incident_report_requested_at).toBeTruthy();
  });

  it("tells the guard in Mission Control using a singular shift_id", async () => {
    const { client, inserts } = fakeSupabase();

    await requestIncidentReport(client, {
      shiftId: "shift-1",
      bookingId: "booking-1",
      venueId: "venue-1",
    });

    const message = inserts.find(i => i.table === "group_chat_messages");
    expect(message).toBeDefined();
    expect(message?.values.metadata).toMatchObject({
      type: "incident_report_request",
      shift_id: "shift-1",
      venue_id: "venue-1",
    });
    // An array here would leave the request outstanding forever: the guard's app
    // matches a submitted report back to its request on shift_id.
    expect(message?.values.metadata.shift_ids).toBeUndefined();
  });

  it("still flags the shift when the booking has no Mission Control chat", async () => {
    const { client, inserts, updates } = fakeSupabase({ chat: null as any });

    await requestIncidentReport(client, { shiftId: "shift-1", bookingId: "booking-1" });

    expect(updates.some(u => u.table === "shifts")).toBe(true);
    expect(inserts).toHaveLength(0);
  });

  it("skips the chat lookup for a shift with no booking", async () => {
    const { client, inserts } = fakeSupabase();

    await requestIncidentReport(client, { shiftId: "shift-1", bookingId: null });

    expect(inserts).toHaveLength(0);
  });

  it("surfaces a failed update rather than claiming the request was sent", async () => {
    const { client, inserts } = fakeSupabase({ updateError: { message: "denied" } as any });

    await expect(
      requestIncidentReport(client, { shiftId: "shift-1", bookingId: "booking-1" }),
    ).rejects.toBeTruthy();
    expect(inserts).toHaveLength(0);
  });
});

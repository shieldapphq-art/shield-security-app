import { describe, expect, it } from "vitest";
import {
  excludeBookingsGuardHolds,
  bookingDayHoldKey,
  groupOpenShifts,
  isActiveUrgentCover,
  isClaimableOnMarketplace,
  isShiftInProgress,
  remainingMinutes,
} from "./marketplace";

const now = new Date("2026-07-26T19:40:00.000Z").getTime();

describe("marketplace", () => {
  it("hides in-progress shifts that are not urgent cover", () => {
    expect(
      isClaimableOnMarketplace(
        {
          status: "pending",
          personnel_id: null,
          scheduled_start: "2026-07-26T18:00:00.000Z",
          scheduled_end: "2026-07-26T20:00:00.000Z",
        },
        { nowMs: now },
      ),
    ).toBe(false);
  });

  it("shows future unassigned pending shifts", () => {
    expect(
      isClaimableOnMarketplace(
        {
          status: "pending",
          personnel_id: null,
          scheduled_start: "2026-07-27T18:00:00.000Z",
          scheduled_end: "2026-07-27T20:00:00.000Z",
        },
        { nowMs: now },
      ),
    ).toBe(true);
  });

  it("shows active urgent cover during an in-progress window", () => {
    expect(
      isActiveUrgentCover(
        {
          status: "pending",
          personnel_id: null,
          scheduled_start: "2026-07-26T18:00:00.000Z",
          scheduled_end: "2026-07-26T20:00:00.000Z",
          is_urgent: true,
          dispatcher_status: "searching",
          cover_search_wave: 1,
        },
        now,
      ),
    ).toBe(true);

    expect(
      isClaimableOnMarketplace(
        {
          status: "pending",
          personnel_id: null,
          scheduled_start: "2026-07-26T18:00:00.000Z",
          scheduled_end: "2026-07-26T20:00:00.000Z",
          is_urgent: true,
          dispatcher_status: "searching",
          cover_search_wave: 1,
        },
        { nowMs: now },
      ),
    ).toBe(true);
  });

  it("hides cancelled bookings and cancelled shifts", () => {
    expect(
      isClaimableOnMarketplace(
        {
          status: "cancelled",
          personnel_id: null,
          scheduled_start: "2026-07-27T18:00:00.000Z",
          scheduled_end: "2026-07-27T20:00:00.000Z",
        },
        { nowMs: now },
      ),
    ).toBe(false);

    expect(
      isClaimableOnMarketplace(
        {
          status: "pending",
          personnel_id: null,
          scheduled_start: "2026-07-27T18:00:00.000Z",
          scheduled_end: "2026-07-27T20:00:00.000Z",
        },
        { bookingStatus: "cancelled", nowMs: now },
      ),
    ).toBe(false);
  });

  it("detects in-progress window", () => {
    expect(
      isShiftInProgress(
        {
          scheduled_start: "2026-07-26T18:00:00.000Z",
          scheduled_end: "2026-07-26T20:00:00.000Z",
        },
        now,
      ),
    ).toBe(true);
    expect(remainingMinutes("2026-07-26T20:00:00.000Z", now)).toBe(20);
  });
});

describe("groupOpenShifts", () => {
  const slot = (id: string, over: Partial<Record<string, string>> = {}) => ({
    id,
    booking_id: "booking-1",
    role: "Door Supervisor",
    scheduled_start: "2026-07-27T18:00:00.000Z",
    scheduled_end: "2026-07-27T23:00:00.000Z",
    ...over,
  });

  it("collapses a booking's identical slots into one listing", () => {
    const grouped = groupOpenShifts([slot("a"), slot("b"), slot("c")]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].positions).toBe(3);
    expect(grouped[0].shift_ids).toEqual(["a", "b", "c"]);
    expect(grouped[0].id).toBe("a");
  });

  it("keeps different roles on the same booking separate", () => {
    const grouped = groupOpenShifts([
      slot("a"),
      slot("b", { role: "Close Protection" }),
    ]);

    expect(grouped).toHaveLength(2);
    expect(grouped.map((g) => g.positions)).toEqual([1, 1]);
  });

  it("keeps a day and a night shift for the same role separate", () => {
    const grouped = groupOpenShifts([
      slot("a"),
      slot("b", {
        scheduled_start: "2026-07-28T06:00:00.000Z",
        scheduled_end: "2026-07-28T14:00:00.000Z",
      }),
    ]);

    expect(grouped).toHaveLength(2);
  });

  it("keeps separate bookings separate", () => {
    const grouped = groupOpenShifts([slot("a"), slot("b", { booking_id: "booking-2" })]);

    expect(grouped).toHaveLength(2);
  });
});

describe("excludeBookingsGuardHolds", () => {
  it("drops remaining slots on the same booking day only", () => {
    const friday = "2026-03-06T18:00:00.000Z";
    const saturday = "2026-03-07T18:00:00.000Z";
    const open = [
      { id: "a", booking_id: "booking-1", scheduled_start: friday },
      { id: "b", booking_id: "booking-1", scheduled_start: friday },
      { id: "c", booking_id: "booking-1", scheduled_start: saturday },
      { id: "d", booking_id: "booking-2", scheduled_start: friday },
    ];

    expect(
      excludeBookingsGuardHolds(open, [
        bookingDayHoldKey("booking-1", friday),
      ]),
    ).toEqual([
      { id: "c", booking_id: "booking-1", scheduled_start: saturday },
      { id: "d", booking_id: "booking-2", scheduled_start: friday },
    ]);
  });

  it("leaves the feed untouched when the guard holds nothing", () => {
    const open = [
      {
        id: "a",
        booking_id: "booking-1",
        scheduled_start: "2026-03-06T18:00:00.000Z",
      },
    ];

    expect(excludeBookingsGuardHolds(open, new Set<string>())).toEqual(open);
  });
});

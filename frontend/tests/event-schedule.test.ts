import { describe, expect, it } from "vitest";
import { fromWib, toWib } from "../src/lib/admin-event-settings";
import { formatEventDay, formatEventHours, formatEventStamp, formatMeeting } from "../src/lib/event-schedule";

describe("event schedule formatting (WIB)", () => {
  it("round-trips admin inputs through the +07:00 offset", () => {
    const iso = fromWib("2026-12-12", "15:00");
    expect(iso).toBe("2026-12-12T15:00:00+07:00");
    expect(toWib(new Date(iso ?? "").toISOString())).toEqual({ date: "2026-12-12", time: "15:00" });
    expect(fromWib("2026-12-12", "")).toBeNull();
    expect(toWib(null)).toEqual({ date: "", time: "" });
  });

  it("formats the public labels in Jakarta time regardless of the runtime zone", () => {
    const schedule = { startsAt: "2026-12-12T08:00:00.000Z", endsAt: "2026-12-12T14:00:00.000Z", venue: null, venueAddress: null, venueMapsUrl: null, technicalMeetingAt: null, confirmed: false };
    expect(formatEventDay(schedule.startsAt)).toBe("Sabtu, 12 Desember 2026");
    expect(formatEventHours(schedule)).toBe("15.00–21.00 WIB");
    expect(formatEventHours({ ...schedule, startsAt: null })).toBe("TBA");
    expect(formatMeeting({ ...schedule, technicalMeetingAt: "2026-12-11T12:00:00.000Z" })).toBe("Jumat, 11 Desember 2026 · 19.00 WIB");
    expect(formatMeeting(schedule)).toBe("TBA");
    expect(formatEventStamp("2026-12-11T18:30:00.000Z")).toBe("12.12.2026");
  });
});

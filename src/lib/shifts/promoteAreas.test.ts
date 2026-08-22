import { describe, expect, it } from "vitest";
import { guardPromoteReach, parsePromoteAreas } from "./promoteAreas";

describe("parsePromoteAreas", () => {
  it("parses valid rows", () => {
    expect(
      parsePromoteAreas([{ label: "Oxford", latitude: 51.75, longitude: -1.25 }]),
    ).toEqual([{ label: "Oxford", latitude: 51.75, longitude: -1.25 }]);
  });

  it("ignores invalid rows", () => {
    expect(parsePromoteAreas([{ label: "", latitude: 1, longitude: 2 }, null])).toEqual([]);
  });
});

describe("guardPromoteReach", () => {
  const oxford = { label: "Oxford", latitude: 51.752, longitude: -1.2577 };
  // Guard in central Oxford
  const guardLat = 51.752;
  const guardLng = -1.2577;

  it("matches guard near a promote area when site is far away", () => {
    // Rural site ~30mi from Oxford
    const siteLat = 51.9;
    const siteLng = -1.6;
    const match = guardPromoteReach(
      guardLat,
      guardLng,
      15,
      15,
      siteLat,
      siteLng,
      [oxford],
    );
    expect(match.inRange).toBe(true);
    expect(match.matchedFrom).toBe("promote");
    expect(match.matchedLabel).toBe("Oxford");
  });

  it("does not match when guard is far from both site and promote areas", () => {
    const match = guardPromoteReach(
      53.48,
      -2.24,
      10,
      15,
      51.9,
      -1.6,
      [oxford],
    );
    expect(match.inRange).toBe(false);
  });
});

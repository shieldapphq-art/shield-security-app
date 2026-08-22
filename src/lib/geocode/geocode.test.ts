import { describe, expect, it } from "vitest";
import {
  filterByCountry,
  isCoarseFeatureType,
  rankResults,
  type GeocodeResult,
} from "./searchbox";
import { extractUkPostcode, looksLikeUkPostcode } from "./ukPostcode";
import { AREA_GEOCODE_TYPES, sanitiseTypes } from "./params";

describe("sanitiseTypes", () => {
  it("allows town/city types for promote-area search", () => {
    expect(sanitiseTypes(AREA_GEOCODE_TYPES)).toBe("place,locality,district");
  });

  it("drops unknown types", () => {
    expect(sanitiseTypes("place,evil,street")).toBe("place,street");
  });
});

function result(over: Partial<GeocodeResult> = {}): GeocodeResult {
  return {
    id: "id",
    mapbox_id: "mid",
    place_name: "Somewhere",
    center: [0, 0],
    address_line1: "",
    city: "",
    postcode: "",
    place_type: "poi",
    country_code: "gb",
    country_name: "United Kingdom",
    poi_category: [],
    ...over,
  };
}

describe("rankResults", () => {
  it("puts a categorised venue above a holiday let named after it", () => {
    // The regression that made the picker unusable: Mapbox ranked lettings
    // above the venue because their names repeat the landmark.
    const letting = result({
      id: "letting",
      place_name: "Apartment close to Alexander Stadium",
      poi_category: [],
    });
    const stadium = result({
      id: "stadium",
      place_name: "Alexander Stadium",
      poi_category: ["sports", "stadium"],
    });

    expect(rankResults([letting, stadium]).map((r) => r.id)).toEqual([
      "stadium",
      "letting",
    ]);
  });

  it("keeps areas below precise points", () => {
    const area = result({ id: "area", place_type: "postcode" });
    const uncategorisedPoi = result({ id: "poi", place_type: "poi" });
    const street = result({ id: "street", place_type: "street" });

    expect(rankResults([area, uncategorisedPoi, street]).map((r) => r.id)).toEqual([
      "street",
      "poi",
      "area",
    ]);
  });

  it("prefers a result in the city the user typed", () => {
    const hampshire = result({
      id: "hampshire",
      place_name: "Horse Trials & Country Fair",
      city: "Hook",
      poi_category: ["event"],
    });
    const birmingham = result({
      id: "birmingham",
      place_name: "Horsefair",
      place_type: "street",
      city: "Birmingham",
    });

    const ranked = rankResults(
      [hampshire, birmingham],
      "16-18 Horse Fair, Birmingham",
    );
    expect(ranked[0].id).toBe("birmingham");
  });

  it("does not promote an area just because its city was typed", () => {
    const area = result({ id: "area", place_type: "place", city: "Birmingham" });
    const point = result({ id: "point", place_type: "address", city: "Leeds" });

    expect(rankResults([area, point], "Birmingham")[0].id).toBe("point");
  });

  it("preserves Mapbox order within a tier", () => {
    const a = result({ id: "a", poi_category: ["bar"] });
    const b = result({ id: "b", poi_category: ["bar"] });

    expect(rankResults([a, b]).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("filterByCountry", () => {
  it("drops territories Mapbox counts as gb", () => {
    const uk = result({ id: "uk", country_code: "gb" });
    const bermuda = result({ id: "bm", country_code: "bm" });

    expect(filterByCountry([uk, bermuda], "gb").map((r) => r.id)).toEqual(["uk"]);
  });

  it("keeps results whose country is unknown", () => {
    const unknown = result({ id: "unknown", country_code: "" });
    expect(filterByCountry([unknown], "gb")).toHaveLength(1);
  });

  it("passes everything through when no country is requested", () => {
    const results = [result({ country_code: "de" }), result({ country_code: "us" })];
    expect(filterByCountry(results, "")).toHaveLength(2);
  });

  it("supports multiple countries", () => {
    const results = [
      result({ id: "gb", country_code: "gb" }),
      result({ id: "lu", country_code: "lu" }),
      result({ id: "us", country_code: "us" }),
    ];
    expect(filterByCountry(results, "gb,lu").map((r) => r.id)).toEqual(["gb", "lu"]);
  });
});

describe("isCoarseFeatureType", () => {
  it("treats streets and addresses as precise", () => {
    expect(isCoarseFeatureType("address")).toBe(false);
    expect(isCoarseFeatureType("street")).toBe(false);
    expect(isCoarseFeatureType("poi")).toBe(false);
  });

  it("treats areas as coarse", () => {
    for (const t of ["postcode", "place", "locality", "district", "region"]) {
      expect(isCoarseFeatureType(t)).toBe(true);
    }
  });
});

describe("UK postcodes", () => {
  it("recognises full postcodes with and without a space", () => {
    expect(looksLikeUkPostcode("B42 2LR")).toBe(true);
    expect(looksLikeUkPostcode("b422lr")).toBe(true);
    expect(looksLikeUkPostcode("SW1A 1AA")).toBe(true);
  });

  it("recognises an outward code on its own", () => {
    expect(looksLikeUkPostcode("B42")).toBe(true);
  });

  it("does not treat a full address as a bare postcode", () => {
    expect(looksLikeUkPostcode("Walsall Road, Birmingham, B42 2LR")).toBe(false);
  });

  it("extracts a postcode from a typed address", () => {
    expect(extractUkPostcode("Walsall Road, Birmingham, B42 2LR")).toBe("B42 2LR");
    expect(extractUkPostcode("walsall road birmingham b422lr")).toBe("B422LR");
  });

  it("returns null when there is no postcode", () => {
    expect(extractUkPostcode("Alexander Stadium, Birmingham")).toBeNull();
  });
});

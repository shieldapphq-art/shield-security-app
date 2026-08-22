import { NextRequest, NextResponse } from "next/server";
import { mapboxToken, searchBoxRetrieve } from "@/lib/geocode/searchbox";

/**
 * Resolves one autocomplete suggestion to coordinates.
 *
 * Called when the user commits to a choice, not while they type. The session
 * token must match the one used for /api/geocode/suggest, otherwise Mapbox
 * treats this as a standalone lookup and bills it as a new session.
 *
 * Query params:
 * - id: mapbox_id from a suggest result (required)
 * - session: the session token used for that suggest call (required)
 */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  const session = request.nextUrl.searchParams.get("session")?.trim() ?? "";

  if (!id) {
    return NextResponse.json({ error: "Missing id." }, { status: 400 });
  }
  if (!session) {
    return NextResponse.json({ error: "Missing session." }, { status: 400 });
  }

  const token = mapboxToken();
  if (!token) {
    return NextResponse.json(
      { error: "Geocoding is not configured." },
      { status: 503 },
    );
  }

  try {
    const result = await searchBoxRetrieve(id, session, token);
    if (!result || !result.center) {
      return NextResponse.json(
        { error: "That place could not be resolved to a location." },
        { status: 404 },
      );
    }
    return NextResponse.json({ result });
  } catch {
    return NextResponse.json(
      { error: "Address lookup failed. Try again in a moment." },
      { status: 502 },
    );
  }
}

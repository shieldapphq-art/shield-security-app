import { NextRequest, NextResponse } from "next/server";
import {
  getServiceSupabase,
  requireAdminUser,
} from "@/lib/auth/requireAdmin";
import {
  ACCOUNT_REVIEW_STATUSES,
  type AccountReviewStatus,
  type AccountReviewType,
} from "@/lib/accountReview";

const TYPES: AccountReviewType[] = ["agency", "venue", "personnel"];

type IdentityDoc = {
  id: string;
  document_type: string;
  title: string | null;
  file_url: string;
  file_name: string | null;
  created_at: string | null;
};

function isType(v: unknown): v is AccountReviewType {
  return typeof v === "string" && TYPES.includes(v as AccountReviewType);
}

function isStatus(v: unknown): v is AccountReviewStatus {
  return typeof v === "string" && ACCOUNT_REVIEW_STATUSES.includes(v as AccountReviewStatus);
}

async function attachIdentityDocs<T extends { user_id?: string | null }>(
  admin: ReturnType<typeof getServiceSupabase>,
  rows: T[],
): Promise<Array<T & { identity_docs: IdentityDoc[] }>> {
  const userIds = [
    ...new Set(rows.map((r) => r.user_id).filter(Boolean) as string[]),
  ];
  if (userIds.length === 0) {
    return rows.map((r) => ({ ...r, identity_docs: [] as IdentityDoc[] }));
  }

  const { data: docs } = await admin
    .from("user_documents")
    .select("id, user_id, document_type, title, file_url, file_name, created_at")
    .in("user_id", userIds)
    .in("document_type", ["passport", "driving_license"])
    .order("created_at", { ascending: false });

  const byUser = new Map<string, IdentityDoc[]>();
  for (const d of docs ?? []) {
    const uid = d.user_id as string;
    const list = byUser.get(uid) ?? [];
    list.push({
      id: d.id,
      document_type: d.document_type,
      title: d.title,
      file_url: d.file_url,
      file_name: d.file_name,
      created_at: d.created_at,
    });
    byUser.set(uid, list);
  }

  return rows.map((r) => ({
    ...r,
    identity_docs: r.user_id ? byUser.get(r.user_id) ?? [] : [],
  }));
}

/** Attach the registering person's profile name (and email fallback) for KYC. */
async function attachContactPerson<
  T extends { user_id?: string | null; email?: string | null },
>(
  admin: ReturnType<typeof getServiceSupabase>,
  rows: T[],
): Promise<Array<T & { contact_name: string | null; contact_email: string | null }>> {
  const userIds = [
    ...new Set(rows.map((r) => r.user_id).filter(Boolean) as string[]),
  ];
  if (userIds.length === 0) {
    return rows.map((r) => ({
      ...r,
      contact_name: null,
      contact_email: r.email ?? null,
    }));
  }

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, user_id, email, display_name")
    .or(
      [
        ...userIds.map((id) => `id.eq.${id}`),
        ...userIds.map((id) => `user_id.eq.${id}`),
      ].join(","),
    );

  const nameById = new Map<string, string | null>();
  const emailById = new Map<string, string | null>();
  for (const p of profiles ?? []) {
    const name = (p.display_name as string | null)?.trim() || null;
    const email = (p.email as string | null) || null;
    if (p.id) {
      nameById.set(p.id, name);
      emailById.set(p.id, email);
    }
    if (p.user_id) {
      nameById.set(p.user_id, name);
      emailById.set(p.user_id, email);
    }
  }

  return rows.map((r) => {
    const uid = r.user_id ?? null;
    return {
      ...r,
      contact_name: uid ? nameById.get(uid) ?? null : null,
      contact_email: (uid ? emailById.get(uid) : null) || r.email || null,
    };
  });
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const typeParam = request.nextUrl.searchParams.get("type");
  const statusParam = request.nextUrl.searchParams.get("status");
  if (!isType(typeParam)) {
    return NextResponse.json(
      { error: "type must be agency|venue|personnel" },
      { status: 400 },
    );
  }

  const admin = getServiceSupabase();

  if (typeParam === "agency") {
    let q = admin
      .from("agencies")
      .select(
        "id, user_id, name, registration_number, email, phone, city, postcode, address_line1, is_verified, is_active, review_status, review_notes, reviewed_at, created_at, total_staff",
      )
      .order("created_at", { ascending: false });
    if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
      q = q.eq("review_status", statusParam);
    }
    const { data, error } = await q;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const withDocs = await attachIdentityDocs(admin, data ?? []);
    return NextResponse.json(await attachContactPerson(admin, withDocs));
  }

  if (typeParam === "venue") {
    const venueSelectFull =
      "id, user_id, name, type, email, phone, city, postcode, address_line1, companies_house_number, is_active, review_status, review_notes, reviewed_at, created_at, capacity";
    const venueSelectSafe =
      "id, user_id, name, type, email, phone, city, postcode, address_line1, is_active, review_status, review_notes, reviewed_at, created_at, capacity";

    let q = admin
      .from("venues")
      .select(venueSelectFull)
      .order("created_at", { ascending: false });
    if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
      q = q.eq("review_status", statusParam);
    }
    let { data, error } = await q;
    if (error && /companies_house_number/i.test(error.message)) {
      let retry = admin
        .from("venues")
        .select(venueSelectSafe)
        .order("created_at", { ascending: false });
      if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
        retry = retry.eq("review_status", statusParam);
      }
      // Narrower select on purpose — cast back to the full-select shape.
      ({ data, error } = (await retry) as unknown as Awaited<typeof q>);
    }
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const withDocs = await attachIdentityDocs(admin, data ?? []);
    return NextResponse.json(await attachContactPerson(admin, withDocs));
  }

  // personnel
  const personnelSelectFull =
    "id, user_id, display_name, city, postcode, phone, sia_license_number, sia_expiry_date, sia_verified, dbs_verified, right_to_work_verified, verification_status, intro_video_status, is_active, review_status, review_notes, reviewed_at, created_at, shield_score";
  const personnelSelectSafe =
    "id, user_id, display_name, city, postcode, phone, sia_license_number, sia_expiry_date, sia_verified, dbs_verified, right_to_work_verified, intro_video_status, is_active, review_status, review_notes, reviewed_at, created_at, shield_score";

  let q = admin
    .from("personnel")
    .select(personnelSelectFull)
    .order("created_at", { ascending: false });
  if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
    q = q.eq("review_status", statusParam);
  }
  let { data: personnel, error } = await q;
  if (error && /verification_status/i.test(error.message)) {
    let retry = admin
      .from("personnel")
      .select(personnelSelectSafe)
      .order("created_at", { ascending: false });
    if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
      retry = retry.eq("review_status", statusParam);
    }
    // Narrower select on purpose — cast back to the full-select shape.
    ({ data: personnel, error } = (await retry) as unknown as Awaited<typeof q>);
  }
  // Some DBs also lack intro_video_status / phone — peel those off if needed.
  if (error && /(intro_video_status|phone)/i.test(error.message)) {
    let retry = admin
      .from("personnel")
      .select(
        "id, user_id, display_name, city, postcode, sia_license_number, sia_expiry_date, sia_verified, dbs_verified, right_to_work_verified, is_active, review_status, review_notes, reviewed_at, created_at, shield_score",
      )
      .order("created_at", { ascending: false });
    if (statusParam && statusParam !== "all" && isStatus(statusParam)) {
      retry = retry.eq("review_status", statusParam);
    }
    // Narrower select on purpose — cast back to the full-select shape.
    ({ data: personnel, error } = (await retry) as unknown as Awaited<typeof q>);
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const userIds = (personnel ?? [])
    .map((p) => p.user_id as string | null)
    .filter(Boolean) as string[];

  let emailByUserId = new Map<string, string | null>();
  if (userIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, user_id, email, avatar_url, display_name")
      .or(
        [
          ...userIds.map((id) => `id.eq.${id}`),
          ...userIds.map((id) => `user_id.eq.${id}`),
        ].join(","),
      );
    for (const p of profiles ?? []) {
      if (p.id) emailByUserId.set(p.id, p.email);
      if (p.user_id) emailByUserId.set(p.user_id, p.email);
    }
  }

  const enriched = (personnel ?? []).map((p) => ({
    ...p,
    email: emailByUserId.get(p.user_id as string) ?? null,
  }));

  return NextResponse.json(await attachIdentityDocs(admin, enriched));
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request);
  if (auth.error || !auth.user) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = (await request.json()) as {
    type?: string;
    id?: string;
    action?: string;
    notes?: string;
  };

  if (!isType(body.type) || !body.id || typeof body.id !== "string") {
    return NextResponse.json({ error: "type and id are required" }, { status: 400 });
  }

  const action = body.action;
  if (action !== "approve" && action !== "reject" && action !== "flag") {
    return NextResponse.json(
      { error: "action must be approve|reject|flag" },
      { status: 400 },
    );
  }

  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if ((action === "reject" || action === "flag") && !notes) {
    return NextResponse.json(
      { error: "notes are required when rejecting or flagging" },
      { status: 400 },
    );
  }

  const review_status: AccountReviewStatus =
    action === "approve" ? "approved" : action === "reject" ? "rejected" : "flagged";

  const table =
    body.type === "agency" ? "agencies" : body.type === "venue" ? "venues" : "personnel";

  const admin = getServiceSupabase();
  const { error } = await admin
    .from(table)
    .update({
      review_status,
      review_notes: notes || null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: auth.user.id,
      ...(body.type === "agency" && action === "approve" ? { is_verified: true } : {}),
      ...(body.type === "agency" && action === "reject" ? { is_verified: false } : {}),
    })
    .eq("id", body.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, review_status });
}

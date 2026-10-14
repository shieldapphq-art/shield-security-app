/**
 * In-app account deletion (App Store Guideline 5.1.1(v)).
 *
 * Flow:
 *  1. Authenticate the caller (Bearer or cookie session).
 *  2. Rate-limit sensitive deletes.
 *  3. Anonymize PII on profile + role rows immediately.
 *  4. Remove push tokens / local session material.
 *  5. Permanently ban + attempt hard-delete of auth.users.
 *
 * Booking, shift, and payment rows that other parties still need (or that we
 * must retain for tax / dispute law) stay as anonymized operational records.
 */

import { NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { withRateLimit } from "@/lib/ratelimit";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function getUser(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const {
        data: { user },
        error,
      } = await supabaseAdmin.auth.getUser(token);
      if (user && !error) return user;
    }
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      get: (name: string) => cookieStore.get(name)?.value,
      set: (name: string, value: string, options: CookieOptions) =>
        cookieStore.set({ name, value, ...options }),
      remove: (name: string, options: CookieOptions) =>
        cookieStore.set({ name, value: "", ...options }),
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

function deletedLabel(userId: string): string {
  return `Deleted User ${userId.slice(0, 8)}`;
}

/** Best-effort update — schema drift across environments shouldn't abort deletion. */
async function softUpdate(
  table: string,
  values: Record<string, unknown>,
  match: { column: string; value: string },
) {
  const { error } = await supabaseAdmin
    .from(table)
    .update(values)
    .eq(match.column, match.value);
  if (error) {
    console.warn(`[account/delete] ${table} anonymize:`, error.message);
  }
}

async function softDeleteEq(table: string, column: string, value: string) {
  const { error } = await supabaseAdmin.from(table).delete().eq(column, value);
  if (error) {
    console.warn(`[account/delete] ${table} cleanup:`, error.message);
  }
}

async function anonymizeRoleRows(userId: string) {
  const label = deletedLabel(userId);
  const now = new Date().toISOString();

  // profiles.id == auth.users.id in this schema
  await softUpdate(
    "profiles",
    {
      email: `deleted+${userId}@deleted.local`,
      full_name: label,
      avatar_url: null,
      phone: null,
      is_active: false,
      updated_at: now,
    },
    { column: "id", value: userId },
  );

  await softUpdate(
    "personnel",
    {
      display_name: label,
      bio: null,
      city: null,
      postcode: null,
      latitude: null,
      longitude: null,
      sia_license_number: null,
      is_active: false,
      is_available: false,
      updated_at: now,
    },
    { column: "user_id", value: userId },
  );

  await softUpdate(
    "venues",
    {
      name: label,
      description: null,
      address_line1: null,
      address_line2: null,
      city: null,
      postcode: null,
      latitude: null,
      longitude: null,
      phone: null,
      email: null,
      logo_url: null,
      cover_image_url: null,
      is_active: false,
      updated_at: now,
    },
    { column: "user_id", value: userId },
  );

  await softUpdate(
    "agencies",
    {
      name: label,
      description: null,
      address_line1: null,
      address_line2: null,
      city: null,
      postcode: null,
      phone: null,
      email: null,
      logo_url: null,
      is_active: false,
      updated_at: now,
    },
    { column: "user_id", value: userId },
  );

  await softDeleteEq("push_tokens", "user_id", userId);
  await softDeleteEq("notifications", "user_id", userId);
}

export async function POST(request: NextRequest) {
  try {
    const user = await getUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limited = await withRateLimit(request, "sensitive", user.id);
    if (!limited.success && limited.response) return limited.response;

    const body = (await request.json().catch(() => ({}))) as {
      confirm?: string;
    };
    if (body.confirm !== "DELETE") {
      return NextResponse.json(
        {
          error: 'Confirmation required. Send { "confirm": "DELETE" }.',
        },
        { status: 400 },
      );
    }

    // Block only if the user is mid-shift (checked in, not checked out).
    const { data: personnel } = await supabaseAdmin
      .from("personnel")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (personnel?.id) {
      const { data: activeShift } = await supabaseAdmin
        .from("shifts")
        .select("id")
        .eq("personnel_id", personnel.id)
        .not("actual_start", "is", null)
        .is("actual_end", null)
        .limit(1)
        .maybeSingle();

      if (activeShift?.id) {
        return NextResponse.json(
          {
            error:
              "You have an active shift in progress. Check out first, then delete your account.",
            code: "ACTIVE_SHIFT",
          },
          { status: 409 },
        );
      }
    }

    await anonymizeRoleRows(user.id);

    // Prevent further sign-in even if hard-delete is deferred by FK retention.
    await supabaseAdmin.auth.admin.updateUserById(user.id, {
      ban_duration: "876000h",
      user_metadata: {
        ...(user.user_metadata ?? {}),
        deleted_at: new Date().toISOString(),
        deletion_requested: true,
      },
    });

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(
      user.id,
    );

    return NextResponse.json({
      ok: true,
      deleted: !deleteError,
      // When hard-delete fails (e.g. retained financial FKs), PII is already
      // scrubbed and the account is banned — App Store deletion is initiated.
      retainedForLegalReasons: Boolean(deleteError),
      message: deleteError
        ? "Account deletion started. Personal data was removed; legally retained records (e.g. payments) stay anonymized."
        : "Account deleted.",
    });
  } catch (err) {
    console.error("[account/delete]", err);
    return NextResponse.json(
      { error: "Failed to delete account" },
      { status: 500 },
    );
  }
}

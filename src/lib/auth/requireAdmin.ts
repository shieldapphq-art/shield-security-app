import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { NextRequest } from "next/server";
import { isAdmin as roleOrEmailIsAdmin } from "@/lib/auth/isAdmin";
import type { AccountReviewType } from "@/lib/accountReview";
import {
  accountNotApprovedError,
  isAccountApproved,
} from "@/lib/accountReview";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export function getServiceSupabase() {
  return createClient(supabaseUrl, supabaseServiceKey);
}

export async function getRequestAuthUser(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const admin = getServiceSupabase();
    const {
      data: { user },
      error,
    } = await admin.auth.getUser(token);
    if (user && !error) return user;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll().map((c) => ({ name: c.name, value: c.value }));
      },
      setAll() {},
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** Admin if profiles.role === 'admin' OR email is in ADMIN_EMAILS. */
export async function requireAdminUser(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) return { user: null, error: "Not authenticated" as const, status: 401 as const };

  const admin = getServiceSupabase();
  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .maybeSingle();

  if (!roleOrEmailIsAdmin(profile?.role, user.email)) {
    return { user: null, error: "Not authorized" as const, status: 403 as const };
  }

  return { user, error: null, status: 200 as const };
}

const TABLE_BY_TYPE: Record<AccountReviewType, string> = {
  agency: "agencies",
  venue: "venues",
  personnel: "personnel",
};

export async function fetchAccountReview(
  type: AccountReviewType,
  id: string,
): Promise<{ review_status: string | null; review_notes: string | null } | null> {
  const admin = getServiceSupabase();
  const { data } = await admin
    .from(TABLE_BY_TYPE[type])
    .select("review_status, review_notes")
    .eq("id", id)
    .maybeSingle();
  return data as { review_status: string | null; review_notes: string | null } | null;
}

/** Returns a NextResponse-shaped payload if blocked, else null. */
export async function assertAccountApproved(
  type: AccountReviewType,
  id: string | null | undefined,
): Promise<ReturnType<typeof accountNotApprovedError> | null> {
  if (!id) return accountNotApprovedError("pending");
  const row = await fetchAccountReview(type, id);
  if (!row || !isAccountApproved(row.review_status)) {
    return accountNotApprovedError(row?.review_status, row?.review_notes);
  }
  return null;
}

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getProfileRole, getRoleDashboardPath } from "@/lib/auth";
import { guestPreviewRole } from "@/lib/auth/dashboardAccess";
import { VenueSidebar, VenueMobileNav } from "@/components/venue/VenueSidebar";
import { OnboardingTour, VENUE_TOUR } from "@/components/onboarding/OnboardingTour";
import { VoiceRoomProvider } from "@/contexts/VoiceRoomContext";
import { VoiceRoomBar } from "@/components/mission-control/VoiceRoomBar";
import { AccountReviewGate } from "@/components/admin/AccountReviewGate";
import { isAccountApproved } from "@/lib/accountReview";
async function getVenueDetails(supabase: any, userId: string) {
  // Resolve profile ID reliably
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError) {
    console.error("[VenueLayout] Profile lookup by user_id failed:", profileError.message);
  }

  let profileId = profile?.id ?? null;

  if (!profile) {
    // Fallback: some rows use id = auth user id
    const { data: profileById, error: profileByIdError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .single();
    if (profileByIdError) {
      console.error("[VenueLayout] Profile fallback lookup failed:", profileByIdError.message);
    }

    if (!profileById) return null;
    profileId = profileById.id;
  }

  if (!profileId) return null;

  // Get venue details — schema uses user_id (not owner_id)
  const { data: venue, error: venueError } = await supabase
    .from("venues")
    .select("id, name, type, is_active, review_status, review_notes")
    .eq("user_id", profileId)
    .single();
  if (venueError) {
    console.error("[VenueLayout] Venue lookup failed:", venueError.message);
  }

  return venue;
}

export default async function VenueDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const cookieStore = await cookies();
  const guestRole = guestPreviewRole(
    cookieStore.get("shield_guest_role")?.value,
    Boolean(user),
  );

  const role = user ? await getProfileRole(supabase, user.id) : null;

  if (!user) {
    if (guestRole !== "venue") redirect("/signup");
  } else if (role !== "venue") {
    // No "role is null so let them in" escape hatch, and no honouring the guest
    // cookie for a signed-in user: both let any account open this dashboard.
    redirect(role ? getRoleDashboardPath(role) : "/dashboard");
  }

  // Get venue details for sidebar
  const venue = user ? await getVenueDetails(supabase, user.id) : null;
  const blocked = Boolean(user && venue && !isAccountApproved(venue.review_status));

  return (
    <VoiceRoomProvider>
      <div className="relative min-h-screen">
        {/* Background */}
        <div className="fixed inset-0 -z-10">
          <div className="gradient-bg absolute inset-0" />
          <div className="mesh-gradient absolute inset-0 opacity-50" />
          <div className="grid-pattern absolute inset-0 opacity-20" />
        </div>

        {/* Sidebar (desktop) */}
        <VenueSidebar 
          venueName={venue?.name} 
          isVerified={venue?.is_active ?? false} 
        />

        {/* Main content */}
        <main className="lg:pl-64">
          <div className="min-h-screen pb-20 lg:pb-0">
            {blocked ? (
              <AccountReviewGate
                status={venue?.review_status}
                notes={venue?.review_notes}
                roleLabel="Venue account"
                allowedHref="/verification"
                allowedLabel="Upload documents"
              />
            ) : (
              children
            )}
          </div>
        </main>

        {/* Mobile bottom navigation */}
        <VenueMobileNav />

        {/* First-run guided tour */}
        {!blocked && <OnboardingTour steps={VENUE_TOUR} tourId="venue-v1" />}

        {/* Persistent voice-room controls */}
        <VoiceRoomBar />
      </div>
    </VoiceRoomProvider>
  );
}

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getProfileRole, getRoleDashboardPath } from "@/lib/auth";
import { guestPreviewRole } from "@/lib/auth/dashboardAccess";
import { PersonnelSidebar, PersonnelMobileNav } from "@/components/personnel/PersonnelSidebar";
import { OnboardingTour, PERSONNEL_TOUR } from "@/components/onboarding/OnboardingTour";
import { ShieldAIFloating } from "@/components/ai/ShieldAIFloating";
import { VoiceRoomProvider } from "@/contexts/VoiceRoomContext";
import { VoiceRoomBar } from "@/components/mission-control/VoiceRoomBar";
import { AccountReviewGate } from "@/components/admin/AccountReviewGate";
import { isAccountApproved } from "@/lib/accountReview";

async function getPersonnelDetails(supabase: any, userId: string) {
  const { data: byAuth } = await supabase
    .from("personnel")
    .select("id, display_name, review_status, review_notes")
    .eq("user_id", userId)
    .maybeSingle();
  if (byAuth) return byAuth;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .or(`id.eq.${userId},user_id.eq.${userId}`)
    .maybeSingle();
  if (!profile?.id) return null;

  const { data: personnel } = await supabase
    .from("personnel")
    .select("id, display_name, review_status, review_notes")
    .eq("user_id", profile.id)
    .maybeSingle();

  return personnel;
}

export default async function PersonnelDashboardLayout({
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
    if (guestRole !== "personnel") redirect("/signup");
  } else if (role !== "personnel") {
    redirect(role ? getRoleDashboardPath(role) : "/dashboard");
  }

  // Get personnel details for sidebar
  const personnel = user ? await getPersonnelDetails(supabase, user.id) : null;
  const blocked = Boolean(user && personnel && !isAccountApproved(personnel.review_status));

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
        <PersonnelSidebar 
          userName={personnel?.display_name} 
          shieldScore={94} 
        />

        {/* Main content */}
        <main className="lg:pl-64">
          <div className="min-h-screen pb-20 lg:pb-0">
            {blocked ? (
              <AccountReviewGate
                status={personnel?.review_status}
                notes={personnel?.review_notes}
                roleLabel="Guard account"
                allowedHref="/verification"
                allowedLabel="Complete verification"
              />
            ) : (
              children
            )}
          </div>
        </main>

        {/* Mobile bottom navigation */}
        <PersonnelMobileNav />

        {/* First-run guided tour */}
        {!blocked && <OnboardingTour steps={PERSONNEL_TOUR} tourId="personnel-v1" />}

        {/* Always-available AI helper */}
        {!blocked && (
          <ShieldAIFloating userRole="personnel" userName={personnel?.display_name ?? undefined} />
        )}

        {/* Persistent voice-room controls */}
        <VoiceRoomBar />
      </div>
    </VoiceRoomProvider>
  );
}

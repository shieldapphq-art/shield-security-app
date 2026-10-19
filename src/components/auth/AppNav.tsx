"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { useAuth } from "./AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getRoleDashboardPath, getRoleLabel } from "@/lib/auth";
import { NotificationsBell } from "@/components/nav/NotificationsBell";
import { HelpMenu } from "@/components/nav/HelpMenu";
import { AccountMenu } from "@/components/nav/AccountMenu";
import { MarketingNav } from "@/components/marketing";

type AppNavProps = {
  /** Slightly smaller nav for dashboard/detail pages */
  compact?: boolean;
};

export function AppNav({ compact }: AppNavProps) {
  const { user, role, loading, refetchRole } = useAuth();
  const router = useRouter();
  const supabase = createClient();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  async function handleLogout() {
    if (user) {
      await supabase.auth.signOut();
    } else {
      localStorage.removeItem("shield_guest_role");
      document.cookie = "shield_guest_role=; path=/; max-age=0";
      await refetchRole();
    }
    router.push("/");
    router.refresh();
  }

  const hasRole = !!user && !!role;
  const dashboardPath = role ? getRoleDashboardPath(role) : "/dashboard";

  // Logged-out visitors get the hybrid marketing nav
  if (!hasRole) {
    return <MarketingNav />;
  }

  return (
    <nav
      className={
        compact
          ? "shrink-0 border-b border-white/[0.06] bg-ink-950/90 backdrop-blur-xl"
          : `fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
              scrolled
                ? "border-b border-white/[0.08] bg-ink-950/80 backdrop-blur-xl shadow-lg shadow-black/10"
                : "border-b border-transparent bg-transparent"
            }`
      }
    >
      <div
        className={`mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 ${
          compact ? "h-14" : "h-16"
        }`}
      >
        <div className="w-0" aria-hidden />

        <div className="flex items-center gap-1 sm:gap-2">
          {loading ? (
            <span className="px-3 py-2 text-sm text-zinc-500">…</span>
          ) : (
            <div className="flex items-center gap-1 sm:gap-1.5">
              {role === "venue" && (
                <>
                  <Link href="/d/venue/bookings/new" prefetch={false} className="hidden sm:block">
                    <span className="inline-flex rounded-xl bg-shield-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-shield-500/20 transition-colors hover:bg-shield-600">
                      Book Security
                    </span>
                  </Link>
                  <div className="hidden sm:mx-1 sm:block h-5 w-px bg-white/10" />
                </>
              )}

              <NotificationsBell userId={user!.id} role={role!} />
              <HelpMenu role={role!} dashboardPath={dashboardPath} />
              <AccountMenu
                email={user?.email ?? null}
                role={role!}
                roleLabel={getRoleLabel(role!)}
                dashboardPath={dashboardPath}
                onLogout={handleLogout}
              />
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import Link from "next/link";
import { getServiceSupabase } from "@/lib/auth/requireAdmin";
import { emailIsAllowlistedAdmin } from "@/lib/auth/isAdmin";

async function loadCounts(isFounder: boolean) {
  if (!isFounder) {
    return {
      agencies_pending: 0,
      venues_pending: 0,
      guards_pending: 0,
      waitlist_new: 0,
    };
  }
  const admin = getServiceSupabase();
  const [agencies, venues, personnel, waitlist] = await Promise.all([
    admin
      .from("agencies")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("venues")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("personnel")
      .select("id", { count: "exact", head: true })
      .eq("review_status", "pending"),
    admin
      .from("waitlist_leads")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),
  ]);
  return {
    agencies_pending: agencies.count ?? 0,
    venues_pending: venues.count ?? 0,
    guards_pending: personnel.count ?? 0,
    waitlist_new: waitlist.count ?? 0,
  };
}

function CountBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-2 inline-flex min-w-[1.5rem] justify-center rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-300">
      {n}
    </span>
  );
}

export default async function AdminDashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const userIsAdmin =
    (await isAdmin(supabase, user.id)) || emailIsAllowlistedAdmin(user.email);
  if (!userIsAdmin) {
    redirect("/dashboard");
  }

  const counts = await loadCounts(true);

  const cards = [
    {
      href: "/admin/agencies",
      title: "Agencies",
      blurb: "Approve agencies before they can post jobs",
      count: counts.agencies_pending,
      icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
    },
    {
      href: "/admin/venues",
      title: "Venues",
      blurb: "Approve venues before they can book staff",
      count: counts.venues_pending,
      icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
    },
    {
      href: "/admin/guards",
      title: "Guards",
      blurb: "KYC roster — approve or decline with a reason",
      count: counts.guards_pending,
      icon: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z",
    },
    {
      href: "/admin/waitlist",
      title: "Waitlist",
      blurb: "QR and launch leads inbox",
      count: counts.waitlist_new,
      icon: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
    },
    {
      href: "/admin/verifications",
      title: "Document KYC",
      blurb: "Review uploaded ID / SIA / RTW documents",
      count: 0,
      icon: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z",
    },
    {
      href: "/admin/intro-videos",
      title: "Intro Videos",
      blurb: "Approve guard intro videos for venues",
      count: 0,
      icon: "M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z",
    },
  ];

  return (
    <div className="relative min-h-screen">
      <div className="fixed inset-0 -z-10">
        <div className="gradient-bg absolute inset-0" />
        <div className="mesh-gradient absolute inset-0 opacity-50" />
        <div className="grid-pattern absolute inset-0 opacity-20" />
      </div>

      <div className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-white mb-2">Admin Portal</h1>
            <p className="text-zinc-400">
              Founder KYC desk — approve accounts before they operate. Access via admin
              role or ADMIN_EMAILS.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {cards.map((card) => (
              <Link
                key={card.href}
                href={card.href}
                className="glass rounded-xl p-6 transition-all hover:shadow-glow-sm group"
              >
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-shield-500/20 rounded-lg flex items-center justify-center group-hover:bg-shield-500/30 transition">
                    <svg
                      className="w-6 h-6 text-shield-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d={card.icon}
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-white group-hover:text-shield-400 transition flex items-center">
                      {card.title}
                      <CountBadge n={card.count} />
                    </h3>
                    <p className="text-sm text-zinc-500">
                      {card.count > 0 ? `${card.count} waiting` : "Review queue"}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-zinc-400">{card.blurb}</p>
              </Link>
            ))}

            <Link
              href="/d/admin/invoices"
              className="glass rounded-xl p-6 transition-all hover:shadow-glow-sm group opacity-90"
            >
              <h3 className="text-lg font-semibold text-white group-hover:text-shield-400">
                Invoices / payments
              </h3>
              <p className="text-sm text-zinc-400 mt-2">Ops consoles under /d/admin</p>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

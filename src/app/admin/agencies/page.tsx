import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { AdminAccountQueue } from "@/components/admin/AdminAccountQueue";

export default async function AdminAgenciesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await isAdmin(supabase, user.id))) redirect("/dashboard");

  return (
    <AdminAccountQueue
      type="agency"
      title="Agencies"
      subtitle="Approve agencies before they can post jobs or run live ops"
    />
  );
}

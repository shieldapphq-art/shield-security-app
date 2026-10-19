import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { AdminAccountQueue } from "@/components/admin/AdminAccountQueue";

export default async function AdminGuardsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await isAdmin(supabase, user.id))) redirect("/dashboard");

  return (
    <AdminAccountQueue
      type="personnel"
      title="Guards"
      subtitle="Verify real people — approve or decline with a reason. Doc KYC stays on Verifications."
    />
  );
}

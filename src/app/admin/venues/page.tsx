import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { AdminAccountQueue } from "@/components/admin/AdminAccountQueue";

export default async function AdminVenuesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await isAdmin(supabase, user.id))) redirect("/dashboard");

  return (
    <AdminAccountQueue
      type="venue"
      title="Venues"
      subtitle="Approve venues before they can book staff"
    />
  );
}

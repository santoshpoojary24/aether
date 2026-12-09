import "server-only";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { normalizeEmail } from "./otp";

export async function findAuthUserByEmail(
  rawEmail: string
): Promise<{ id: string; email: string } | null> {
  const admin = createAdminSupabase();
  if (!admin) return null;
  const target = normalizeEmail(rawEmail);

  // Fast path: check public.profiles first
  const { data: prof } = await admin
    .from("profiles")
    .select("id, email")
    .ilike("email", target)
    .maybeSingle();

  if (prof?.id) {
    return { id: prof.id, email: prof.email || target };
  }

  // Fallback: paginate Supabase Auth admin users list
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    const match = data.users.find((u) => (u.email || "").toLowerCase() === target);
    if (match) {
      return { id: match.id, email: match.email || target };
    }
    if (data.users.length < 200) break;
  }

  return null;
}

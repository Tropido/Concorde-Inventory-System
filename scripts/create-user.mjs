// Creates a staff account with a role. Uses the secret key, so run it on a trusted machine only:
// npm run user:create -- --email karim@example.com --password '…' --name "Karim Ayari" --role worker [--language ar]
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

const ROLES = ["admin", "manager", "team_lead", "worker", "viewer"];
const { values: v } = parseArgs({
  options: {
    email: { type: "string" },
    password: { type: "string" },
    name: { type: "string" },
    role: { type: "string", default: "worker" },
    language: { type: "string", default: "fr" },
  },
});
if (!v.email || !v.password || !v.name || !ROLES.includes(v.role) || !["fr", "en", "ar"].includes(v.language)) {
  console.error(`usage: npm run user:create -- --email … --password … --name "…" --role ${ROLES.join("|")} [--language fr|en|ar]`);
  process.exit(1);
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await admin.auth.admin.createUser({
  email: v.email,
  password: v.password,
  email_confirm: true,
  user_metadata: { full_name: v.name },
});
if (error) throw error;
// The signup trigger made a viewer profile; the role is set here, never from user metadata.
const { error: roleError } = await admin.from("app_user").update({ role: v.role, language: v.language }).eq("id", data.user.id);
if (roleError) throw roleError;
console.log(`${v.role} ${v.email} created`);

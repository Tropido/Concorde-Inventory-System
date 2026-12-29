import bcrypt from "bcryptjs";
import { PASSWORD_MIN } from "../data.ts";
import { Refusal, allow, change, isDuplicate, newId, stamp, q, type Ctx, type Staff } from "./db.ts";
import { ENUMS } from "./schema.ts";

export const hashPassword = (password: string) => bcrypt.hash(password, 10);
export const verifyPassword = ({ hash, password }: { hash: string; password: string }) => bcrypt.compare(password, hash);
/** bcrypt ignores everything after 72 bytes, so a longer password is refused rather than cut. */
export const passwordFits = (p: string) => p.length >= PASSWORD_MIN && new TextEncoder().encode(p).length <= 72;

export type NewUser = { email: string; password: string; name: string; role: Staff["role"]; language: Staff["language"] };
/** The statements that make one account. Also used by scripts/create-user.mjs, for the first admin. */
export async function accountRows({ email, password, name, role, language }: NewUser) {
  const id = newId();
  const at = stamp();
  const staff: Staff = { id, full_name: name.slice(0, 120), role, language, phone: null, active: true, created_at: at };
  return {
    user: { id, name: staff.full_name, email: email.toLowerCase(), emailVerified: 1, createdAt: at, updatedAt: at },
    account: { id, accountId: id, providerId: "credential", userId: id, password: await hashPassword(password), createdAt: at, updatedAt: at },
    staff,
  };
}

/** Only an admin creates accounts; there is no public sign-up. */
export async function createUser(c: Ctx, u: NewUser) {
  allow(c, "admin");
  if (!ENUMS["app_user.role"].includes(u.role) || !ENUMS["app_user.language"].includes(u.language) || !passwordFits(u.password) || !u.name) throw new Refusal("weakPassword");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)) throw new Refusal("invalidFields");
  const { user, account, staff } = await accountRows(u);
  try {
    await change(c, async (t) => {
      t.insert("user", { ...user, emailVerified: true, image: null, banned_until: null });
      t.insert("account", { ...account, accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null, scope: null });
      t.insert("app_user", staff);
    });
  } catch (err) {
    throw isDuplicate(err, "user.email") ? new Refusal("emailTaken") : err;
  }
}

export async function setUser(c: Ctx, id: string, role: Staff["role"], active: boolean) {
  const me = allow(c, "admin");
  if (!ENUMS["app_user.role"].includes(role)) throw new Refusal("failed");
  // An admin cannot lock themselves out.
  if (me.id === id && (role !== "admin" || !active)) throw new Refusal("forbidden");
  await change(c, async (t) => {
    const [[user]] = await t.read(q("app_user", "id = ?", id));
    if (!user) throw new Refusal("forbidden");
    t.update("app_user", user, { role, active });
  });
}

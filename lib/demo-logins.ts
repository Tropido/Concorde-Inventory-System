/**
 * Test accounts for the login page, from DEMO_LOGINS="email:password,email:password".
 * Never on Production: the list is empty there whatever the variable holds.
 */
export function demoLogins(raw: string | undefined, vercelEnv: string | undefined) {
  if (vercelEnv === "production" || !raw) return [];
  return raw
    .split(",")
    .map((pair) => pair.trim().match(/^([^:\s]+@[^:\s]+):(.+)$/))
    .filter((m) => m !== null)
    .map(([, email, password]) => ({ email, password }));
}

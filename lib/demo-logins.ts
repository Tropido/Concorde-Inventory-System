const TEST_ENVS = ["preview", "staging", "development"];

/**
 * Test accounts for the login page, from DEMO_LOGINS="email:password,email:password".
 * Hidden unless the environment (APP_ENV, else VERCEL_ENV) is a known test one: unset means hidden.
 */
export function demoLogins(raw: string | undefined, env: string | undefined) {
  if (!env || !TEST_ENVS.includes(env) || !raw) return [];
  return raw
    .split(",")
    .map((pair) => pair.trim().match(/^([^:\s]+@[^:\s]+):(.+)$/))
    .filter((m) => m !== null)
    .map(([, email, password]) => ({ email, password }));
}

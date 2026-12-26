// Creează contul unei persoane invitate. Codul invitației este autorizarea:
// are 256 de biți, un singur uz și expiră în 7 zile.
const URL_ = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const admin = (path: string, method: string, body?: unknown) =>
  fetch(URL_ + path, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { message: "METHOD" });
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return reply(400, { message: "BAD_INPUT" });
  }
  const text = (k: string, max: number) => String(b?.[k] ?? "").trim().slice(0, max);
  const code = text("code", 100), email = text("email", 160).toLowerCase(), name = text("name", 80), agency = text("agencyName", 80);
  const password = String(b?.password ?? "");
  if (!/^[0-9a-f]{64}$/.test(code)) return reply(400, { message: "INVITE_INVALID" });
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 10 || password.length > 72) {
    return reply(400, { message: "BAD_INPUT" });
  }

  const info = await admin("/rest/v1/rpc/invite_info", "POST", { p_code: code });
  const invite = info.ok ? await info.json() : null;
  if (!invite) return reply(400, { message: "INVITE_INVALID" });
  if (!invite.agency && !agency) return reply(400, { message: "BAD_INPUT" });

  const created = await admin("/auth/v1/admin/users", "POST", { email, password, email_confirm: true });
  if (!created.ok) {
    const e = await created.json().catch(() => ({}));
    const known = e.error_code === "email_exists" ? "EXISTS" : e.error_code === "weak_password" ? "WEAK_PASSWORD" : "FAILED";
    return reply(known === "FAILED" ? 500 : 400, { message: known });
  }
  const user = await created.json();
  const joined = await admin("/rest/v1/rpc/redeem_invite", "POST", { p_code: code, p_user: user.id, p_name: name, p_agency_name: agency });
  if (!joined.ok) {
    await admin(`/auth/v1/admin/users/${user.id}`, "DELETE");
    return reply(400, { message: "INVITE_INVALID" });
  }
  return reply(200, { ok: true });
});

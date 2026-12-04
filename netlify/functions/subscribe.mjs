// Newsletter sign-up: adds an email address to the newsletter group in MailerLite.
// Needs in Netlify:
//   MAILERLITE_API_KEY          - API token from MailerLite (Integrations -> API)
//   MAILERLITE_NEWSLETTER_GROUP - id of the group "Newsletter"

const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});

export default async (req) => {
  if (req.method !== "POST") return json(405, {error: "Use POST"});
  const key = process.env.MAILERLITE_API_KEY, group = process.env.MAILERLITE_NEWSLETTER_GROUP;
  if (!key || !group) return json(500, {error: "The newsletter isn't set up yet."});

  let body;
  try { body = await req.json(); } catch { return json(400, {error: "Invalid request."}); }
  if (body?.website) return json(200, {ok: true}); // spam trap: humans leave this hidden field empty
  const email = String(body?.email || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(400, {error: "That doesn't look like an email address."});

  const r = await fetch("https://connect.mailerlite.com/api/subscribers", {
    method: "POST",
    headers: {Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json"},
    body: JSON.stringify({email, groups: [group]}),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    console.error("MailerLite error", r.status, d?.message);
    return json(502, {error: "Signing up didn't work right now. Please try again later."});
  }
  return json(200, {ok: true});
};

// Gives the PDF download links only to customers who really paid for the boxset.
// The download page sends the Stripe checkout session id; this checks it with Stripe.
// Needs two environment variables in Netlify:
//   STRIPE_SECRET_KEY  - the same restricted key as for checkout (Checkout Sessions: Write)
//   DOWNLOAD_LINKS     - the files, as:  label|url, label|url, ...
//                        e.g. Wall of Noise #3|https://drive.google.com/file/d/xxx/view, ...
//                        Add a new issue here and every buyer's download page shows it.
// Optional, to keep boxset buyers in MailerLite for new-issue emails:
//   MAILERLITE_API_KEY  - API token from MailerLite
//   MAILERLITE_PDF_GROUP - id of the group "PDF boxset"
//   (create a text field "download_link" in MailerLite: it holds each buyer's own download page)

const BOXSET_PRICE = "price_1UiEOrAyx3BI1QPuvqyALygM";
const SITE = "https://wallofnoise.org";

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: {"Content-Type": "application/json", "Cache-Control": "no-store"},
});

export default async (req) => {
  const key = process.env.STRIPE_SECRET_KEY;
  const raw = process.env.DOWNLOAD_LINKS || "";
  if (!key || !raw) return json(500, {error: "Downloads aren't set up yet."});

  const id = new URL(req.url).searchParams.get("session_id") || "";
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return json(400, {error: "This download link isn't valid."});

  const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${id}?expand[]=line_items`, {
    headers: {Authorization: `Bearer ${key}`},
  });
  const s = await r.json().catch(() => ({}));
  if (!r.ok) return json(404, {error: "We couldn't find this order."});
  if (s.payment_status !== "paid") return json(402, {error: "This order hasn't been paid yet. If you just paid with a bank transfer method, try again in a few minutes."});
  const bought = (s.line_items?.data || []).some(li => li.price?.id === BOXSET_PRICE);
  if (!bought) return json(403, {error: "This order doesn't include the PDF boxset."});

  // Remember the buyer in MailerLite (doesn't block the download if it fails)
  const mlKey = process.env.MAILERLITE_API_KEY, mlGroup = process.env.MAILERLITE_PDF_GROUP;
  const email = s.customer_details?.email;
  if (mlKey && mlGroup && email) {
    try {
      const ml = await fetch("https://connect.mailerlite.com/api/subscribers", {
        method: "POST",
        headers: {Authorization: `Bearer ${mlKey}`, "Content-Type": "application/json", Accept: "application/json"},
        body: JSON.stringify({
          email,
          fields: {name: s.customer_details?.name || "", download_link: `${SITE}/download.html?session_id=${id}`},
          groups: [mlGroup],
        }),
      });
      if (!ml.ok) console.error("MailerLite error", ml.status, (await ml.json().catch(() => ({})))?.message);
    } catch (e) { console.error("MailerLite error", e.message); }
  }

  const files = raw.split(",").map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf("|");
    return i > 0 ? {label: x.slice(0, i).trim(), url: x.slice(i + 1).trim()} : null;
  }).filter(f => f && /^https:\/\//.test(f.url));
  return json(200, {files});
};

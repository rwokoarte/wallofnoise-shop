// Creates one Stripe Checkout for everything in the cart, with shipping charged once.
// Needs the environment variable STRIPE_SECRET_KEY in Netlify (a restricted key with
// "Checkout Sessions: Write" is enough). The key never goes into the website itself.

// Products that can be bought: site id -> [Stripe price id, needs shipping?]
// Add a line here when you add a product to the shop (and remove it, or leave it, when sold out:
// the site already hides the button for sold-out products).
const PRICES = {
  "wall-of-noise-4": ["price_1UiEOYAyx3BI1QPuxr5mJzN2", true],
  "wall-of-noise-3": ["price_1UiEOeAyx3BI1QPu6PbAZdPx", true],
  "barbroos-1":      ["price_1UiEOgAyx3BI1QPu6Lfkh4Az", true],
  "barbroos-2":      ["price_1UiEOiAyx3BI1QPuVrkANNsA", true],
  "lens-of-love":    ["price_1UiEOkAyx3BI1QPuYFRVDcXX", true],
  "alien-madonna":   ["price_1UiEOnAyx3BI1QPuVOulOTf7", true],
  "heroes":          ["price_1UiEOpAyx3BI1QPugy1We71H", true],
  "pdf-boxset":      ["price_1UiEOrAyx3BI1QPuvqyALygM", false],
};

const EU = ["NL", "FR", "DE", "IT", "ES", "LU", "PL", "PT"];
const ALL = "AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WF WS XK YE YT ZA ZM ZW".split(" ");

// Shipping zones: Stripe price id of the shipping line + countries allowed in that zone
const ZONES = {
  be:    ["price_1UiEOtAyx3BI1QPusZl43GlN", ["BE"]],
  eu:    ["price_1UiEOvAyx3BI1QPuhP62Mgf5", EU],
  world: ["price_1UiEOwAyx3BI1QPuxnOvBPBx", ALL.filter(c => c !== "BE" && !EU.includes(c))],
};

// The shop's own address: customers return here after paying or cancelling.
const SITE = "https://wallofnoise.org";
const DOWNLOAD_PAGE = "/download.html?session_id={CHECKOUT_SESSION_ID}";
const MAX_QTY = 20;

const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});

export default async (req) => {
  if (req.method !== "POST") return json(405, {error: "Use POST"});
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return json(500, {error: "The shop isn't connected to Stripe yet."});

  let body;
  try { body = await req.json(); } catch { return json(400, {error: "Invalid request."}); }
  const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length || items.length > 20) return json(400, {error: "Your cart is empty."});

  const form = new URLSearchParams();
  form.append("mode", "payment");
  let i = 0, ship = false, digital = false;
  for (const it of items) {
    const p = PRICES[it?.id];
    const qty = Math.floor(Number(it?.qty));
    if (!p) return json(400, {error: "Something in your cart is no longer for sale. Remove it and try again."});
    if (!(qty >= 1 && qty <= MAX_QTY)) return json(400, {error: "Please check the quantities in your cart."});
    form.append(`line_items[${i}][price]`, p[0]);
    form.append(`line_items[${i}][quantity]`, String(qty));
    i++;
    if (p[1]) ship = true; else digital = true;
  }

  if (ship) {
    const z = ZONES[body?.zone];
    if (!z) return json(400, {error: "Choose where we should ship your order."});
    form.append(`line_items[${i}][price]`, z[0]);
    form.append(`line_items[${i}][quantity]`, "1");
    z[1].forEach((c, n) => form.append(`shipping_address_collection[allowed_countries][${n}]`, c));
    form.append("metadata[shipping_zone]", body.zone);
  }

  const site = SITE;
  form.append("success_url", site + (digital ? DOWNLOAD_PAGE : "/thanks.html"));
  form.append("cancel_url", site + "/#shop");
  form.append("metadata[shop]", "wallofnoise");

  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded"},
    body: form,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.url) {
    console.error("Stripe error", r.status, d?.error?.message);
    return json(502, {error: "Checkout isn't available right now."});
  }
  return json(200, {url: d.url});
};

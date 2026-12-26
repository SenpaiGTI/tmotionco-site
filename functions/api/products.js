// GET /api/products — server-side only Printify call (Printify has no CORS support)
const PRINTIFY_BASE = "https://api.printify.com/v1";

async function getShopId(env) {
  if (env.PRINTIFY_SHOP_ID) return env.PRINTIFY_SHOP_ID;
  const res = await fetch(`${PRINTIFY_BASE}/shops.json`, {
    headers: { Authorization: `Bearer ${env.PRINTIFY_API_TOKEN}` },
  });
  if (!res.ok) throw new Error("Shop unavailable");
  const shops = await res.json();
  if (!Array.isArray(shops) || !shops.length) throw new Error("No Printify shop connected");
  return shops[0].id;
}

// Picks one representative photo per variant: prefers that variant's own
// front-facing shot, falls back to any shot tagged with it, then the
// product's default image. Keeps the payload to exactly one image per
// sellable variant instead of shipping every camera angle to the browser.
function buildVariantImageMap(images) {
  const byVariant = {};
  const defaultImg = images.find((i) => i.is_default) || images[0];
  for (const img of images) {
    for (const vid of img.variant_ids || []) {
      const existing = byVariant[vid];
      if (!existing || (img.position === "front" && existing.position !== "front")) {
        byVariant[vid] = img;
      }
    }
  }
  return { byVariant, defaultImg };
}

export async function onRequestGet({ request, env }) {
  const preview = request && new URL(request.url).hostname.endsWith(".tmotionco.pages.dev");
  try {
    // Pages previews without provider keys may show the public catalog.
    // Never forward preview headers or shopper data, or recurse on the live host.
    if (preview && (!env.PRINTIFY_API_TOKEN || !env.STRIPE_SECRET_KEY)) {
      const live = await fetch("https://tmotionco.com/api/products");
      if (!live.ok) return Response.json({ error: "Public catalog unavailable." }, { status: 503 });
      const { products } = await live.json();
      if (!Array.isArray(products)) throw new Error("Unexpected catalog");
      return Response.json({ products, previewOnly: true }, {
        headers: { "Cache-Control": "public, max-age=120" }
      });
    }
    if (!env.PRINTIFY_API_TOKEN) throw new Error("Catalog not configured");
    const shopId = await getShopId(env);
    const res = await fetch(`${PRINTIFY_BASE}/shops/${shopId}/products.json`, {
      headers: { Authorization: `Bearer ${env.PRINTIFY_API_TOKEN}` },
    });
    if (!res.ok) throw new Error(`Printify products fetch failed (${res.status})`);
    const data = await res.json();
    const list = data.data || data;

    const products = list
      .filter((p) => p.visible !== false)
      .map((p) => {
        const images = p.images || [];
        const { byVariant, defaultImg } = buildVariantImageMap(images);

        const sellable = (p.variants || []).filter((v) => v.is_enabled && v.is_available && Number.isSafeInteger(v.price) && v.price > 0);
        if (!sellable.length) return null;

        // Whichever variant the product's default (cover) photo represents
        // goes first, so the dropdown's initial selection always matches
        // the picture actually shown.
        const defaultIds = new Set(defaultImg?.variant_ids || []);
        const cover = sellable.findIndex(v => defaultIds.has(v.id));
        if (cover > 0) sellable.unshift(sellable.splice(cover, 1)[0]);

        const variantImages = {};
        for (const v of sellable) {
          const img = byVariant[v.id] || defaultImg;
          if (img) variantImages[v.id] = img.src;
        }

        return {
          id: p.id,
          title: p.title,
          description: (p.description || "").replace(/<[^>]*>/g, "").slice(0, 220),
          variants: sellable.map((v) => ({ id: v.id, title: v.title, price: v.price })),
          variantImages,
        };
      })
      .filter(Boolean);

    return new Response(JSON.stringify({ shop_id: shopId, products }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=120" },
    });
  } catch {
    return Response.json({ error: "Store temporarily unavailable." }, {
      status: preview && !env.PRINTIFY_API_TOKEN ? 503 : 502, headers: { "Cache-Control": "no-store" }
    });
  }
}

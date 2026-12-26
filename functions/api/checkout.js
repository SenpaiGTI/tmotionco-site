// One server-priced Printify variant per Stripe Checkout session.
const PRINTIFY = "https://api.printify.com/v1";

function reply(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function onRequestPost({ request, env }) {
  if (!env.PRINTIFY_API_TOKEN || !env.STRIPE_SECRET_KEY) {
    return reply({ error: "Checkout is unavailable." }, 503);
  }
  let input;
  try {
    input = await request.json();
  } catch {
    return reply({ error: "Invalid request." }, 400);
  }
  const { product_id: productId, variant_id: variantId, quantity = 1 } = input ?? {};
  const positiveInt = value => ["number", "string"].includes(typeof value) &&
    /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
  if (typeof productId !== "string" || !/^[\w-]{1,100}$/.test(productId) ||
      !positiveInt(variantId) || !positiveInt(quantity) || Number(quantity) > 10) {
    return reply({ error: "Check the product, option and quantity." }, 400);
  }

  try {
    const headers = { Authorization: `Bearer ${env.PRINTIFY_API_TOKEN}` };
    let shopId = env.PRINTIFY_SHOP_ID;
    if (!shopId) {
      const shops = await fetch(`${PRINTIFY}/shops.json`, { headers });
      if (!shops.ok) throw new Error("Shop unavailable");
      shopId = (await shops.json())[0]?.id;
    }
    if (!shopId) throw new Error("Checkout unavailable");

    // Recheck against the individual product, even if the catalog is cached.
    const response = await fetch(`${PRINTIFY}/shops/${shopId}/products/${productId}.json`, { headers });
    if (!response.ok && response.status !== 404) throw new Error("Product lookup failed");
    const product = response.ok ? await response.json() : null;
    if (product?.id !== productId || product.visible === false) {
      return reply({ error: "This product is no longer available." }, 404);
    }
    const variant = product.variants?.find(v => v.id === Number(variantId) && v.is_enabled && v.is_available);
    if (!variant || !Number.isSafeInteger(variant.price) || variant.price < 1) {
      return reply({ error: "This option is unavailable. Please choose another." }, 400);
    }

    const origin = new URL(request.url).origin;
    const params = new URLSearchParams({
      mode: "payment",
      success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}#merch`,
      cancel_url: `${origin}/#merch`,
      "shipping_address_collection[allowed_countries][]": "US",
      "line_items[0][quantity]": quantity,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": variant.price,
      "line_items[0][price_data][product_data][name]": `${product.title} — ${variant.title}`,
      "metadata[printify_product_id]": productId,
      "metadata[printify_variant_id]": variant.id,
      "metadata[printify_shop_id]": shopId,
      "metadata[quantity]": quantity
    });
    const images = product.images || [];
    const matches = images.filter(i => i.variant_ids?.includes(variant.id));
    const image = matches.find(i => i.position === "front") || matches[0] || images.find(i => i.is_default) || images[0];
    if (image?.src) params.set("line_items[0][price_data][product_data][images][0]", image.src);

    const stripe = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });
    if (!stripe.ok) throw new Error("Stripe unavailable");
    const { url } = await stripe.json();
    if (!url || new URL(url).protocol !== "https:") throw new Error("Missing checkout URL");
    return reply({ url });
  } catch {
    return reply({ error: "Checkout is temporarily unavailable. Please try again." }, 502);
  }
}

// Stripe signs the original body. Check freshness and all active signatures during rotation.
async function validSignature(payload, header, secret) {
  if (!header || !secret) return false;
  const fields = header.split(",").map(item => item.trim().split("="));
  const timestamp = fields.find(([name]) => name === "t")?.[1];
  if (!/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = encoder.encode(`${timestamp}.${payload}`);
  for (const [name, hex] of fields) {
    if (name !== "v1" || !/^[a-f0-9]{64}$/i.test(hex)) continue;
    const bytes = Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, signed)) return true;
  }
  return false;
}

async function submitOrder(env, shopId, order) {
  const base = `https://api.printify.com/v1/shops/${shopId}/orders`;
  const headers = {
    Authorization: `Bearer ${env.PRINTIFY_API_TOKEN}`,
    "Content-Type": "application/json"
  };
  const created = await fetch(`${base}.json`, { method: "POST", headers, body: JSON.stringify(order) });
  const result = await created.json();
  let orderId = result.id;

  // The Checkout session ID is also Printify's unique order key. Recover a draft
  // after an interrupted handoff without sending an existing print job twice.
  if (created.status === 409 && result.order?.external_id === order.external_id && result.order.id) {
    orderId = result.order.id;
    const lookup = await fetch(`${base}/${orderId}.json`, { headers });
    if (!lookup.ok) throw new Error("Order lookup failed");
    const current = await lookup.json();
    if (["sending-to-production", "in-production", "partially-fulfilled", "fulfilled", "canceled"].includes(current.status)) return;
    if (current.status !== "on-hold" || current.line_items?.some(line => line.sent_to_production_at || line.error_reason)) {
      throw new Error("Order needs review or retry");
    }
  } else if (!created.ok || !orderId) {
    throw new Error("Order creation failed");
  }
  const sent = await fetch(`${base}/${orderId}/send_to_production.json`, { method: "POST", headers });
  if (!sent.ok) throw new Error("Production request failed");
}

export async function onRequestPost({ request, env }) {
  const payload = await request.text();
  if (!await validSignature(payload, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET)) {
    return new Response("Invalid signature", { status: 400 });
  }
  let event;
  try { event = JSON.parse(payload); } catch { return new Response("Bad payload", { status: 400 }); }

  const session = event?.data?.object;
  const meta = session?.metadata;
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event?.type) ||
      session?.payment_status !== "paid" || !meta?.printify_product_id || event.livemode !== true ||
      session.livemode !== true || session.mode !== "payment") {
    return new Response("ignored");
  }

  const shopId = meta.printify_shop_id || env.PRINTIFY_SHOP_ID;
  const variantId = Number(meta.printify_variant_id);
  const quantity = Number(meta.quantity ?? 1);
  const shipping = session.collected_information?.shipping_details ?? session.shipping_details;
  const address = shipping?.address;
  const customer = session.customer_details;

  // Never substitute a billing address for a missing delivery address.
  if (!shopId || (env.PRINTIFY_SHOP_ID && String(shopId) !== String(env.PRINTIFY_SHOP_ID)) ||
      !session.id || !Number.isSafeInteger(variantId) || variantId < 1 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 10 ||
      !customer?.email || !shipping?.name || address?.country !== "US" ||
      !address.line1 || !address.city || !address.state || !address.postal_code) {
    return new Response("Order needs review", { status: 422 });
  }
  const [firstName, ...lastName] = shipping.name.trim().split(/\s+/);
  try {
    await submitOrder(env, shopId, {
      external_id: session.id,
      label: `TMC-${session.id.slice(-8)}`,
      line_items: [{ product_id: meta.printify_product_id, variant_id: variantId, quantity }],
      shipping_method: 1,
      send_shipping_notification: true,
      address_to: {
        first_name: firstName, last_name: lastName.join(" "),
        email: customer.email, phone: customer.phone || "",
        country: address.country, region: address.state, address1: address.line1,
        address2: address.line2 || "", city: address.city, zip: address.postal_code
      }
    });
    return new Response("ok");
  } catch {
    // A non-2xx result permits Stripe to retry without exposing customer data.
    return new Response("Fulfillment temporarily unavailable", { status: 502 });
  }
}

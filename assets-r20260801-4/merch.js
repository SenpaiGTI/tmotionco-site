(() => {
  const grid = document.getElementById('merch-grid');
  const status = document.getElementById('merch-status');
  const banner = document.getElementById('merch-banner');
  const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  let loaded = false;

  function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  async function request(path, options) {
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(20000) : undefined;
    const response = await fetch(path, { ...options, signal });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (data.error) throw new Error(data.error || 'Store unavailable');
    return data;
  }

  function productCard(product, index, previewOnly) {
    const card = element('article', 'merch-card');
    card.style.animationDelay = Math.min(index, 5) * 0.05 + 's';
    const media = element('div', 'merch-img-wrap');
    const body = element('div', 'merch-card-body');
    const select = element('select', 'merch-select');
    select.setAttribute('aria-label', 'Choose option for ' + product.title);
    for (const variant of product.variants) select.add(new Option(variant.title, variant.id));
    const price = element('p', 'merch-price');
    price.setAttribute('aria-live', 'polite');
    const buy = element('button', 'btn-primary merch-buy', 'Buy Now');
    const error = element('p', 'merch-error');
    error.setAttribute('role', 'alert');
    body.append(element('h3', '', product.title), select, price, buy, error);
    card.append(media, body);

    // Replacing the node discards stale load callbacks after rapid selections.
    function update() {
      const variant = product.variants[select.selectedIndex];
      price.textContent = currency.format(variant.price / 100);
      error.textContent = '';
      const src = product.variantImages?.[variant.id];
      const missing = () => media.replaceChildren(element('span', '', 'Preview unavailable'));
      if (!src) return missing();
      const image = new Image();
      image.loading = 'lazy';
      image.decoding = 'async';
      image.alt = product.title + ' · ' + variant.title;
      image.onerror = () => { if (image.parentNode === media) missing(); };
      media.replaceChildren(image);
      image.src = src;
    }
    update();
    select.addEventListener('change', update);

    if (previewOnly) {
      buy.remove();
      return card;
    }

    function unlock() {
      buy.disabled = select.disabled = false;
      buy.textContent = 'Buy Now';
    }
    buy.addEventListener('click', async () => {
      buy.disabled = select.disabled = true;
      buy.textContent = 'Opening checkout…';
      error.textContent = '';
      try {
        const data = await request('/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product_id: product.id, variant_id: Number(select.value), quantity: 1 })
        });
        const checkout = new URL(data.url);
        if (checkout.protocol !== 'https:') throw new Error('Missing checkout');
        location.assign(checkout.href);
      } catch {
        error.textContent = 'Couldn’t open checkout. Check your selection and try again.';
        unlock();
      }
    });
    window.addEventListener('pageshow', unlock);
    return card;
  }

  async function loadProducts() {
    if (loaded || location.hash !== '#merch') return;
    loaded = true;
    status.textContent = 'Loading products…';
    grid.setAttribute('aria-busy', 'true');
    grid.replaceChildren(...Array.from({length: 4}, () => {
      const card = element('div', 'merch-card merch-skeleton');
      card.append(element('div', 'merch-skel-img'), element('div', 'merch-skel-line'));
      return card;
    }));
    try {
      const { products, previewOnly } = await request('/api/products');
      const available = products.filter(p => p.variants?.length);
      grid.replaceChildren(...available.map((item, i) => productCard(item, i, previewOnly)));
      if (previewOnly) {
        banner.className = 'merch-banner show success';
        const shop = element('a', 'text-link', 'Visit the live shop');
        shop.href = 'https://tmotionco.com/#merch';
        banner.replaceChildren('Catalog preview only. ', shop, ' to purchase.');
      }
      status.textContent = available.length ? '' : 'No products available right now. Check back soon.';
    } catch (error) {
      loaded = false;
      status.textContent = 'Store temporarily unavailable.';
      if (location.hostname.endsWith('.tmotionco.pages.dev')) {
        const code = /^HTTP \d{3}$/.test(error.message) ? error.message : error.name;
        const shop = element('a', 'text-link', 'Visit the live shop');
        shop.href = 'https://tmotionco.com/#merch';
        status.replaceChildren('Preview catalog unavailable (' + code + '). ', shop);
      }
      const retry = element('button', 'btn-outline', 'Try again');
      retry.addEventListener('click', loadProducts, {once: true});
      grid.replaceChildren(retry);
    } finally {
      grid.setAttribute('aria-busy', 'false');
    }
  }

  // A return URL is not proof of payment. Only the verified webhook submits orders.
  const url = new URL(location.href);
  if (url.searchParams.has('session_id')) {
    banner.className = 'merch-banner show success';
    banner.textContent = 'Thanks for visiting checkout. Check your email for payment confirmation.';
    url.searchParams.delete('session_id');
    history.replaceState(history.state, '', url);
  }
  window.addEventListener('hashchange', loadProducts);
  loadProducts();
})();

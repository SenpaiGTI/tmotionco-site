const nav = document.getElementById('nav');
  const glow = document.getElementById('glow');
  const navlinks = document.getElementById('navlinks');
  const navburger = document.getElementById('navburger');
  const mobileCtaBar = document.getElementById('mobileCtaBar');
  let navFrame = 0;
  window.addEventListener('scroll', ()=>{
    if(navFrame) return;
    navFrame = window.requestAnimationFrame(()=>{
      nav.classList.toggle('solid', window.scrollY > 40);
      if(mobileCtaBar) mobileCtaBar.classList.toggle('visible', window.scrollY > window.innerHeight * 0.6);
      navFrame = 0;
    });
  }, {passive:true});
  window.addEventListener('mousemove', (e)=>{
    glow.style.left = e.clientX+'px';
    glow.style.top = e.clientY+'px';
  }, {passive:true});

  navburger.addEventListener('click', ()=>{
    const open = navlinks.classList.toggle('open');
    navburger.setAttribute('aria-expanded', String(open));
    navburger.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  });

  const pages = ['home','about','services','clients','merch','quote','contact','privacy','terms'];
  function showPage(name){
    if(!pages.includes(name)) name = 'home';
    pages.forEach(p=>{
      document.getElementById('page-'+p).classList.toggle('active', p===name);
    });
    document.querySelectorAll('.navlinks a[data-link]').forEach(a=>{
      a.classList.toggle('current', a.getAttribute('data-link')===name);
    });
    window.scrollTo({top:0, left:0, behavior:'auto'});
    navlinks.classList.remove('open');
    navburger.setAttribute('aria-expanded', 'false');
    navburger.setAttribute('aria-label', 'Open navigation menu');
    // re-observe reveal elements on the newly active page (double rAF ensures
    // the browser has flushed layout for the just-shown page before we observe,
    // since IntersectionObserver can evaluate stale geometry otherwise)
    requestAnimationFrame(()=>{
      requestAnimationFrame(()=>{
        const revealEls = document.querySelectorAll('#page-'+name+' .reveal');
        revealEls.forEach(el=>io.observe(el));
        // safety net: if an element hasn't revealed itself within 1.5s for any
        // reason (observer edge case, slow device, etc.), force it visible so
        // content can never get permanently stuck invisible.
        setTimeout(()=>{
          revealEls.forEach(el=>el.classList.add('in'));
        }, 1500);
        if (typeof loadVisibleFacebookFeeds === 'function') loadVisibleFacebookFeeds();
      });
    });
  }

  function go(name){
    if(location.hash.replace('#','') === name){ showPage(name); }
    else { location.hash = name; }
  }

  document.querySelectorAll('[data-link]').forEach(el=>{
    const destination = el.getAttribute('data-link');
    if(el.tagName === 'A'){
      el.setAttribute('href', '#'+destination);
    } else {
      el.setAttribute('role', 'link');
      el.setAttribute('tabindex', '0');
      el.addEventListener('keydown', (e)=>{
        if(e.key === 'Enter' || e.key === ' '){
          e.preventDefault();
          go(destination);
        }
      });
    }
    el.addEventListener('click', (e)=>{ e.preventDefault(); go(el.getAttribute('data-link')); });
  });

  document.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape' && navlinks.classList.contains('open')){
      navlinks.classList.remove('open');
      navburger.setAttribute('aria-expanded', 'false');
      navburger.setAttribute('aria-label', 'Open navigation menu');
      navburger.focus();
    }
  });

  document.querySelectorAll('.proof-strip-item').forEach(el=>{
    el.addEventListener('click', ()=>{
      el.classList.remove('pulse');
      void el.offsetWidth; // restart animation if clicked again quickly
      el.classList.add('pulse');
    });
  });

  window.addEventListener('hashchange', ()=> showPage(location.hash.replace('#','')));

  // Facebook feed iframes: lazy-loaded manually (not via loading="lazy") since
  // these iframes live inside pages that start display:none. Native lazy-load
  // and IntersectionObserver can both misfire on hidden->visible transitions,
  // so this uses a direct, page-visibility-aware geometry check instead.
  function loadVisibleFacebookFeeds(){
    document.querySelectorAll('iframe[data-src]').forEach(iframe=>{
      // offsetParent is null when the iframe (or an ancestor) is display:none,
      // which is a reliable way to skip iframes on inactive pages.
      if(iframe.offsetParent === null) return;
      const rect = iframe.getBoundingClientRect();
      const nearViewport = rect.top < window.innerHeight * 1.5 && rect.bottom > -window.innerHeight * 0.5;
      if(nearViewport){
        iframe.src = iframe.getAttribute('data-src');
        iframe.removeAttribute('data-src');
      }
    });
  }
  let fbFrame = 0;
  window.addEventListener('scroll', ()=>{
    if(fbFrame) return;
    fbFrame = window.requestAnimationFrame(()=>{ loadVisibleFacebookFeeds(); fbFrame = 0; });
  }, {passive:true});

  document.querySelectorAll('.faq-q').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const item = btn.closest('.faq-item');
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item.open').forEach(el=>{
        el.classList.remove('open');
        el.querySelector('.faq-q').setAttribute('aria-expanded', 'false');
      });
      if(!isOpen){
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  const quoteForm = document.getElementById('quote-form');
  if(quoteForm){
    quoteForm.addEventListener('submit', (e)=>{
      e.preventDefault();
      const f = new FormData(quoteForm);
      const get = (k)=> (f.get(k) || '').toString().trim();
      const lines = [
        'Name: ' + get('q-name'),
        'Business: ' + get('q-business'),
        'Email: ' + get('q-email'),
        'Phone: ' + get('q-phone'),
        'Service: ' + get('q-service'),
        'Budget: ' + get('q-budget'),
        'Timeline: ' + get('q-timeline'),
        'Current website: ' + (get('q-current-site') || 'N/A'),
        '',
        'Project details:',
        get('q-details')
      ];
      const subject = 'Quote Request — ' + (get('q-business') || get('q-name') || 'New Project');
      const body = lines.join('\n');
      window.location.href = 'mailto:ethanjtrevino@tmotionco.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      const status = document.getElementById('quote-status');
      if(status){ status.textContent = 'Opening your email app to send this — if nothing opens, email ethanjtrevino@tmotionco.com directly.'; status.classList.add('show'); }
    });
  }

  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries)=>{
        entries.forEach(e=>{ if(e.isIntersecting) e.target.classList.add('in'); });
      }, {threshold:0.12})
    : {observe(el){el.classList.add('in');}};

  showPage(location.hash.replace('#','') || 'home');

/* Temporary, local-only QA readout on Cloudflare preview deployments. */
if (location.hostname.endsWith('.tmotionco.pages.dev') && location.search === '?audit=1') {
  const panel = document.createElement('output');
  panel.style.cssText = 'position:fixed;bottom:0;left:0;max-width:100%;z-index:999;background:#000;color:white;font:12px monospace;pointer-events:none';
  panel.id = 'qa';
  document.body.append(panel);
  let lcp = 0, shift = 0, maxShift = 0, first = 0, prev = 0;
  const observe = (type, fn) => new PerformanceObserver(list => list.getEntries().forEach(fn)).observe({type, buffered:true});
  observe('largest-contentful-paint', e => {lcp = Math.round(e.startTime)});
  observe('layout-shift', e => {
    if (e.hadRecentInput) return;
    if (e.startTime-prev > 1000 || e.startTime-first > 5000 || !first) {shift=0;first=e.startTime}
    prev=e.startTime; shift+=e.value; maxShift=Math.max(shift,maxShift);
  });
  const show = () => {
    const nav=performance.getEntriesByType('navigation')[0];
    const assets=performance.getEntriesByType('resource').filter(e=>new URL(e.name).origin===location.origin);
    panel.textContent = JSON.stringify({width:innerWidth,ttfb:Math.round(nav.responseStart),fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),lcp,cls:+maxShift.toFixed(4),load:Math.round(nav.loadEventEnd),requests:assets.length+1,decoded:assets.reduce((a,e)=>a+e.decodedBodySize,nav.decodedBodySize),transfer:assets.reduce((a,e)=>a+e.transferSize,nav.transferSize),images:assets.filter(e=>e.name.match(/webp|png|jpg/)).length});
  };
  window.addEventListener('load',()=>[250,1500,3500,6000].forEach(ms=>setTimeout(show,ms)));
}

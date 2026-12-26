(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const nav = $('#nav');
  const burger = $('#navburger');
  const mobileBar = $('#mobileCtaBar');
  const pages = new Map(all('.page').map(section => [section.id.slice(5), section]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 1181px)');
  const defaultTitle = document.title;
  const viewer = $('#viewer');
  const home = pages.get('home');
  let active, scrollFrame, merchModule;

  // Let the site render in the fallback face even when the font provider is slow.
  const font = $('#studio-font');
  if (font) {
    const applyFont = () => { font.media = 'all'; };
    if (font.sheet) applyFont();
    else font.addEventListener('load', applyFont, {once:true});
  }

  function menu(open) {
    nav.classList.toggle('menu-open', open);
    $('#navlinks').classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    if (!open) $('#navlinks').scrollTop = 0;
    updateBars();
  }

  function updateBars() {
    scrollFrame = 0;
    const y = window.scrollY;
    nav.classList.toggle('solid', y > 24);
    mobileBar.classList.toggle('visible', !desktop.matches && !nav.classList.contains('menu-open') &&
      ['home','about','services','clients'].includes(active) && y > innerHeight * .65);
  }
  window.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateBars);
  }, { passive:true });
  burger.addEventListener('click', () => menu(!nav.classList.contains('menu-open')));
  desktop.addEventListener('change', () => menu(false));
  function dismissMenu(event) {
    if (nav.classList.contains('menu-open') && !nav.contains(event.target)) menu(false);
  }
  document.addEventListener('pointerdown', dismissMenu);
  document.addEventListener('focusin', dismissMenu);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('menu-open')) {
      menu(false);
      burger.focus();
    }
  });

  // Animate only on entry. The default, hidden-page and no-observer states are readable.
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (target.classList.contains('hero')) {
        home.classList.toggle('offstage', !isIntersecting);
      } else if (isIntersecting) {
        target.classList.add('arrived');
        observer.unobserve(target);
      }
    }
  }, { rootMargin: '0px 0px 24px' }) : null;
  observer?.observe($('.hero'));
  for (const section of all('.reveal, .client-card, .cr-grid, .social-feed-section')) {
    if (!section.querySelector('.client-card')) observer?.observe(section);
  }

  function route(moveFocus = true) {
    const [requested, project] = location.hash.slice(1).split('/');
    active = pages.has(requested) ? requested : 'home';
    const page = pages.get(active);
    if (viewer.open) viewer.close();
    for (const [name, section] of pages) section.classList.toggle('active', name === active);
    for (const link of all('.navlinks a')) {
      const current = link.dataset.link === active;
      link.classList.toggle('current', current);
      if (current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    let target;
    if (active !== 'games') pauseFilms();
    if (active !== 'clients') {
      for (const button of all('.load-feed[aria-expanded="true"]')) button.click();
    }
    if (active === 'home' && !painted) paintTrails();
    // Load the booking page on first visit and preserve it across in-site navigation.
    if (active === 'contact') {
      const booking = page.querySelector('#booking-template');
      if (booking) booking.replaceWith(booking.content);
    }
    if (active === 'clients' && project) target = document.getElementById('project-' + project);
    if (active === 'artists' && project === 'roster') target = $('#roster');
    if (active === 'artists' && requests.has(project)) {
      chooseRequest(project);
      target = $('#artist-request');
    }
    if (active === 'games' && project === 'field-guide') target = $('#field-guide');
    if (active === 'services' && ['marketing', 'plans', 'video'].includes(project)) {
      target = document.getElementById('service-' + project);
    }
    if (active === 'quote' && project) {
      const preset = [...quoteService.options].find(option => option.dataset.project === project);
      if (preset) {
        quoteService.value = preset.value;
        $('#q-budget').value = preset.dataset.budget || 'One-time project only';
        form.dispatchEvent(new Event('input'));
      }
    }
    const label = active === 'games' ? 'PVT.MAGGOT | Games' :
      active === 'artists' ? (requests.has(project) ? $('#request-title').textContent : 'Artist management & booking') :
      target ? target.querySelector('h2, h3')?.textContent || 'Services' :
      $('nav [data-link="' + active + '"]:not(.brand)')?.textContent || page.querySelector('h2')?.textContent;
    document.title = active === 'home' ? defaultTitle : label + ' | Trevino Motion Co.';
    menu(false);
    if (target) target.scrollIntoView({block:'start', behavior:'instant'});
    else window.scrollTo({top:0, behavior:'instant'});
    if (moveFocus || target) {
      page.tabIndex = -1;
      (target || page).focus({ preventScroll:true });
    }
    updateBars();
    if (active === 'merch' && !merchModule) {
      merchModule = import('./merch.js?v=20261226.4').catch(() => {
        merchModule = null;
        $('#merch-status').textContent = 'Store unavailable. Select Merch to try again.';
      });
    }
  }

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', () => route());
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    if (link.classList.contains('skip-link')) {
      event.preventDefault();
      $('main').focus({preventScroll:true});
    } else if (link.hash === location.hash) {
      event.preventDefault();
      route();
    }
  });

  // Third-party timelines get a browsing context only after a visitor requests one.
  for (const button of all('.load-feed')) {
    const wrapper = button.nextElementSibling;
    const frame = wrapper.querySelector('iframe');
    button.addEventListener('click', () => {
      const opening = wrapper.hidden;
      wrapper.hidden = !opening;
      if (opening) frame.src = frame.dataset.src;
      else frame.removeAttribute('src');
      button.setAttribute('aria-expanded', String(opening));
      button.setAttribute('aria-label', (opening ? 'Hide ' : 'Load ') + frame.title);
      button.textContent = opening ? 'Hide timeline' : 'Load timeline';
    });
  }

  all('.faq-q').forEach((button, index) => {
    const answer = button.nextElementSibling;
    answer.id = 'answer-' + index;
    button.setAttribute('aria-controls', answer.id);
    button.addEventListener('click', () => {
      const expand = button.getAttribute('aria-expanded') !== 'true';
      for (const other of button.closest('.faq-list').querySelectorAll('.faq-q')) {
        const open = expand && other === button;
        other.closest('.faq-item').classList.toggle('open', open);
        other.setAttribute('aria-expanded', String(open));
        other.nextElementSibling.setAttribute('aria-hidden', String(!open));
      }
    });
  });

  const form = $('#quote-form');
  const quoteService = $('#q-service');
  quoteService.addEventListener('change', () => {
    const preset = quoteService.selectedOptions[0];
    const project = preset.dataset.project;
    if (project) $('#q-budget').value = preset.dataset.budget || 'One-time project only';
    if (active === 'quote') history.replaceState(history.state, '', project ? '#quote/' + project : '#quote');
  });
  const quoteStatus = $('#quote-status');
  const email = 'ethanjtrevino@tmotionco.com';
  function draft() {
    const data = new FormData(form);
    const get = key => data.get('q-' + key).trim();
    const subject = 'Quote Request — ' + (get('business') || get('name'));
    const body = [
      'Name: ' + get('name'), 'Business: ' + get('business'),
      'Email: ' + get('email'), 'Phone: ' + get('phone'),
      'Service: ' + get('service'), 'Budget: ' + get('budget'),
      'Timeline: ' + get('timeline'), 'Current website: ' + (get('current-site') || 'N/A'),
      '', 'Project details:', get('details')
    ].join('\n');
    return { subject, body };
  }

  function attachDraft(target, status, copy, build) {
    function feedback(message) {
      status.textContent = message;
      status.classList.toggle('show', Boolean(message));
    }
    target.addEventListener('input', () => feedback(''));
    target.addEventListener('submit', event => {
      event.preventDefault();
      const { subject, body } = build();
      feedback('Send the draft in your email app. If it didn’t open, copy the request and email ' + email + '.');
      location.href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    });
    copy.addEventListener('click', async () => {
      if (!target.reportValidity()) return;
      const { subject, body } = build();
      try {
        await navigator.clipboard.writeText(subject + '\n\n' + body);
        feedback('Copied. Paste your request into an email to ' + email + '.');
      } catch {
        feedback('Copy unavailable. Open the email draft or write to ' + email + '.');
      }
    });
  }
  attachDraft(form, quoteStatus, $('#copy-quote'), draft);

  const artistForm = $('#artist-form');
  const inquiry = $('#artist-type');
  const requests = new Map([
    ['booking', 'Describe the event, lineup and expected attendance.'],
    ['media', 'Include the outlet, interview or press request, and deadline.'],
    ['management', 'Tell us your artist name, share a music link and describe your goals.'],
    ['production', 'Tell us about your artist, upcoming release, media needs and timeline.'],
    ['shows', 'Share an artist name, music link, target cities and available dates.']
  ]);
  const notes = new Map();
  let previousType;
  function chooseRequest(type) {
    const details = $('#request-details');
    if (previousType && previousType !== type) {
      notes.set(previousType, details.value);
      details.value = notes.get(type) || '';
    }
    previousType = type;
    inquiry.value = type;
    const fields = $('#event-fields');
    fields.hidden = fields.disabled = type !== 'booking';
    $('#request-title').textContent = inquiry.selectedOptions[0].textContent;
    details.placeholder = requests.get(type);
    $('#artist-status').classList.remove('show');
  }
  inquiry.addEventListener('change', () => {
    chooseRequest(inquiry.value);
    document.title = $('#request-title').textContent + ' | Trevino Motion Co.';
    history.replaceState(history.state, '', '#artists/' + inquiry.value);
  });
  attachDraft(artistForm, $('#artist-status'), $('#copy-artist'), () => {
    const data = new FormData(artistForm);
    const subject = inquiry.selectedOptions[0].textContent;
    const lines = [subject, '', 'Contact: ' + data.get('name'), 'Email: ' + data.get('email')];
    if (data.get('type') === 'booking') lines.push(
      'Proposed date: ' + data.get('date'), 'Venue and city: ' + data.get('venue'),
      'Offer: ' + data.get('offer'), 'Set length: ' + (data.get('set') || 'To discuss')
    );
    return { subject, body: lines.concat('', data.get('details')).join('\n') };
  });
  chooseRequest(inquiry.value);

  // Move one reflection over the service artwork. No work on scroll or at rest.
  const finePointer = matchMedia('(hover:hover) and (pointer:fine)');
  for (const panel of all('.discipline')) {
    const gleam = panel.querySelector('.reflection');
    let frame = 0;
    panel.addEventListener('pointermove', event => {
      if (frame || reduced.matches || !finePointer.matches) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = panel.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width - 0.5;
        const y = (event.clientY - bounds.top) / bounds.height - 0.5;
        gleam.style.transform = `translate(${x * 90}%, ${y * 75}%)`;
      });
    });
    panel.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      frame = 0;
      gleam.style.removeProperty('transform');
    });
  }

  // Each part is an independently decodable slice of one MP4. Fetch only
  // after play. Keep the native player for scrubbing, fullscreen and replay.
  async function filmPart(path, signal) {
    const response = await fetch(path, {signal});
    if (!response.ok) throw Error('Missing trailer media');
    const text = await response.text();
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  const gamePlayers = [];
  function pauseFilms(except) {
    for (const player of gamePlayers) {
      if (player !== except) player.pause();
    }
  }

  function setupFilm(id, parts) {
    const film = document.getElementById(id);
    if (!film) return;
    const figure = film.closest('figure');
    const poster = figure.querySelector('button');
    const status = figure.querySelector('[role="status"]');
    const controls = all('button[aria-controls="' + id + '"]');
    let pending;
    let url;

    function busy(loading) {
      for (const control of controls) control.disabled = loading;
      figure.setAttribute('aria-busy', String(loading));
    }

    function pause() {
      pending?.abort();
      pending = null;
      film.pause();
      busy(false);
      status.textContent = '';
    }
    const player = {pause};
    gamePlayers.push(player);
    const archive = figure.closest('details');
    archive?.addEventListener('toggle', () => { if (!archive.open) pause(); });

    function retry() {
      pause();
      if (url) URL.revokeObjectURL(url);
      url = null;
      film.removeAttribute('src');
      film.hidden = true;
      poster.hidden = false;
      status.textContent = 'Couldn’t load the video. Press Play to retry.';
    }
    film.addEventListener('error', retry);
    film.addEventListener('play', () => pauseFilms(player));
    film.addEventListener('playing', () => { status.textContent = ''; });

    async function play(event) {
      const button = event.currentTarget;
      const start = Number(button.dataset.cue || 0);
      pauseFilms(player);
      if (button !== poster) figure.scrollIntoView({block:'center'});
      const request = new AbortController();
      pending = request;
      try {
        if (!url) {
          busy(true);
          status.textContent = 'Loading video…';
          const data = await Promise.all(parts.map(part => filmPart(part, request.signal)));
          if (request.signal.aborted) return;
          url = URL.createObjectURL(new Blob(data, {type:'video/mp4'}));
          film.src = url;
          film.hidden = false;
          poster.hidden = true;
          busy(false);
        }
        status.textContent = '';
        film.currentTime = start;
        film.focus({preventScroll:true});
        await film.play();
      } catch (error) {
        if (pending !== request || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') status.textContent = 'Press Play in the video controls.';
        else retry();
      } finally {
        if (pending === request) pending = null;
      }
    }

    controls.forEach(button => button.addEventListener('click', play));
  }
  setupFilm('game-film', Array.from({length:6}, (_, n) => 'pvt-maggot-' + n + '.b64'));
  setupFilm('model-film', ['fort-garceno.mp4.b64']);

  // Only fetch work as the visitor approaches it. The reel also resolves
  // deferred sources itself when played before scrolling the homepage.
  function loadImage(image) {
    if (!image.dataset.src) return;
    image.src = image.dataset.src;
    image.removeAttribute('data-src');
  }
  const images = all('img[data-src]');
  if ('IntersectionObserver' in window) {
    const posters = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting) continue;
        loadImage(target);
        posters.unobserve(target);
      }
    }, {rootMargin:'48px'});
    images.forEach(image => posters.observe(image));
  } else images.forEach(loadImage);

  // Paint the light trails once at the appropriate aspect ratio. Movement uses
  // CSS transforms, with no canvas redraws or layout reads on scroll or pointermove.
  let painted = false;
  function paintTrails() {
    painted = true;
    const canvas = $('#trails');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const mobile = matchMedia('(max-width:800px)').matches;
    const width = canvas.width = mobile ? 960 : 1920;
    const height = canvas.height = mobile ? 640 : 1050;
    let seed = 2707;
    function random() {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    ctx.globalCompositeOperation = 'lighter';
    function sweep(colour, count, start, shoulder, bend, end, spread) {
      const gradient = ctx.createLinearGradient(0,0,width,0);
      gradient.addColorStop(0, colour+'00');
      gradient.addColorStop(.4, colour+'77');
      gradient.addColorStop(.63, colour+'ff');
      gradient.addColorStop(.84, colour+'98');
      gradient.addColorStop(1, colour+'dd');
      ctx.strokeStyle = gradient;
      for (let i = 0; i < count; i++) {
        const t = (i / count - .5) * spread;
        const accent = i === Math.floor(count * .52);
        ctx.lineWidth = accent ? 2.4 : .35 + random()*1.2;
        ctx.globalAlpha = accent ? .85 : (.025 + random()*.23) * Math.sin(Math.PI*i/count);
        ctx.beginPath();
        ctx.moveTo(0, height*(start+t*.65));
        ctx.bezierCurveTo(width*.48,height*(shoulder-t*1.3),width*.58,height*(bend+t*1.75),width*1.04,height*(end-t*.67));
        ctx.stroke();
        if (accent) {
          ctx.globalAlpha = .065;
          ctx.lineWidth = 12;
          ctx.stroke();
          ctx.globalAlpha = .025;
          ctx.lineWidth = 44;
          ctx.stroke();
        }
      }
    }
    sweep('#53c28e',92,.7,1.6,-.18,.5,.68);
    sweep('#39875b',62,1.3,.53,1.24,-.15,.5);
    sweep('#f5ba52',42,.78,1.42,.68,.24,.16);
    sweep('#e8c270',27,.84,1.39,.58,.22,.055);
    for (let i=0;i<640;i++) {
      ctx.globalAlpha = random() ** 3 * .85;
      ctx.fillStyle = random()>.35 ? '#ffda89' : '#8cedb1';
      ctx.beginPath();
      ctx.arc(random()*width, random()*height, random() ** 3 * 2+.44, 0, Math.PI*2);
      ctx.fill();
    }
  }
  const toggle = $('#motion-toggle');
  toggle.addEventListener('click', () => {
    const paused = home.classList.toggle('still');
    toggle.classList.toggle('paused',paused);
    toggle.setAttribute('aria-label', paused ? 'Resume animations' : 'Pause animations');
  });
  const marquee = $('.marquee');
  for (const item of [...marquee.children]) {
    const copy = item.cloneNode(true);
    copy.setAttribute('aria-hidden','true');
    marquee.append(copy);
  }
  matchMedia('(max-width:800px)').addEventListener('change', () => {
    painted = false;
    if (active === 'home') paintTrails();
  });

  // One focus-trapped native dialog for the gallery and the timed studio reel.
  const screen = $('.screen');
  const play = $('.play');
  const zoom = $('.zoom');
  const shots = all('.portfolio-shot');
  const slides = [
    ['studio', 'Trevino Motion Co.', 'Creative studio', '.hero-mark'],
    ['mbe', 'MBE Construction', 'Remodel walkthrough', '#project-mbe img[src="mbe-remodel.svg"]'],
    ['bbq', 'C’s Southern Secrets BBQ', 'Holiday illustration', '#project-bbq img[src="southern-holiday.svg"]'],
    ['wrench', 'NorthWrench Mobile Auto', 'Web design', '.wrench .poster img'],
    ['finale', 'Move people.', 'Move business.']
  ];
  const duration = 4000;
  let reel, index, playing, elapsed, startTime, frame, touch;

  function progress() {
    const ratio = reel ? (index + elapsed / duration) / slides.length : (index + 1) / shots.length;
    $('.track div').style.transform = 'scaleX(' + ratio + ')';
  }
  function unzoom() {
    screen.classList.remove('zoomed');
    zoom.textContent = 'Zoom in';
    screen.scrollTo(0,0);
  }
  function draw() {
    elapsed = 0;
    startTime = performance.now();
    unzoom();
    progress();
    $('.position').textContent = (index+1) + ' / ' + (reel ? slides.length : shots.length);
    const caption = $('.viewer-caption');
    if (reel) {
      const [style, title, label, selector] = slides[index];
      const scene = document.createElement('div');
      scene.className = 'scene ' + style;
      if (playing === false) scene.classList.add('resting');
      const heading = document.createElement('h2');
      const detail = document.createElement(selector ? 'small' : 'em');
      detail.textContent = label;
      heading.append(title);
      scene.append(heading);
      if (selector) {
        heading.prepend(detail);
        const image = $(selector).cloneNode();
        image.className = '';
        image.loading = 'eager';
        loadImage(image);
        scene.append(image);
      } else heading.append(detail);
      screen.replaceChildren(scene);
      caption.textContent = selector ? title + ' · ' + label : title + ' ' + label;
    } else {
      const img = shots[index].querySelector('img').cloneNode();
      img.loading = 'eager';
      if (img.srcset) img.sizes = '100vw';
      screen.replaceChildren(img);
      caption.textContent = shots[index].querySelector('figcaption')?.textContent.trim() || img.alt;
    }
  }
  function tick(now) {
    elapsed = Math.min(duration, Math.max(0, now - startTime));
    progress();
    if (elapsed >= duration) {
      if (index === slides.length-1) return playback(false);
      index++;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function playback(on) {
    cancelAnimationFrame(frame);
    playing = on;
    if (!on) screen.querySelector('.scene')?.classList.add('resting');
    viewer.classList.toggle('paused-scene', !on);
    play.classList.toggle('playing', on);
    play.setAttribute('aria-label', on ? 'Pause reel' : 'Play reel');
    if (on) {
      if (elapsed >= duration) { index = 0; draw(); }
      startTime = performance.now() - elapsed;
      frame = requestAnimationFrame(tick);
    }
  }
  function openViewer(asReel, start = 0) {
    reel = asReel;
    if (reel) {
      for (const [,,, selector] of slides) {
        if (!selector) continue;
        const image = $(selector);
        image.loading = 'eager';
        loadImage(image);
      }
    }
    index = start;
    viewer.classList.toggle('reel', reel);
    $('#viewer-title').textContent = reel ? 'Studio reel' : 'Client work';
    play.hidden = !reel;
    zoom.hidden = reel;
    viewer.showModal();
    playing = reel && !reduced.matches && !home.classList.contains('still');
    draw();
    playback(playing);
  }
  function step(by) {
    const count = reel ? slides.length : shots.length;
    index = (index + by + count) % count;
    draw();
  }
  shots.forEach((shot,i) => {
    const media = shot.querySelector('.portfolio-media');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = media.className;
    button.setAttribute('aria-label', 'View ' + media.querySelector('img').alt);
    button.setAttribute('aria-haspopup','dialog');
    button.append(...media.childNodes);
    media.replaceWith(button);
    button.addEventListener('click', () => openViewer(false,i));
  });
  for (const button of all('.reel-open')) button.addEventListener('click', () => openViewer(true));
  $('.close-viewer').addEventListener('click', () => viewer.close());
  $('.next').addEventListener('click', () => step(1));
  $('.previous').addEventListener('click', () => step(-1));
  play.addEventListener('click', () => playback(!playing));
  zoom.addEventListener('click', () => {
    if (screen.classList.contains('zoomed')) return unzoom();
    screen.classList.add('zoomed');
    screen.scrollLeft = (screen.scrollWidth - screen.clientWidth)/2;
    screen.scrollTop = (screen.scrollHeight - screen.clientHeight)/2;
    zoom.textContent = 'Zoom out';
  });
  viewer.addEventListener('close', () => {
    playback(false);
    screen.replaceChildren();
    touch = null;
  });
  viewer.addEventListener('click', e => {
    if (e.target !== viewer) return;
    const r = viewer.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) viewer.close();
  });
  viewer.addEventListener('keydown', e => {
    if (screen.classList.contains('zoomed') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    }
  });
  screen.addEventListener('touchstart', e => {
    touch = e.touches.length === 1 ? e.touches[0] : null;
  }, {passive:true});
  screen.addEventListener('touchend', e => {
    if (!touch || screen.classList.contains('zoomed')) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    const dy = e.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)*1.5) step(dx < 0 ? 1 : -1);
  }, {passive:true});
  reduced.addEventListener('change', () => { if (reduced.matches) playback(false); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      playback(false);
      pauseFilms();
    }
  });
  route(false);
})();

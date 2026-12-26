const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () =>
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/* 1. Sticky header scrolled state + Circular Scroll-to-Top progress ring */
const header = document.querySelector('.site-header');
const scrollBtn = document.querySelector('[data-scroll-top]');
const progressCircle = scrollBtn ? scrollBtn.querySelector('.scroll-top__progress') : null;
const RING_CIRC = 2 * Math.PI * 20;

if (progressCircle) {
  progressCircle.style.strokeDasharray = `${RING_CIRC}`;
  progressCircle.style.strokeDashoffset = `${RING_CIRC}`;
}

/* 2. Scroll-linked editorial word reveal */
const statementEl = document.querySelector('[data-scroll-words]');
let wordSpans = [];
if (statementEl) {
  const words = statementEl.textContent.trim().split(/\s+/);
  statementEl.innerHTML = words
    .map((w) => `<span class="statement-word">${w}</span>`)
    .join(' ');
  wordSpans = Array.from(statementEl.querySelectorAll('.statement-word'));
  if (reducedMotion()) {
    for (const s of wordSpans) s.classList.add('is-lit');
  }
}

let scrollTicking = false;
const updateScrollEffects = () => {
  scrollTicking = false;
  const y = window.scrollY || document.documentElement.scrollTop || 0;
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const ratio = Math.min(1, Math.max(0, y / max));

  if (header) header.classList.toggle('is-scrolled', y > 24);
  if (scrollBtn) scrollBtn.classList.toggle('is-visible', y > 300);
  if (progressCircle) progressCircle.style.strokeDashoffset = `${RING_CIRC * (1 - ratio)}`;

  if (wordSpans.length > 0 && !reducedMotion()) {
    const rect = statementEl.getBoundingClientRect();
    const vh = window.innerHeight;
    const start = vh * 0.92;
    const end = vh * 0.34;
    const progress = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
    const litCount = Math.round(progress * wordSpans.length);
    for (let i = 0; i < wordSpans.length; i++) {
      wordSpans[i].classList.toggle('is-lit', i < litCount);
    }
  }
};

window.addEventListener(
  'scroll',
  () => {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScrollEffects);
    }
  },
  { passive: true }
);
updateScrollEffects();

if (scrollBtn) {
  scrollBtn.addEventListener('click', () => {
    window.scrollTo({
      top: 0,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  });
}

/* 3. Lightweight Interactive Canvas Constellation (hero background, pauses offscreen) */
const canvas = document.querySelector('[data-hero-canvas]');
if (canvas instanceof HTMLCanvasElement && !reducedMotion()) {
  const ctx = canvas.getContext('2d');
  if (ctx) {
    let w = 0;
    let h = 0;
    let rafId = 0;
    let inView = true;
    const pointer = { x: -999, y: -999 };
    const NODE_COUNT = window.innerWidth < 768 ? 22 : 38;
    const LINK_DIST = window.innerWidth < 768 ? 115 : 155;
    const nodes = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const seed = () => {
      nodes.length = 0;
      for (let i = 0; i < NODE_COUNT; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.28,
          vy: (Math.random() - 0.5) * 0.28,
          r: i % 5 === 0 ? 2.4 : 1.5,
          gold: i % 5 === 0,
        });
      }
    };

    const draw = () => {
      if (!inView || document.hidden) {
        rafId = 0;
        return;
      }
      ctx.clearRect(0, 0, w, h);

      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > w) n.vx *= -1;
        if (n.y < 0 || n.y > h) n.vy *= -1;

        const dxp = pointer.x - n.x;
        const dyp = pointer.y - n.y;
        const dp = Math.hypot(dxp, dyp);
        if (dp > 0 && dp < 150) {
          n.x -= (dxp / dp) * 0.35;
          n.y -= (dyp / dp) * 0.35;
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK_DIST) {
            const alpha = (1 - d / LINK_DIST) * (a.gold || b.gold ? 0.26 : 0.14);
            ctx.strokeStyle = a.gold || b.gold
              ? `rgba(232, 176, 75, ${alpha})`
              : `rgba(219, 208, 236, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      for (const n of nodes) {
        ctx.fillStyle = n.gold ? 'rgba(232, 176, 75, 0.78)' : 'rgba(219, 208, 236, 0.5)';
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    const start = () => {
      if (!rafId && inView && !document.hidden) rafId = requestAnimationFrame(draw);
    };

    resize();
    seed();
    start();

    window.addEventListener('resize', () => { resize(); }, { passive: true });
    document.addEventListener('visibilitychange', start);

    const hero = canvas.closest('.hero');
    if (hero && finePointer()) {
      hero.addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        pointer.x = e.clientX - r.left;
        pointer.y = e.clientY - r.top;
      }, { passive: true });
      hero.addEventListener('pointerleave', () => {
        pointer.x = -999;
        pointer.y = -999;
      }, { passive: true });
    }

    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver((entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        if (inView) start();
      }).observe(canvas);
    }
  }
}

/* 4. Interactive Hero Architecture Tabs (keyboard + pointer) */
const tablist = document.querySelector('[data-hero-tabs]');
if (tablist) {
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll('[data-hero-panel]'));

  const activate = (nextTab, focus = false) => {
    const targetId = nextTab.getAttribute('aria-controls');
    for (const t of tabs) {
      const active = t === nextTab;
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
    }
    for (const p of panels) {
      const show = p.id === targetId;
      p.hidden = !show;
      if (show) {
        p.classList.remove('is-active');
        void p.offsetWidth;
        p.classList.add('is-active');
      }
    }
    if (focus) nextTab.focus();
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab));
    tab.addEventListener('keydown', (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx !== -1) {
        e.preventDefault();
        activate(tabs[nextIdx], true);
      }
    });
  });
}

/* 5. Interactive Editorial Service Index (desktop plate + mobile inline accordion) */
const svcButtons = Array.from(document.querySelectorAll('[data-svc-trigger]'));
const svcPlates = Array.from(document.querySelectorAll('[data-svc-plate]'));
if (svcButtons.length && svcPlates.length) {
  const showPlate = (key, toggleMobile = false) => {
    for (const btn of svcButtons) {
      const k = btn.getAttribute('data-svc-trigger');
      const row = btn.closest('.svc-row');
      const isTarget = k === key;
      const alreadyActive = row?.classList.contains('is-active');
      const active = toggleMobile && isTarget && alreadyActive && window.innerWidth < 1024 ? false : isTarget;
      btn.setAttribute('aria-expanded', String(active));
      row?.classList.toggle('is-active', active);
    }
    for (const plate of svcPlates) {
      plate.hidden = plate.getAttribute('data-svc-plate') !== key;
    }
  };
  for (const btn of svcButtons) {
    const key = btn.getAttribute('data-svc-trigger');
    btn.addEventListener('mouseenter', () => {
      if (finePointer() && window.innerWidth >= 1024) showPlate(key, false);
    });
    btn.addEventListener('focus', () => {
      if (window.innerWidth >= 1024) showPlate(key, false);
    });
    btn.addEventListener('click', () => showPlate(key, true));
  }
}

/* 6. Copy office address button on Contact page */
const copyBtn = document.querySelector('[data-copy-address]');
if (copyBtn) {
  const defaultLabel = copyBtn.textContent.trim();
  const statusNode = document.querySelector('[data-copy-status]');
  copyBtn.addEventListener('click', async () => {
    const text = copyBtn.getAttribute('data-copy-address') || '';
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = 'Address copied';
      if (statusNode) statusNode.textContent = 'Jakarta Selatan office address copied to clipboard.';
    } catch {
      copyBtn.textContent = 'Copy unavailable';
      if (statusNode) statusNode.textContent = 'Select the address above to copy manually.';
    }
    setTimeout(() => {
      copyBtn.textContent = defaultLabel;
    }, 2400);
  });
}

/* 6. Subtle Magnetic Button Pull (fine pointer only, respects reduced motion) */
if (finePointer() && !reducedMotion()) {
  for (const el of document.querySelectorAll('[data-magnetic]')) {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) * 0.16;
      const y = (e.clientY - (r.top + r.height / 2)) * 0.18;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }, { passive: true });
    el.addEventListener('pointerleave', () => {
      el.style.transform = '';
    }, { passive: true });
  }
}

/* 7. Seamless Continuous Testimonial Carousel (auto-drift + drag/swipe + Prev/Next + Pause/Play) */
const carousel = document.querySelector('[data-carousel]');
if (carousel) {
  const track = carousel.querySelector('[data-carousel-track]');
  const viewport = carousel.querySelector('.t-carousel__viewport');
  const prevBtn = carousel.querySelector('[data-carousel-prev]');
  const nextBtn = carousel.querySelector('[data-carousel-next]');
  const toggleBtn = carousel.querySelector('[data-carousel-toggle]');
  const statusEl = carousel.querySelector('[data-carousel-status]');
  const origSlides = Array.from(carousel.querySelectorAll('.t-slide'));

  if (track && viewport && origSlides.length > 0) {
    // Duplicate slides once for seamless continuous wrap
    const frag = document.createDocumentFragment();
    for (const slide of origSlides) {
      const clone = slide.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      clone.dataset.clone = 'true';
      frag.appendChild(clone);
    }
    track.appendChild(frag);

    let offset = 0;
    let halfWidth = 1;
    let stepSize = 360;
    let userPaused = reducedMotion();
    let hoverPaused = false;
    let focusPaused = false;
    let dragging = false;
    let dragStartX = 0;
    let dragStartOffset = 0;
    let lastTime = 0;
    const SPEED_PX_PER_SEC = 34;

    const measure = () => {
      const first = origSlides[0];
      const gap = parseFloat(getComputedStyle(track).gap || '16') || 16;
      stepSize = (first ? first.getBoundingClientRect().width : 340) + gap;
      halfWidth = Math.max(1, stepSize * origSlides.length);
    };

    const normalize = (val) => {
      let v = val % halfWidth;
      if (v < 0) v += halfWidth;
      return v;
    };

    const render = () => {
      offset = normalize(offset);
      track.style.transform = `translate3d(-${offset.toFixed(2)}px, 0, 0)`;
    };

    const updateToggleUI = () => {
      if (toggleBtn) {
        toggleBtn.setAttribute('aria-pressed', String(userPaused));
        toggleBtn.textContent = userPaused ? 'Play motion' : 'Pause motion';
      }
      if (statusEl) {
        statusEl.textContent = userPaused ? 'Paused · drag or use arrows' : 'Auto-scrolling · hover to pause';
      }
    };

    const tick = (ts) => {
      if (!lastTime) lastTime = ts;
      const dt = Math.min(0.05, (ts - lastTime) / 1000);
      lastTime = ts;
      if (!userPaused && !hoverPaused && !focusPaused && !dragging && !document.hidden) {
        offset += SPEED_PX_PER_SEC * dt;
        render();
      }
      requestAnimationFrame(tick);
    };

    const nudge = (dir) => {
      offset = normalize(offset + dir * stepSize);
      track.style.transition = 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)';
      render();
      setTimeout(() => {
        track.style.transition = '';
      }, 330);
    };

    prevBtn?.addEventListener('click', () => nudge(-1));
    nextBtn?.addEventListener('click', () => nudge(1));
    toggleBtn?.addEventListener('click', () => {
      userPaused = !userPaused;
      updateToggleUI();
    });

    carousel.addEventListener('mouseenter', () => { hoverPaused = true; });
    carousel.addEventListener('mouseleave', () => { hoverPaused = false; });
    carousel.addEventListener('focusin', () => { focusPaused = true; });
    carousel.addEventListener('focusout', () => { focusPaused = false; });

    carousel.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') nudge(-1);
      if (e.key === 'ArrowRight') nudge(1);
    });

    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true;
      dragStartX = e.clientX;
      dragStartOffset = offset;
      viewport.classList.add('is-dragging');
      track.style.transition = '';
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      offset = dragStartOffset - (e.clientX - dragStartX);
      render();
    }, { passive: true });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('is-dragging');
    };
    window.addEventListener('pointerup', endDrag, { passive: true });
    window.addEventListener('pointercancel', endDrag, { passive: true });

    window.addEventListener('resize', () => {
      measure();
      render();
    }, { passive: true });

    measure();
    updateToggleUI();
    render();
    requestAnimationFrame(tick);
  }
}

/* 8. Services Page Mobile Accordion (<= 767px only; desktop stays fully expanded) */
const svcAccBtns = Array.from(document.querySelectorAll('[data-svc-acc]'));
if (svcAccBtns.length > 0) {
  const syncMobileAccordion = () => {
    const isMobile = window.innerWidth < 768;
    svcAccBtns.forEach((btn, idx) => {
      const card = btn.closest('.bento-card');
      if (!card) return;
      if (!isMobile) {
        btn.setAttribute('aria-expanded', 'true');
        btn.disabled = true;
      } else {
        btn.disabled = false;
        const open = card.classList.contains('is-open');
        btn.setAttribute('aria-expanded', String(open));
        if (idx === 0 && !card.dataset.accInit) {
          card.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
        card.dataset.accInit = '1';
      }
    });
  };

  for (const btn of svcAccBtns) {
    btn.addEventListener('click', () => {
      if (window.innerWidth >= 768) return;
      const card = btn.closest('.bento-card');
      if (!card) return;
      const next = !card.classList.contains('is-open');
      card.classList.toggle('is-open', next);
      btn.setAttribute('aria-expanded', String(next));
    });
  }

  window.addEventListener('resize', syncMobileAccordion, { passive: true });
  syncMobileAccordion();
}

/* 9. Progressive Scroll Reveals */
const revealEls = document.querySelectorAll('[data-reveal]');
if (revealEls.length > 0) {
  if (reducedMotion() || typeof IntersectionObserver === 'undefined') {
    for (const el of revealEls) el.classList.add('is-revealed');
  } else {
    document.documentElement.classList.add('has-reveal');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -28px 0px' }
    );
    for (const el of revealEls) io.observe(el);
  }
}

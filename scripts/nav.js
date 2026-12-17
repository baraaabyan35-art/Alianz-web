const toggle = document.querySelector('[data-nav-toggle]');
const drawer = document.querySelector('[data-nav-drawer]');

if (toggle && drawer) {
  const header = document.querySelector('.site-header');
  const bgTargets = document.querySelectorAll('main, footer');
  const mqDesktop = window.matchMedia('(min-width: 768px)');
  const FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const getTrapFocusables = () =>
    [toggle, ...drawer.querySelectorAll(FOCUSABLE)].filter((el) => {
      if (!(el instanceof HTMLElement) || el.closest('[hidden]')) return false;
      const st = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return st.display !== 'none' && st.visibility !== 'hidden' && (r.width > 0 || r.height > 0);
    });

  const setOpen = (open, { restoreFocus = false } = {}) => {
    for (const el of bgTargets) el.inert = open;
    if (open) {
      const beforeWidth = document.body.getBoundingClientRect().width;
      document.documentElement.classList.add('nav-locked');
      document.body.classList.add('nav-locked');
      const delta = Math.round(document.body.getBoundingClientRect().width - beforeWidth);
      if (delta > 0) {
        const pad = `${delta}px`;
        document.body.style.paddingRight = pad;
        if (header) header.style.paddingRight = pad;
      }
      drawer.hidden = false;
      requestAnimationFrame(() => { if (!drawer.hidden) drawer.classList.add('is-open'); });
      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'Close navigation menu');
    } else {
      drawer.classList.remove('is-open');
      drawer.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open navigation menu');
      document.documentElement.classList.remove('nav-locked');
      document.body.classList.remove('nav-locked');
      document.body.style.paddingRight = '';
      if (header) header.style.paddingRight = '';
      if (restoreFocus) toggle.focus();
    }
  };

  toggle.addEventListener('click', () => {
    setOpen(drawer.hidden);
  });

  document.addEventListener('keydown', (event) => {
    if (drawer.hidden) return;
    if (event.key === 'Escape') {
      setOpen(false, { restoreFocus: true });
      return;
    }
    if (event.key === 'Tab') {
      const focusables = getTrapFocusables();
      if (focusables.length === 0) return;
      event.preventDefault();
      const idx = focusables.indexOf(document.activeElement);
      const nextIdx =
        idx === -1
          ? (event.shiftKey ? focusables.length - 1 : 0)
          : (idx + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length;
      focusables[nextIdx].focus();
    }
  });

  drawer.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('.nav-drawer__panel') || target.closest('a[href]')) {
      setOpen(false);
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!drawer.hidden && !drawer.contains(target) && !toggle.contains(target)) {
      setOpen(false);
    }
  });

  const handleViewportChange = (event) => {
    if (!event.matches) return;
    if (!drawer.hidden) {
      setOpen(false);
    } else {
      for (const el of bgTargets) el.inert = false;
    }
  };

  if (typeof mqDesktop.addEventListener === 'function') {
    mqDesktop.addEventListener('change', handleViewportChange);
  }
}

/* Static Client-Side Experience Portfolio (Numbered Pagination) & Home Preview */
const fullRoot = document.querySelector('[data-experience-app]');
const previewRoot = document.querySelector('[data-experience-preview]');

if (fullRoot || previewRoot) {
  const CATEGORY_KEYS = {
    privacy: 'exp_cat_privacy',
    banking: 'exp_cat_banking',
    development: 'exp_cat_development',
    managed: 'exp_cat_managed',
    infrastructure: 'exp_cat_infrastructure',
    consulting: 'exp_cat_consulting',
  };

  const tr = (key, vars) => (typeof window.__alianzT === 'function' ? window.__alianzT(key, vars) : key);
  const getLang = () => (document.documentElement.lang === 'id' ? 'id' : 'en');
  const dataUrl = (fullRoot || previewRoot).getAttribute('data-experience-src') || 'data/experience.json';

  const makeClientBadge = (item) => {
    const wrap = document.createElement('span');
    wrap.className = 'exp-client-mark';
    if (item.logo) {
      const img = document.createElement('img');
      img.src = item.logo;
      img.alt = `${item.client} logo`;
      img.loading = 'lazy';
      img.decoding = 'async';
      wrap.appendChild(img);
    } else {
      wrap.setAttribute('aria-hidden', 'true');
      wrap.textContent = item.clientShort || item.client.slice(0, 3).toUpperCase();
    }
    return wrap;
  };

  const getTitle = (item) => (getLang() === 'id' ? item.title_id : item.title_en);
  const getCatLabel = (cat) => tr(CATEGORY_KEYS[cat] || cat);

  const sortProjects = (list, mode = 'newest') => {
    const copy = [...list];
    if (mode === 'oldest') {
      return copy.sort((a, b) => (a.startYear - b.startYear) || (a.endYear - b.endYear) || a.id.localeCompare(b.id));
    }
    if (mode === 'client') {
      return copy.sort((a, b) => a.client.localeCompare(b.client) || (b.endYear - a.endYear));
    }
    if (mode === 'project') {
      return copy.sort((a, b) => getTitle(a).localeCompare(getTitle(b)));
    }
    return copy.sort((a, b) => (b.endYear - a.endYear) || (b.startYear - a.startYear) || a.id.localeCompare(b.id));
  };

  const renderPreview = (projects) => {
    if (!previewRoot) return;
    const featured = sortProjects(projects.filter((p) => p.featured), 'newest').slice(0, 6);
    const frag = document.createDocumentFragment();
    for (const item of featured) {
      const card = document.createElement('article');
      card.className = 'exp-prev-card';

      const top = document.createElement('div');
      top.className = 'exp-prev-card__top';

      const clientWrap = document.createElement('div');
      clientWrap.className = 'exp-prev-card__client';
      clientWrap.appendChild(makeClientBadge(item));
      const clientName = document.createElement('span');
      clientName.className = 'exp-prev-card__client-name';
      clientName.textContent = item.client;
      clientWrap.appendChild(clientName);

      const year = document.createElement('span');
      year.className = 'exp-year-pill';
      year.textContent = item.year;

      top.append(clientWrap, year);

      const title = document.createElement('h3');
      title.className = 'exp-prev-card__title';
      title.textContent = getTitle(item);

      const cat = document.createElement('span');
      cat.className = 'exp-cat-indicator';
      cat.setAttribute('data-cat', item.category);
      const dot = document.createElement('span');
      dot.className = 'exp-cat-dot';
      dot.setAttribute('aria-hidden', 'true');
      cat.append(dot, document.createTextNode(getCatLabel(item.category)));

      card.append(top, title, cat);
      frag.appendChild(card);
    }
    previewRoot.replaceChildren(frag);
  };

  const initFullApp = (projects) => {
    if (!fullRoot) return;

    const searchInput = fullRoot.querySelector('[data-exp-search]');
    const catSelect = fullRoot.querySelector('[data-exp-category]');
    const yearSelect = fullRoot.querySelector('[data-exp-year]');
    const sortSelect = fullRoot.querySelector('[data-exp-sort]');
    const clearBtn = fullRoot.querySelector('[data-exp-clear]');
    const countEl = fullRoot.querySelector('[data-exp-count]');
    const listEl = fullRoot.querySelector('[data-exp-list]');
    const emptyEl = fullRoot.querySelector('[data-exp-empty]');
    const emptyResetBtn = fullRoot.querySelector('[data-exp-empty-reset]');
    const footEl = fullRoot.querySelector('[data-exp-foot]');
    const rangeEl = fullRoot.querySelector('[data-exp-range]');
    const pagerEl = fullRoot.querySelector('[data-exp-pagination]');

    const mqMobile = window.matchMedia('(max-width: 639px)');
    const getPageSize = () => (mqMobile.matches ? 6 : 8);

    let currentPage = 1;

    // Populate year filter (newest -> oldest)
    if (yearSelect) {
      const years = Array.from(new Set(projects.flatMap((p) => {
        const arr = [];
        for (let y = p.startYear; y <= p.endYear; y += 1) arr.push(y);
        return arr;
      }))).sort((a, b) => b - a);

      for (const y of years) {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        yearSelect.appendChild(opt);
      }
    }

    const getFiltered = () => {
      const q = (searchInput?.value || '').trim().toLowerCase();
      const cat = catSelect?.value || 'all';
      const yr = yearSelect?.value || 'all';
      const sortMode = sortSelect?.value || 'newest';

      const filtered = projects.filter((p) => {
        if (cat !== 'all' && p.category !== cat) return false;
        if (yr !== 'all') {
          const yNum = Number(yr);
          if (yNum < p.startYear || yNum > p.endYear) return false;
        }
        if (q) {
          const hay = `${p.title_id} ${p.title_en} ${p.client} ${p.year}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return sortProjects(filtered, sortMode);
    };

    const makeIconChevron = (dir) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '15');
      svg.setAttribute('height', '15');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2.2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', dir === 'prev' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6');
      svg.appendChild(path);
      return svg;
    };

    const renderList = ({ animate = false, scrollToTopIfNeeded = false } = {}) => {
      const matches = getFiltered();
      const pageSize = getPageSize();
      const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
      if (currentPage > totalPages) currentPage = totalPages;

      const hasFilter =
        (searchInput?.value || '').trim() !== '' ||
        (catSelect?.value || 'all') !== 'all' ||
        (yearSelect?.value || 'all') !== 'all' ||
        (sortSelect?.value || 'newest') !== 'newest';

      if (clearBtn) clearBtn.hidden = !hasFilter;

      if (matches.length === 0) {
        if (listEl) listEl.replaceChildren();
        if (emptyEl) emptyEl.hidden = false;
        if (footEl) footEl.hidden = true;
        if (countEl) countEl.textContent = tr('exp_showing_zero');
        return;
      }

      if (emptyEl) emptyEl.hidden = true;
      if (footEl) footEl.hidden = false;

      const startIdx = (currentPage - 1) * pageSize;
      const slice = matches.slice(startIdx, startIdx + pageSize);
      const fromNum = startIdx + 1;
      const toNum = startIdx + slice.length;

      const rangeLabel = tr('exp_showing_range', { from: fromNum, to: toNum, total: matches.length });
      if (countEl) countEl.textContent = rangeLabel;
      if (rangeEl) rangeEl.textContent = rangeLabel;

      const frag = document.createDocumentFragment();
      for (const item of slice) {
        const row = document.createElement('li');
        row.className = 'exp-row';

        // Primary visual hierarchy: Project Name
        const titleCell = document.createElement('div');
        titleCell.className = 'exp-row__title';
        titleCell.textContent = getTitle(item);

        // Secondary: Client mark + name
        const clientCell = document.createElement('div');
        clientCell.className = 'exp-row__client';
        clientCell.appendChild(makeClientBadge(item));
        const clientText = document.createElement('span');
        clientText.className = 'exp-row__client-name';
        clientText.textContent = item.client;
        clientCell.appendChild(clientText);

        // Subtle category dot + text
        const catCell = document.createElement('div');
        catCell.className = 'exp-row__cat';
        const catInd = document.createElement('span');
        catInd.className = 'exp-cat-indicator';
        catInd.setAttribute('data-cat', item.category);
        const dot = document.createElement('span');
        dot.className = 'exp-cat-dot';
        dot.setAttribute('aria-hidden', 'true');
        catInd.append(dot, document.createTextNode(getCatLabel(item.category)));
        catCell.appendChild(catInd);

        // Clean tabular year
        const yearCell = document.createElement('div');
        yearCell.className = 'exp-row__year';
        yearCell.textContent = item.year;

        row.append(titleCell, clientCell, catCell, yearCell);
        frag.appendChild(row);
      }

      if (listEl) {
        listEl.replaceChildren(frag);
        if (animate) {
          listEl.classList.remove('exp-list--fade');
          void listEl.offsetWidth;
          listEl.classList.add('exp-list--fade');
        }
      }

      // Render numbered pagination
      if (pagerEl) {
        if (totalPages <= 1) {
          pagerEl.replaceChildren();
          pagerEl.hidden = true;
        } else {
          pagerEl.hidden = false;
          const pFrag = document.createDocumentFragment();

          const prevBtn = document.createElement('button');
          prevBtn.type = 'button';
          prevBtn.className = 'exp-page-btn exp-page-btn--nav';
          prevBtn.disabled = currentPage <= 1;
          prevBtn.setAttribute('aria-label', tr('exp_page_prev'));
          prevBtn.append(makeIconChevron('prev'), document.createTextNode(tr('exp_page_prev_short')));
          prevBtn.addEventListener('click', () => goToPage(currentPage - 1));
          pFrag.appendChild(prevBtn);

          for (let p = 1; p <= totalPages; p += 1) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'exp-page-btn';
            btn.textContent = String(p);
            btn.setAttribute('aria-label', tr('exp_page_n', { n: p }));
            if (p === currentPage) {
              btn.setAttribute('aria-current', 'page');
              btn.classList.add('is-active');
            }
            btn.addEventListener('click', () => goToPage(p));
            pFrag.appendChild(btn);
          }

          const nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.className = 'exp-page-btn exp-page-btn--nav';
          nextBtn.disabled = currentPage >= totalPages;
          nextBtn.setAttribute('aria-label', tr('exp_page_next'));
          nextBtn.append(document.createTextNode(tr('exp_page_next_short')), makeIconChevron('next'));
          nextBtn.addEventListener('click', () => goToPage(currentPage + 1));
          pFrag.appendChild(nextBtn);

          pagerEl.replaceChildren(pFrag);
        }
      }

      if (scrollToTopIfNeeded) {
        const rect = fullRoot.getBoundingClientRect();
        if (rect.top < 72) {
          fullRoot.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    };

    const goToPage = (pageNum) => {
      if (pageNum === currentPage) return;
      currentPage = Math.max(1, pageNum);
      renderList({ animate: true, scrollToTopIfNeeded: true });
      const activeBtn = pagerEl?.querySelector('[aria-current="page"]');
      if (activeBtn instanceof HTMLElement) activeBtn.focus({ preventScroll: true });
    };

    const resetAll = () => {
      if (searchInput) searchInput.value = '';
      if (catSelect) catSelect.value = 'all';
      if (yearSelect) yearSelect.value = 'all';
      if (sortSelect) sortSelect.value = 'newest';
      currentPage = 1;
      renderList({ animate: true });
      searchInput?.focus();
    };

    searchInput?.addEventListener('input', () => { currentPage = 1; renderList(); });
    catSelect?.addEventListener('change', () => { currentPage = 1; renderList({ animate: true }); });
    yearSelect?.addEventListener('change', () => { currentPage = 1; renderList({ animate: true }); });
    sortSelect?.addEventListener('change', () => { currentPage = 1; renderList({ animate: true }); });
    clearBtn?.addEventListener('click', resetAll);
    emptyResetBtn?.addEventListener('click', resetAll);

    mqMobile.addEventListener('change', () => {
      currentPage = 1;
      renderList();
    });

    window.addEventListener('alianz:langchange', () => renderList());
    renderList();
  };

  fetch(dataUrl)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((payload) => {
      const projects = Array.isArray(payload?.projects) ? payload.projects : [];
      renderPreview(projects);
      initFullApp(projects);
      window.addEventListener('alianz:langchange', () => renderPreview(projects));
    })
    .catch(() => {
      if (fullRoot) {
        const listEl = fullRoot.querySelector('[data-exp-list]');
        if (listEl) {
          const li = document.createElement('li');
          li.className = 'exp-empty';
          li.textContent = tr('exp_load_err');
          listEl.replaceChildren(li);
        }
      }
    });
}

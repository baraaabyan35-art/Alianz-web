/* Premium 3-Step Multi-Step Contact Inquiry Form (Static Frontend Preview) */
const form = document.querySelector('form[data-contact-form]');

if (form) {
  form.noValidate = true;

  const ALLOWED_SERVICES = new Set(['banking', 'cloud', 'solutions', 'consulting', 'support', 'unsure']);
  const SERVICE_LABEL_KEYS = {
    banking: 'svc_opt_banking_t',
    cloud: 'svc_opt_cloud_t',
    solutions: 'svc_opt_solutions_t',
    consulting: 'svc_opt_consulting_t',
    support: 'svc_opt_support_t',
    unsure: 'svc_opt_unsure_t',
  };
  const SCOPE_LABEL_KEYS = {
    new: 'scope_new',
    upgrade: 'scope_upgrade',
    support: 'scope_support',
  };

  const tr = (key, vars) => (typeof window.__alianzT === 'function' ? window.__alianzT(key, vars) : key);

  const cardRoot = form.closest('#inquiry') || document;
  const steps = Array.from(form.querySelectorAll('[data-form-step]'));
  const bars = Array.from(form.querySelectorAll('[data-step-bar]'));
  const stepCounterEl = cardRoot.querySelector('[data-step-counter]');
  const stepTitleEl = form.querySelector('[data-step-title]');
  const preselectBadge = form.querySelector('[data-preselect-badge]');
  const statusEl = form.querySelector('[data-form-status]');

  const serviceInput = form.querySelector('input[name="service"]');
  const scopeInput = form.querySelector('input[name="scope"]');
  const messageInput = form.querySelector('#contact-message');
  const nameInput = form.querySelector('#contact-name');
  const emailInput = form.querySelector('#contact-email');
  const companyInput = form.querySelector('#contact-company');

  const serviceCards = Array.from(form.querySelectorAll('[data-service-card]'));
  const scopePills = Array.from(form.querySelectorAll('[data-scope-pill]'));

  const sumServiceEl = form.querySelector('[data-summary-service]');
  const sumScopeWrap = form.querySelector('[data-summary-scope-wrap]');
  const sumScopeEl = form.querySelector('[data-summary-scope]');
  const sumBriefEl = form.querySelector('[data-summary-brief]');

  let currentStep = 1;

  const setStatus = (type, message) => {
    if (!statusEl) return;
    statusEl.classList.remove('form-status--error', 'form-status--success');
    if (type === 'error') statusEl.classList.add('form-status--error');
    if (type === 'success') statusEl.classList.add('form-status--success');
    statusEl.textContent = message || '';
  };

  const setFieldError = (id, msg) => {
    const errEl = document.getElementById(id);
    if (!errEl) return;
    if (msg) {
      errEl.textContent = msg;
      errEl.hidden = false;
    } else {
      errEl.textContent = '';
      errEl.hidden = true;
    }
  };

  const selectService = (slug, fromQuery = false) => {
    if (!ALLOWED_SERVICES.has(slug)) return;
    if (serviceInput) serviceInput.value = slug;
    for (const card of serviceCards) {
      const active = card.getAttribute('data-service-card') === slug;
      card.setAttribute('aria-checked', String(active));
    }
    setFieldError('contact-service-error', '');
    if (preselectBadge) preselectBadge.hidden = !fromQuery;
    updateSummary();
  };

  const selectScope = (slug) => {
    const next = scopeInput && scopeInput.value === slug ? '' : slug;
    if (scopeInput) scopeInput.value = next;
    for (const pill of scopePills) {
      pill.setAttribute('aria-pressed', String(pill.getAttribute('data-scope-pill') === next));
    }
    updateSummary();
  };

  const updateSummary = () => {
    const svc = serviceInput?.value || '';
    if (sumServiceEl) {
      sumServiceEl.textContent = svc && SERVICE_LABEL_KEYS[svc] ? tr(SERVICE_LABEL_KEYS[svc]) : '-';
    }
    const scp = scopeInput?.value || '';
    if (sumScopeWrap && sumScopeEl) {
      if (scp && SCOPE_LABEL_KEYS[scp]) {
        sumScopeWrap.hidden = false;
        sumScopeEl.textContent = tr(SCOPE_LABEL_KEYS[scp]);
      } else {
        sumScopeWrap.hidden = true;
      }
    }
    if (sumBriefEl && messageInput) {
      const raw = messageInput.value.trim();
      sumBriefEl.textContent = raw.length > 120 ? `${raw.slice(0, 117)}...` : (raw || '-');
    }
  };

  const updateStepChrome = () => {
    const titleKeys = { 1: 'step1_label', 2: 'step2_label', 3: 'step3_label' };
    if (stepCounterEl) stepCounterEl.textContent = tr('step_of', { cur: currentStep });
    if (stepTitleEl) stepTitleEl.textContent = tr(titleKeys[currentStep]);
    bars.forEach((bar, i) => {
      const stepNum = i + 1;
      bar.classList.toggle('is-done', stepNum < currentStep);
      bar.classList.toggle('is-current', stepNum === currentStep);
    });
    updateSummary();
  };

  const goToStep = (nextStep, { focusFirst = false } = {}) => {
    const goingBack = nextStep < currentStep;
    currentStep = Math.max(1, Math.min(3, nextStep));
    steps.forEach((el) => {
      const num = Number(el.getAttribute('data-form-step'));
      const active = num === currentStep;
      el.classList.toggle('is-active', active);
      el.classList.toggle('is-back', active && goingBack);
      el.hidden = !active;
    });
    setStatus('', '');
    updateStepChrome();

    if (focusFirst) {
      const activePanel = steps.find((s) => Number(s.getAttribute('data-form-step')) === currentStep);
      const target = activePanel?.querySelector('button[aria-checked="true"], input:not([type="hidden"]), textarea, button');
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    }
  };

  const validateStep = (stepNum) => {
    if (stepNum === 1) {
      const val = (serviceInput?.value || '').trim();
      if (!ALLOWED_SERVICES.has(val)) {
        setFieldError('contact-service-error', tr('err_service'));
        setStatus('error', tr('err_step'));
        serviceCards[0]?.focus();
        return false;
      }
      setFieldError('contact-service-error', '');
      return true;
    }

    if (stepNum === 2) {
      const val = (messageInput?.value || '').trim();
      if (val.length < 10) {
        messageInput?.setAttribute('aria-invalid', 'true');
        setFieldError('contact-message-error', tr('err_message'));
        setStatus('error', tr('err_step'));
        messageInput?.focus();
        return false;
      }
      messageInput?.removeAttribute('aria-invalid');
      setFieldError('contact-message-error', '');
      return true;
    }

    if (stepNum === 3) {
      let firstBad = null;
      const nameVal = (nameInput?.value || '').trim();
      if (nameVal.length < 2) {
        nameInput?.setAttribute('aria-invalid', 'true');
        setFieldError('contact-name-error', tr('err_name'));
        firstBad = firstBad || nameInput;
      } else {
        nameInput?.removeAttribute('aria-invalid');
        setFieldError('contact-name-error', '');
      }

      const emailVal = (emailInput?.value || '').trim();
      const emailOk = /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/.test(emailVal);
      if (!emailOk) {
        emailInput?.setAttribute('aria-invalid', 'true');
        setFieldError('contact-email-error', tr('err_email'));
        firstBad = firstBad || emailInput;
      } else {
        emailInput?.removeAttribute('aria-invalid');
        setFieldError('contact-email-error', '');
      }

      if (firstBad) {
        setStatus('error', tr('err_step'));
        firstBad.focus();
        return false;
      }
      return true;
    }

    return true;
  };

  // Service cards click & keyboard arrow support
  serviceCards.forEach((card, idx) => {
    card.addEventListener('click', () => {
      const slug = card.getAttribute('data-service-card') || '';
      selectService(slug, false);
    });
    card.addEventListener('keydown', (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % serviceCards.length;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + serviceCards.length) % serviceCards.length;
      if (nextIdx !== -1) {
        e.preventDefault();
        const target = serviceCards[nextIdx];
        selectService(target.getAttribute('data-service-card') || '', false);
        target.focus();
      }
    });
  });

  // Scope pills
  for (const pill of scopePills) {
    pill.addEventListener('click', () => {
      selectScope(pill.getAttribute('data-scope-pill') || '');
    });
  }

  // Live re-validation when invalid
  messageInput?.addEventListener('input', () => {
    if (messageInput.getAttribute('aria-invalid') === 'true' && messageInput.value.trim().length >= 10) {
      messageInput.removeAttribute('aria-invalid');
      setFieldError('contact-message-error', '');
    }
    updateSummary();
  });
  nameInput?.addEventListener('input', () => {
    if (nameInput.getAttribute('aria-invalid') === 'true' && nameInput.value.trim().length >= 2) {
      nameInput.removeAttribute('aria-invalid');
      setFieldError('contact-name-error', '');
    }
  });
  emailInput?.addEventListener('input', () => {
    if (emailInput.getAttribute('aria-invalid') === 'true' && /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/.test(emailInput.value.trim())) {
      emailInput.removeAttribute('aria-invalid');
      setFieldError('contact-email-error', '');
    }
  });

  // Step buttons
  for (const btn of form.querySelectorAll('[data-step-next]')) {
    btn.addEventListener('click', () => {
      if (validateStep(currentStep)) {
        goToStep(currentStep + 1, { focusFirst: true });
      }
    });
  }
  for (const btn of form.querySelectorAll('[data-step-prev]')) {
    btn.addEventListener('click', () => {
      goToStep(currentStep - 1, { focusFirst: true });
    });
  }

  const WA_BASE_URL = 'https://wa.me/6281295836906';

  const buildWhatsAppUrl = () => {
    const svc = serviceInput?.value || '';
    const svcLabel = svc && SERVICE_LABEL_KEYS[svc] ? tr(SERVICE_LABEL_KEYS[svc]) : '-';
    const scp = scopeInput?.value || '';
    const scpLabel = scp && SCOPE_LABEL_KEYS[scp] ? tr(SCOPE_LABEL_KEYS[scp]) : '';
    const nameVal = (nameInput?.value || '').trim();
    const emailVal = (emailInput?.value || '').trim();
    const companyVal = (companyInput?.value || '').trim();
    const briefVal = (messageInput?.value || '').trim();

    const lines = [
      'Halo PT. Alianz Teknologi Mandiri,',
      `Service: ${svcLabel}`,
    ];
    if (scpLabel) lines.push(`Type: ${scpLabel}`);
    lines.push(`Name: ${nameVal}`);
    lines.push(`Email: ${emailVal}`);
    if (companyVal) lines.push(`Company: ${companyVal}`);
    lines.push(`Brief: ${briefVal}`);

    return `${WA_BASE_URL}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  // Final submit (honest WhatsApp handoff — never claims message was already sent)
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validateStep(1)) { goToStep(1); return; }
    if (!validateStep(2)) { goToStep(2); return; }
    if (!validateStep(3)) return;

    const waUrl = buildWhatsAppUrl();
    if (statusEl) {
      statusEl.classList.remove('form-status--error');
      statusEl.classList.add('form-status--success');
      const textNode = document.createTextNode(`${tr('status_valid_ok')} `);
      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'form-status__link';
      link.textContent = tr('status_wa_open');
      statusEl.replaceChildren(textNode, link);
    }

    try {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch {}
  });

  // Pre-select service from validated URL query (?service=cloud)
  const params = new URLSearchParams(window.location.search);
  const querySvc = (params.get('service') || '').trim().toLowerCase();
  if (ALLOWED_SERVICES.has(querySvc)) {
    selectService(querySvc, true);
  }

  // Re-translate dynamic step labels & summary on language toggle
  window.addEventListener('alianz:langchange', () => {
    updateStepChrome();
  });

  goToStep(1);
}

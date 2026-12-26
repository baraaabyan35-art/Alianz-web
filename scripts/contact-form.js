const form = document.querySelector('form[data-contact-form]');

if (form) {
  form.noValidate = true;
  const statusEl = form.querySelector('[data-form-status]') || document.querySelector('[data-form-status]');

  const validators = {
    name: (value) =>
      value.trim().length >= 2 ? '' : 'Enter your full name (at least 2 characters).',
    email: (value) =>
      /^[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,}$/.test(value.trim())
        ? ''
        : 'Enter a valid email address (for example, name@company.com).',
    service: (value) =>
      value.trim() !== '' ? '' : 'Select a service or inquiry topic.',
    message: (value) =>
      value.trim().length >= 10
        ? ''
        : 'Enter a brief message describing your inquiry (at least 10 characters).',
  };

  const getErrorElement = (field) => {
    const describedBy = field.getAttribute('aria-describedby');
    if (describedBy) {
      for (const id of describedBy.split(/\s+/)) {
        const candidate = document.getElementById(id);
        if (candidate && candidate.classList.contains('field-error')) {
          return candidate;
        }
      }
    }
    const fallbackId = field.id ? `${field.id}-error` : `${field.name}-error`;
    return document.getElementById(fallbackId);
  };

  const validateField = (field) => {
    const validate = validators[field.name];
    if (!validate) return true;
    const message = validate(field.value);
    const errorEl = getErrorElement(field);

    if (message) {
      field.setAttribute('aria-invalid', 'true');
      if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
      return false;
    }

    field.removeAttribute('aria-invalid');
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    return true;
  };

  const trackedFields = Object.keys(validators)
    .map((name) => form.elements.namedItem(name))
    .filter((el) => el instanceof HTMLElement);

  const setStatus = (type, message) => {
    if (!statusEl) return;
    statusEl.classList.remove('form-status--error', 'form-status--success');
    if (type === 'error') statusEl.classList.add('form-status--error');
    if (type === 'success') statusEl.classList.add('form-status--success');
    statusEl.textContent = message;
  };

  for (const field of trackedFields) {
    const revalidateIfInvalid = () => {
      if (field.getAttribute('aria-invalid') === 'true') {
        validateField(field);
      }
    };
    field.addEventListener('input', revalidateIfInvalid);
    field.addEventListener('change', revalidateIfInvalid);
  }

  /* Sync interactive service chips with select control */
  const serviceSelect = form.elements.namedItem('service');
  const serviceChips = Array.from(form.querySelectorAll('[data-service-chip]'));
  const syncChips = (val) => {
    for (const chip of serviceChips) {
      chip.setAttribute('aria-pressed', String(chip.getAttribute('data-service-chip') === val));
    }
  };
  if (serviceSelect instanceof HTMLSelectElement && serviceChips.length > 0) {
    for (const chip of serviceChips) {
      chip.addEventListener('click', () => {
        const val = chip.getAttribute('data-service-chip') || '';
        serviceSelect.value = val;
        syncChips(val);
        validateField(serviceSelect);
      });
    }
    serviceSelect.addEventListener('change', () => syncChips(serviceSelect.value));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const invalidFields = [];
    for (const field of trackedFields) {
      if (!validateField(field)) {
        invalidFields.push(field);
      }
    }

    if (invalidFields.length > 0) {
      const count = invalidFields.length;
      setStatus(
        'error',
        `Please fix ${count} highlighted ${count === 1 ? 'field' : 'fields'} before submitting.`
      );
      invalidFields[0].focus();
      return;
    }

    setStatus(
      'success',
      'Validation complete. Because this is a static frontend without a backend mail server, no message was transmitted. Connect a form endpoint or reach PT. Alianz Teknologi Mandiri through our Jakarta Selatan support channels.'
    );
    form.reset();
    syncChips('');
  });
}

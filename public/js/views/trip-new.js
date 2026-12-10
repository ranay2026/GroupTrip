// S3: create a trip.
import { el, clear } from '../lib/dom.js';
import { validTripName } from '../lib/validate.js';
import { LIMITS } from '../lib/limits.js';
import { counter } from '../lib/format.js';
import { tripAction } from '../api.js';
import { navigate } from '../router.js';
import { toast } from '../page.js';
import { signInUrl } from '../auth.js';
import { markDirty } from '../components/view-kit.js';

export function render(root) {
  clear(root);
  const name = el('input', { type: 'text', id: 'trip-name', name: 'name', autocomplete: 'off', 'aria-describedby': 'name-count', 'aria-required': 'true' });
  const hint = el('input', { type: 'text', id: 'trip-hint', name: 'destinationHint', autocomplete: 'off', 'aria-describedby': 'hint-help' });
  const count = el('p', { class: 'help', id: 'name-count' }, counter(0, LIMITS.tripName));
  const nameError = el('p', { class: 'error-text', id: 'name-error', hidden: true });
  const formError = el('p', { class: 'error-text', id: 'form-error', role: 'alert', hidden: true });
  const btn = el('button', { type: 'submit', class: 'btn' }, 'Create trip');
  name.addEventListener('input', () => { count.textContent = counter(name.value.length, LIMITS.tripName); });
  const form = el('form', { novalidate: 'true' },
    el('div', { class: 'field' },
      el('label', { for: 'trip-name' }, 'Trip name (required)'), name, count, nameError),
    el('div', { class: 'field' },
      el('label', { for: 'trip-hint' }, 'Destination idea (optional)'), hint,
      el('p', { class: 'help', id: 'hint-help' }, 'A rough idea is fine. The group decides later.')),
    formError,
    el('div', { class: 'card-actions' }, btn, el('a', { class: 'btn secondary', href: '#/trips' }, 'Cancel')));
  markDirty(form);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const check = validTripName(name.value);
    if (!check.ok) {
      nameError.textContent = 'Error: Give your trip a name (up to 80 characters).';
      nameError.hidden = false;
      name.setAttribute('aria-invalid', 'true');
      name.setAttribute('aria-describedby', 'name-count name-error');
      name.focus();
      return;
    }
    nameError.hidden = true;
    formError.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Creating...';
    try {
      const body = { name: check.value };
      const h = hint.value.trim();
      if (h) body.destinationHint = h;
      const res = await tripAction('create_trip', body);
      toast('Trip created. Invite your friends.');
      navigate(`#/trip/${res.tripId}`);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Create trip';
      if (err.code === 'wrong_state') {
        window.location.assign(signInUrl('#/trips/new', 'reason=name'));
        return;
      }
      formError.textContent = "Error: We couldn't create the trip. Try again.";
      formError.hidden = false;
    }
  });
  root.appendChild(el('div', {}, el('h1', { id: 'page-title', tabindex: '-1' }, 'Create a trip'), form));
}

// Prices always go through here so the exact Frankfurter disclosure sits under every converted price.
import { el } from '../lib/dom.js';
import { describePrice, formatPrice } from '../lib/money.js';

export function userLocale() {
  return (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
}

function formatOriginal(amount, currency, locale) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

const BASIS = { per_person: 'per person', group_total: 'total for group' };

/**
 * One price. Returns { node, disclosure } where disclosure is the exact sentence (or null).
 * option may be a DB row (snake_case) or a log snapshot (camelCase). rates = { rateDate, rates } from /api/fx.
 * ratesFailed = true when the exchange rate could not be loaded at all.
 */
export function priceParts(option, { rates = null, ratesFailed = false, showBasis = false, locale = userLocale() } = {}) {
  const desc = describePrice(option, rates, locale);
  const basisKey = option.priceBasis ?? option.price_basis;
  const basis = showBasis && BASIS[basisKey] ? ` ${BASIS[basisKey]}` : '';
  let shown;
  if (desc.currency !== 'USD' && desc.amountUsd == null) {
    const original = formatOriginal(desc.amountOriginal, desc.currency, locale);
    shown = ratesFailed
      ? `${original}. Price shown unconverted. We couldn't get an exchange rate.`
      : `${original}. USD conversion unavailable for this currency.`;
  } else {
    shown = formatPrice(desc, locale);
  }
  const node = el('span', { class: 'price' }, shown, basis ? el('span', { class: 'muted small' }, basis) : null);
  return { node, disclosure: desc.disclosure, desc, text: shown };
}

/** The disclosure paragraph (plain text, always visible, never only a tooltip). */
export function disclosureNode(sentence) {
  return sentence ? el('p', { class: 'disclosure' }, sentence) : null;
}

/** A price with its disclosure directly beneath it. */
export function priceBlock(option, opts = {}) {
  const { node, disclosure } = priceParts(option, opts);
  return el('div', { class: 'price-block' }, node, disclosureNode(disclosure));
}

/** Unique disclosure sentences for a group of prices (one per distinct rate date). */
export function disclosuresFor(options, opts = {}) {
  const seen = new Set();
  const out = [];
  for (const o of options) {
    const { disclosure } = priceParts(o, opts);
    if (disclosure && !seen.has(disclosure)) {
      seen.add(disclosure);
      out.push(disclosureNode(disclosure));
    }
  }
  return out;
}

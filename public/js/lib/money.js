// Currency conversion, rounding and the Frankfurter disclosure. Pure, no DOM.
// Conversion is done here (never by the API): usd = amount / rate, with base USD. Full precision is kept;
// rounding is for display only and lives only in this file.
// Source of truth: docs/plan/v1-contracts.md sections 6.6, 7.8 and docs/frankfurter.md.

export const DISCLOSURE_TEMPLATE =
  'Converted using the [date] reference rate from Frankfurter. Your bank or card may use a slightly different rate and add fees.';

/** amount / rate (rate = units of the currency per 1 USD). Returns null if the rate is unusable. */
export function toUsd(amount, rate) {
  const a = Number(amount);
  const r = Number(rate);
  if (!Number.isFinite(a) || !Number.isFinite(r) || r <= 0) return null;
  return a / r;
}

/** USD for display: whole dollars above 100, otherwise 2 decimals. Never use the result for filters. */
export function roundUsd(usd) {
  if (!Number.isFinite(usd)) return null;
  return usd > 100 ? Math.round(usd) : Math.round(usd * 100) / 100;
}

/** The exact disclosure sentence. rateDate is 'YYYY-MM-DD' (the Frankfurter `date`, as stored). */
export function disclosureFor(rateDate, locale = 'en-US') {
  const d = new Date(`${rateDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(rateDate)) || Number.isNaN(d.getTime())) return null;
  const text = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(d);
  return DISCLOSURE_TEMPLATE.replace('[date]', text);
}

/**
 * Freezes the USD fields of one option. `fx` = { rateDate, rates: { EUR: 0.93, ... } } or null.
 * Returns { usdAmount, usdSource: 'usd'|'converted'|'manual'|'unavailable', fxRate, rateDate }.
 * 'unavailable' means the option can never be price-filtered (AC-FX-4).
 */
export function freezeUsd(option, fx) {
  const amount = Number(option.priceAmount ?? option.price_amount);
  const currency = String(option.priceCurrency ?? option.price_currency ?? '').toUpperCase();
  const manual = option.manualUsd ?? option.manual_usd ?? null;
  if (currency === 'USD') return { usdAmount: amount, usdSource: 'usd', fxRate: null, rateDate: null };
  const rate = fx && fx.rates && Object.hasOwn(fx.rates, currency) ? Number(fx.rates[currency]) : null;
  if (rate && rate > 0 && fx.rateDate) {
    return { usdAmount: toUsd(amount, rate), usdSource: 'converted', fxRate: rate, rateDate: fx.rateDate };
  }
  if (manual != null && Number(manual) > 0) {
    return { usdAmount: Number(manual), usdSource: 'manual', fxRate: null, rateDate: null };
  }
  return { usdAmount: null, usdSource: 'unavailable', fxRate: null, rateDate: null };
}

/**
 * The Budget Keeper per-price object (contract 7.8):
 * { amountOriginal, currency, amountUsd, rateDate, usdSource, disclosure }.
 * Uses the option's frozen fields when present, otherwise converts with `rates` ({ rateDate, rates }).
 * `disclosure` is null unless usdSource is 'converted'.
 */
export function describePrice(option, rates, locale = 'en-US') {
  const frozenSource = option.usdSource ?? option.usd_source ?? null;
  let f;
  if (frozenSource) {
    f = { usdAmount: option.usdAmount ?? option.usd_amount ?? null, usdSource: frozenSource,
      rateDate: option.rateDate ?? option.rate_date ?? null };
  } else {
    f = freezeUsd(option, rates);
  }
  return {
    amountOriginal: Number(option.priceAmount ?? option.price_amount),
    currency: String(option.priceCurrency ?? option.price_currency ?? '').toUpperCase(),
    amountUsd: f.usdAmount,
    rateDate: f.usdSource === 'converted' ? f.rateDate : null,
    usdSource: f.usdSource,
    disclosure: f.usdSource === 'converted' ? disclosureFor(f.rateDate, locale) : null
  };
}

/** Per-person USD for a price (group totals are split across active travelers). Unrounded. */
export function perPersonUsd(usdAmount, priceBasis, activeMembers) {
  if (usdAmount == null) return null;
  if (priceBasis === 'group_total') return activeMembers > 0 ? usdAmount / activeMembers : null;
  return usdAmount;
}

function formatOriginal(amount, currency, locale) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/**
 * Display text, original first: "EUR800 (≈ US$870)" style, for example "€800 (≈ US$870)".
 * USD prices are shown as "US$870" with no conversion note. Unavailable conversions say so.
 * The disclosure is NOT part of this string: render describePrice(...).disclosure next to it.
 */
export function formatPrice(desc, locale = 'en-US') {
  const usdText = (v) => `US$${new Intl.NumberFormat(locale, { maximumFractionDigits: v > 100 ? 0 : 2,
    minimumFractionDigits: v > 100 ? 0 : 2 }).format(roundUsd(v))}`;
  if (desc.currency === 'USD') return usdText(desc.amountOriginal);
  const original = formatOriginal(desc.amountOriginal, desc.currency, locale);
  if (desc.usdAmount == null && desc.amountUsd == null) return `${original}, USD conversion unavailable for this currency`;
  const usd = desc.amountUsd;
  if (desc.usdSource === 'manual') return `${original} (≈ ${usdText(usd)}, not converted)`;
  return `${original} (≈ ${usdText(usd)})`;
}

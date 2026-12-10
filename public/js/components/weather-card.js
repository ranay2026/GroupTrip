// Weather Scout card: typical weather from past years. Never a forecast. Open-Meteo attribution is required.
import { el } from '../lib/dom.js';
import { formatDate } from '../lib/dates.js';
import { userLocale } from './price.js';

const NOTE_TEXT = {
  rain_risk: 'Rain is likely on a good share of days.',
  heat_risk: 'Some days are usually hot.',
  cold_risk: 'Some nights are usually cold.',
};

const CLOUD_TEXT = { mostly_sunny: 'mostly sunny', partly_cloudy: 'partly cloudy', mostly_cloudy: 'mostly cloudy', overcast: 'overcast' };

function range(group, unit) {
  const g = group && group[unit];
  if (!g) return 'not available';
  const sym = unit === 'c' ? '°C' : '°F';
  return `${g.median}${sym} (usually ${g.p25} to ${g.p75}${sym})`;
}

/** weather = decisions.weather (contract 7.7). placeName/dates are optional extras for the heading. */
export function weatherCard(weather, { placeName = '', dateText = '' } = {}) {
  const name = placeName || (weather.place && weather.place.name) || 'this place';
  const label = weather.label || 'Typical for these dates, based on past years. Not a forecast.';
  const cloud = weather.cloud && weather.cloud.meanPct != null
    ? `${Math.round(weather.cloud.meanPct)}%${CLOUD_TEXT[weather.cloud.bucket] ? `, ${CLOUD_TEXT[weather.cloud.bucket]}` : ''}`
    : 'not available';
  const rain = typeof weather.rainChance === 'number' ? `${Math.round(weather.rainChance * 100)}% of days` : 'not available';
  const notes = (weather.notes || []).map((n) => NOTE_TEXT[n]).filter(Boolean);
  const saved = weather.computedAt ? formatDate(String(weather.computedAt).slice(0, 10), userLocale()) : '';
  return el('section', { class: 'card weather', 'aria-labelledby': 'weather-h' },
    el('h3', { id: 'weather-h' }, `Usual weather in ${name}${dateText ? `, ${dateText}` : ''}`),
    el('p', {}, label),
    el('dl', {},
      el('dt', {}, 'Daytime high'), el('dd', {}, `${range(weather.highs, 'c')} / ${range(weather.highs, 'f')}`),
      el('dt', {}, 'Night low'), el('dd', {}, `${range(weather.lows, 'c')} / ${range(weather.lows, 'f')}`),
      el('dt', {}, 'Rain chance'), el('dd', {}, rain),
      el('dt', {}, 'Cloud cover'), el('dd', {}, cloud === 'not available' ? 'Cloud cover: not available' : cloud)),
    weather.summary ? el('p', {}, weather.summary) : null,
    notes.length ? el('ul', {}, notes.map((n) => el('li', {}, n))) : null,
    el('p', { class: 'small muted' },
      el('a', { href: 'https://open-meteo.com/', rel: 'noopener noreferrer' }, weather.attribution || 'Weather data by Open-Meteo.com'),
      '. Open-Meteo data is licensed CC BY 4.0.',
      saved ? ` Saved ${saved}.` : ''));
}

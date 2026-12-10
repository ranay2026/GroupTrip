// POST /api/weather: Weather Scout (JWT + membership). Historical data only, never a forecast. No Claude call.
import { json, runHandler, readJson, badRequest, invalidInput, notFound, ApiError, wrongState } from '../http.mjs';
import { requireUser, requireMember, requireUuid } from '../auth.mjs';
import { validText } from '../../../public/js/lib/validate.js';
import { geocode, sampleWindow, sampleYears, cacheKey, fetchYears, summarize, MIN_YEARS } from '../weather.mjs';

const UNAVAILABLE = () => new ApiError(503, 'upstream_unavailable', 'Weather data is unavailable right now, try later.');

export function createWeatherHandler(deps) {
  return (req, context) => runHandler(deps, 'weather', req, context, { methods: ['POST'] }, async ({ meta }) => {
    const user = await requireUser(deps, req);
    const body = await readJson(req);
    meta.action = typeof body.action === 'string' ? body.action : undefined;
    const tripId = requireUuid(body.tripId, 'tripId');
    const { trip } = await requireMember(deps, user.id, tripId);

    if (body.action === 'geocode') {
      const q = validText(body.query, 100, { min: 2, multiline: false });
      if (!q.ok) throw invalidInput('query', 'Type at least 2 characters.');
      try {
        return json({ matches: await geocode(deps.fetch, q.value) });
      } catch {
        throw UNAVAILABLE();
      }
    }

    if (body.action === 'summary') {
      const decisionId = requireUuid(body.decisionId, 'decisionId');
      const decision = await deps.repo.getDecision(decisionId);
      if (!decision || decision.trip_id !== trip.id) throw notFound();
      const place = decision.place;
      if (!place || !trip.start_date || !trip.end_date) throw wrongState('Pick a place and set the trip dates first.');
      const win = sampleWindow(trip.start_date, trip.end_date);
      const years = sampleYears(deps.now());
      const key = cacheKey(place.latitude, place.longitude, win, years);
      const placeOut = { name: place.name, country: place.country };

      let summary;
      const cached = await deps.repo.getWeatherCache(key);
      if (cached && cached.summary) {
        summary = cached.summary; // historical data never changes: no upstream call
      } else {
        const got = await fetchYears(deps.fetch, { latitude: place.latitude, longitude: place.longitude, win, years });
        if (got.length < MIN_YEARS) throw UNAVAILABLE();
        try {
          summary = summarize(got, win, deps.now());
        } catch {
          throw UNAVAILABLE();
        }
        await deps.repo.upsertWeatherCache(key, summary);
      }
      const weather = { ...summary, place: placeOut };
      await deps.repo.updateDecision(decision.id, { weather });
      return json({ weather });
    }
    throw badRequest('Unknown action.');
  });
}

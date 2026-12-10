// Every external link the project relies on. https only. Rendered by resources.html and the footer.
// Each URL is cited in docs/ (docs/README.md "All sources" or the topic docs).

export const RESOURCES = [
  // Weather
  { group: 'Weather', title: 'Open-Meteo historical weather API documentation', url: 'https://open-meteo.com/en/docs/historical-weather-api' },
  { group: 'Weather', title: 'Open-Meteo geocoding API documentation', url: 'https://open-meteo.com/en/docs/geocoding-api' },
  { group: 'Weather', title: 'Open-Meteo terms of use (free tier is non-commercial, data is CC BY 4.0)', url: 'https://open-meteo.com/en/terms' },
  { group: 'Weather', title: 'Open-Meteo (weather data by Open-Meteo.com)', url: 'https://open-meteo.com/' },
  // Currency
  { group: 'Currency', title: 'Frankfurter API documentation', url: 'https://frankfurter.dev/' },
  { group: 'Currency', title: 'Frankfurter source code on GitHub', url: 'https://github.com/lineofflight/frankfurter' },
  { group: 'Currency', title: 'European Central Bank euro reference exchange rates', url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html' },
  // Login and data
  { group: 'Login and data', title: 'Supabase passwordless email login (magic link) documentation', url: 'https://supabase.com/docs/guides/auth/auth-email-passwordless' },
  { group: 'Login and data', title: 'Supabase signInWithOtp reference', url: 'https://supabase.com/docs/reference/javascript/auth-signinwithotp' },
  { group: 'Login and data', title: 'Supabase redirect URLs documentation', url: 'https://supabase.com/docs/guides/auth/redirect-urls' },
  { group: 'Login and data', title: 'Supabase row-level security documentation', url: 'https://supabase.com/docs/guides/database/postgres/row-level-security' },
  { group: 'Login and data', title: 'Supabase API keys documentation', url: 'https://supabase.com/docs/guides/api/api-keys' },
  { group: 'Login and data', title: 'Supabase custom SMTP documentation', url: 'https://supabase.com/docs/guides/auth/auth-smtp' },
  { group: 'Login and data', title: 'Supabase JavaScript client reference', url: 'https://supabase.com/docs/reference/javascript/introduction' },
  // Hosting and functions
  { group: 'Hosting and functions', title: 'Netlify Functions overview', url: 'https://docs.netlify.com/build/functions/overview/' },
  { group: 'Hosting and functions', title: 'Netlify Functions: get started', url: 'https://docs.netlify.com/build/functions/get-started/' },
  { group: 'Hosting and functions', title: 'Netlify Functions configuration', url: 'https://docs.netlify.com/build/functions/configuration/' },
  { group: 'Hosting and functions', title: 'Netlify environment variables overview', url: 'https://docs.netlify.com/build/environment-variables/overview/' },
  { group: 'Hosting and functions', title: 'Netlify scheduled functions', url: 'https://docs.netlify.com/build/functions/scheduled-functions/' },
  { group: 'Hosting and functions', title: 'Netlify file-based configuration (netlify.toml)', url: 'https://docs.netlify.com/build/configure-builds/file-based-configuration/' },
  // AI
  { group: 'AI', title: 'Anthropic Messages API documentation', url: 'https://docs.anthropic.com/en/api/messages' },
  { group: 'AI', title: 'Anthropic TypeScript SDK on GitHub', url: 'https://github.com/anthropics/anthropic-sdk-typescript' },
  // Build team
  { group: 'How this app was built', title: 'GroupTrip source code on GitHub', url: 'https://github.com/ranay2026/GroupTrip' },
  { group: 'How this app was built', title: 'Claude Code subagents documentation', url: 'https://code.claude.com/docs/en/sub-agents' },
  { group: 'How this app was built', title: 'Claude Code skills documentation', url: 'https://code.claude.com/docs/en/skills' },
  { group: 'How this app was built', title: 'Guide: how this project was built with Claude Code', url: 'https://claude.ai/artifact/NTCut33EUofio3qY7ZNCXQ' },
  // Research behind the planning rules
  { group: 'Research behind group planning', title: 'Experian: financial stress of traveling with friends', url: 'https://www.experian.com/blogs/ask-experian/survey-financial-stress-of-traveling-with-friends/' },
  { group: 'Research behind group planning', title: 'Charles Schwab: avoid awkward money moments on a group trip', url: 'https://www.schwab.com/learn/story/how-to-avoid-awkward-money-moments-on-group-trip' },
  { group: 'Research behind group planning', title: 'Nasdaq: secrets to surviving group travel with different budgets', url: 'https://www.nasdaq.com/articles/7-secrets-to-surviving-group-travel-with-different-budgets' },
  { group: 'Research behind group planning', title: 'University of Minnesota Extension: best methods for making group decisions', url: 'https://extension.umn.edu/community/community-development/leadership-skill-building/best-methods-for-making-group-decisions' },
  { group: 'Research behind group planning', title: 'Nielsen Norman Group: dot voting', url: 'https://www.nngroup.com/articles/dot-voting/' },
  { group: 'Research behind group planning', title: 'Mountain Goat Software: four quick ways to gain or assess team consensus', url: 'https://www.mountaingoatsoftware.com/blog/four-quick-ways-to-gain-or-assess-team-consensus' },
  // Research behind booking windows
  { group: 'Research behind booking windows', title: 'Kayak: how far in advance to book a flight', url: 'https://www.kayak.com/news/how-far-in-advance-to-book-a-flight' },
  { group: 'Research behind booking windows', title: 'The Points Guy: best time to book a flight', url: 'https://thepointsguy.com/guide/best-time-to-book-a-flight' },
  { group: 'Research behind booking windows', title: 'Thrifty Traveler: best time to book flights', url: 'https://thriftytraveler.com/guides/best-time-to-book-flights' },
  { group: 'Research behind booking windows', title: 'Lonely Planet: best time to book a flight', url: 'https://www.lonelyplanet.com/articles/best-time-to-book-a-flight' },
  { group: 'Research behind booking windows', title: 'Kayak: best time to book a rental car', url: 'https://www.kayak.com/news/best-time-to-book-a-rental-car/' },
  { group: 'Research behind booking windows', title: 'NerdWallet: best time to rent a car', url: 'https://www.nerdwallet.com/article/travel/best-time-to-rent-car' },
  { group: 'Research behind booking windows', title: 'Nasdaq: best time to book vacation rentals', url: 'https://www.nasdaq.com/articles/best-time-book-vacation-rentals-2025' },
  { group: 'Research behind booking windows', title: 'Yellowstone National Park Lodges: advance reservation window', url: 'https://www.yellowstonenationalparklodges.com/advanced-reservation-window/' },
  { group: 'Research behind booking windows', title: 'Xanterra: dos and don’ts of reserving a national park lodge', url: 'https://www.xanterra.com/stories/dos-and-donts-of-reserving-a-national-park-lodge/' },
  { group: 'Research behind booking windows', title: 'REI: how to get national park reservations', url: 'https://www.rei.com/blog/camp/how-to-get-national-park-reservations' },
];

/** Group the list for rendering, keeping the order groups first appear. */
export function groupResources(list = RESOURCES) {
  const groups = new Map();
  for (const r of list) {
    if (!groups.has(r.group)) groups.set(r.group, []);
    groups.get(r.group).push(r);
  }
  return [...groups.entries()].map(([group, items]) => ({ group, items }));
}

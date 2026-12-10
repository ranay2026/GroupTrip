---
name: vanilla-frontend
description: "GroupTrip front-end conventions for plain HTML/CSS/JS with no framework or build step: file layout, Supabase client use, calling /api functions, and safe rendering. Use when writing or reviewing front-end code."
---

# Vanilla front-end conventions

**Used by:** `frontend-developer`, `ux-designer`

**Layout**
```
public/
  index.html        landing + sign-in
  app.html          signed-in app shell
  demo.html         public read-only demo trip
  css/main.css
  js/main.js        entry (ES module)
  js/supabase.js    creates the client with the PUBLISHABLE key only
  js/api.js         fetch wrappers for /api/* (adds Authorization: Bearer <access_token>)
  js/views/*.js     one module per screen
  js/lib/*.js       pure helpers (formatting, dates). These are unit-tested.
```

**Rules**
- ES modules via `<script type="module">`. No bundler, no framework.
- supabase-js loaded as an ES module from a pinned CDN version.
- Only the Supabase **publishable/anon** key may appear in the browser. Never any secret, and never ANTHROPIC_API_KEY.
- All Claude, weather and currency calls go to `/api/*`. Never call api.anthropic.com from the browser.
- Render user and agent text with `textContent` or `createElement`. **Never `innerHTML` with untrusted text** (pasted options, agent output, names).
- Every view handles loading, error and empty states (see `docs/ux/`).
- Format money with `Intl.NumberFormat`, and show both currencies with the disclosure (`currency-conversion`).
- Dates: store ISO strings, display with `Intl.DateTimeFormat` in the user's locale.
- Pure functions live in `js/lib/` and get unit tests.

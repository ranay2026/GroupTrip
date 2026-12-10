---
name: accessibility-check
description: "Check a GroupTrip screen or design against WCAG 2.2 AA essentials. Use when designing, building or testing UI."
---

# Accessibility check (WCAG 2.2 AA essentials)

**Used by:** `ux-designer`, `frontend-developer`, `qa-tester`

- [ ] Semantic HTML: one `h1`, ordered headings, `main`/`nav`/`form`, real `button`s and links.
- [ ] Every input has a visible `<label>`. Errors are tied with `aria-describedby` and announced.
- [ ] Fully usable by keyboard. Visible focus. No traps. Logical tab order.
- [ ] Text contrast ≥ 4.5:1 (≥ 3:1 for large text and UI components).
- [ ] Never color alone: score tables and veto states also use text or icons.
- [ ] Tables (score table) use `<th scope>` and a `<caption>`.
- [ ] Dynamic updates (votes arriving, agent replies) use a polite `aria-live` region.
- [ ] Targets ≥ 24×24 CSS px. Works at 320 px width and 200% zoom.
- [ ] `prefers-reduced-motion` respected.
- [ ] Every page has a `lang` attribute and a descriptive `<title>`.

Report as pass / fail per item, with the element and a fix.

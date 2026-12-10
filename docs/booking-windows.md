# Typical Booking Windows

The researcher agent uses these windows to set each decision's **"decide by" date** and the **priority order** on the decision board. Sources often disagree, so the app uses conservative ranges (book earlier when unsure) and favors refundable bookings.

## Summary table

| Item | Typical sweet spot | Book earlier when… | Inventory risk |
|---|---|---|---|
| **Limited-inventory stays** (national-park lodges, historic or unique lodging, popular vacation rentals) | **As soon as booking opens**. Many park lodges open **13 months** ahead, and some weeks sell out within hours. | Always | Very high |
| **Vacation rentals** (whole house for the group) | 6–12 months for peak season | Large group, summer or holidays | High (few large units) |
| **International flights** | ~2–5 months (The Points Guy: 3–5 months). Kayak's 2026 data shows later dips, but peak season favors early booking. | Peak season, holidays, multiple travelers on the same flight | Medium (fewer seats at the lowest fare) |
| **Domestic (US) flights** | ~1–3 months: Expedia 2025 says 34–86 days, Google Flights' low is about 38 days, Kayak says 21–30 days | Holidays, summer | Medium |
| **Hotels** | Data conflicts: Citi says 3+ months saves money, Kayak finds prices often *rise* the earlier you book. Book refundable early, then re-check. | Peak events, small towns | Medium |
| **Rental cars** | Book refundable 1–3 months out and re-check. NerdWallet found booking 3 months out cost more on average than 1 week out. Others suggest 3–6 months. | Islands, holidays, minivans or large vehicles | Low–medium (high on islands) |
| **Timed-entry tickets / popular tours** | When release opens (often 1–6 months) | Famous sites | High for specific slots |
| **Campsites** (national parks) | Often open ~6 months ahead | Summer weekends | Very high |

## Priority order for the decision board

The researcher ranks decisions by **(inventory risk) × (how much other decisions depend on it)**:

1. **Trip Charter** (shape, window, length, budget band). Everything depends on it.
2. **Exact dates.**
3. **Limited-inventory stays**, if the charter includes one.
4. **Main lodging** (vacation rental or hotel base), especially for large groups.
5. **Long-haul / international flights.**
6. **Domestic flights or trains between cities.**
7. **Timed-entry tickets and must-do tours.**
8. **Rental car.**
9. Restaurants and flexible activities.

## Setting "decide by" dates

```
decide_by = min(
  trip_start − window_start_days − buffer,   // buffer ≈ 7 days for group voting
  booking_opens_date + 1 day                  // for limited-inventory items
)
```

- If `decide_by` is already past, flag the decision **urgent** and shorten its voting window to 48h.
- Default windows (days before trip start, conservative):
  - limited-inventory stay = when booking opens (often 395 days)
  - vacation rental = 180
  - international flight = 120
  - domestic flight = 60
  - hotel = 60
  - timed tickets = 45
  - rental car = 30
- Always show the source and say these are *typical* windows, not guarantees.

## Sources

- Expedia 2025 Air Hacks report (via Deseret News): https://www.deseret.com/lifestyle/2025/05/01/best-times-to-book-a-flight
- Thrifty Traveler on Google Flights data: https://thriftytraveler.com/guides/best-time-to-book-flights
- The Points Guy, best time to book a flight: https://thepointsguy.com/guide/best-time-to-book-a-flight
- Kayak, how far in advance to book a flight: https://www.kayak.com/news/how-far-in-advance-to-book-a-flight
- Lonely Planet, best time to book a flight: https://www.lonelyplanet.com/articles/best-time-to-book-a-flight
- AAA, ideal times to book flights, hotels, cars, cruises and campsites: https://cluballiance.aaa.com/the-extra-mile/advice/travel/ideal-times-to-book
- Kayak, best time to book a rental car: https://www.kayak.com/news/best-time-to-book-a-rental-car/
- NerdWallet, rental cars in advance vs. last minute: https://www.nerdwallet.com/article/travel/best-time-to-rent-car
- Booking.com, rental car tips: https://www.booking.com/articles/tips-rent-car-lower-price.html
- Citi, how far in advance to book a hotel: https://aem.citi.com/credit-cards/travel-guide/how-far-out-can-you-book-hotel-room
- Nasdaq, best time to book vacation rentals (2025): https://www.nasdaq.com/articles/best-time-book-vacation-rentals-2025
- Yellowstone National Park Lodges, advance reservation window (13 months): https://www.yellowstonenationalparklodges.com/advanced-reservation-window/
- Xanterra, dos and don'ts of reserving a national park lodge: https://www.xanterra.com/stories/dos-and-donts-of-reserving-a-national-park-lodge/
- REI, getting reservations at popular national parks: https://www.rei.com/blog/camp/how-to-get-national-park-reservations

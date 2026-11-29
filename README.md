# Alchimie Platform

The Alchimie platform: homepage, catalogue, journal, Soul Profile, community and membership, together with the Journey App and Account pages.

## Pages
- `Alchimie Platform v2.dc.html`: the main platform (home, catalogue, journal, profile, community, membership)
- `Alchimie Journey App.dc.html`: Soulful Journey matchmaking app
- `Alchimie Account.dc.html`: account and membership plans
- `Alchimie Offerings.dc.html`: the two signature offerings (Earth to Heart retreat, The Alchimie Immersion) with enquiry and waiting-list forms

## Supporting files
- `venues.js`: the stay library (generated from `alchimie_stay_library.xlsx`)
- `alchimie-i18n.js`: EN / IT copy
- `support.js`: runtime that renders the `.dc.html` pages
- `manifest.webmanifest`, `sw.js`, `assets/`: app icons, logos and photos

## Run locally
Serve the folder with any static server and open `index.html`:

```
npx serve .
```

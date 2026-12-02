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

## Form delivery

Set the `listEndpoint` property on the Offerings page for retreat enquiries, waiting-list entries and its newsletter form. Set it on the Platform page for its newsletter form. The recipient must accept JSON POST requests and return a 2xx status after accepting a submission. A cross-origin recipient must allow the site origin and the JSON content type through CORS. With the default empty endpoint, visitors keep their input and can contact hello@alchimie.co.

## Run locally
Serve the folder with any static server and open `index.html`:

```
npx serve .
```

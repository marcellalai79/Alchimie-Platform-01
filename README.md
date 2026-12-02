# Alchimie Platform

The Alchimie platform: homepage, catalogue, journal, Soul Profile, community and membership, together with the Journey App and Account pages.

[Open the live platform](https://alchimiejourney.com)

## Pages
- `index.html` serves the main platform at `/` (home, catalogue, journal, profile, community, membership). The build also publishes it at the original `Alchimie Platform v2.dc.html` URL for existing bookmarks.
- `Alchimie Journey App.dc.html`: Soulful Journey matchmaking app
- `Alchimie Account.dc.html`: account and membership plans
- `Alchimie Offerings.dc.html`: the two signature offerings (Earth to Heart retreat, The Alchimie Immersion) with enquiry and waiting-list forms

## Supporting files
- `venues.js`: the stay library (generated from `alchimie_stay_library.xlsx`)
- `alchimie-i18n.js`: EN / IT copy
- `support.js` renders the DC templates. The Hosting build bundles it with the pinned React and React DOM files in `vendor/react-18.3.1/` so these scripts load from the site's own domain.
- `manifest.webmanifest`, `sw.js`, `assets/`: app icons, logos and photos

## Form delivery

To use a custom recipient in place of Supabase, set the `listEndpoint` property on the Offerings page for retreat enquiries, waiting-list entries and its newsletter form. Set it on the Platform page for its newsletter form. The recipient must accept JSON POST requests and return a 2xx status after accepting a submission. A cross-origin recipient must allow the site origin and the JSON content type through CORS. When neither recipient is configured, visitors keep their input and can contact info@alchimiejourney.com.

## Run locally

Build the public files and serve the output on loopback. Node.js and Python 3 are sufficient for this preview.

```sh
node scripts/build-hosting.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/hosting
```

Open `http://127.0.0.1:8080/`. Without Supabase variables the forms offer a contact address. To preview connected submissions, export the public configuration below before building.

## Supabase database

The Offerings enquiries, waiting-list entries and the Platform and Offerings newsletter forms use `public.submit_enquiry`. Accepted records are stored in `alchimie_private.form_submissions`. An administrator can read them through the Supabase SQL Editor. The public website has permission to submit records. Email notifications and the prototype's account and Journey App state are separate from this integration.

For a new Supabase Free project with the Data API enabled, run [the SQL migration](supabase/migrations/20261202000000_form_submissions.sql) once in the project's SQL Editor. The Alchimie project in the chiasoulhome organization already has this schema. [Alchimie Supabase dashboard](https://supabase.com/dashboard/project/gloldwwmnxfxmuarhwvf)

Run `node --test tests/submissions.test.cjs` to check the client contract and retry behavior. The [database checks](supabase/tests/form_submissions.sql) exercise the RPC and role permissions inside a transaction that rolls back.

## Deploy through GitHub Actions

Pull requests to `main` validate the static site and database migrations. Pushing to `main` applies pending Supabase migrations, deploys to Firebase Hosting and checks the published files. The same release can be started from the Actions tab. Configure the `production` environment before the first deployment. [GitHub Actions setup and operations](docs/github-actions.md)

## Deploy to Firebase Hosting on Spark

The default Alchimie project is `alchimie-platform-01` on Spark. This repository configures classic Firebase Hosting for static files. Install the Firebase CLI and authenticate the account that manages the target project. [Firebase Hosting setup](https://firebase.google.com/docs/hosting/quickstart) · [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)

After applying the Supabase migration, set the public project URL and publishable key from the project's Connect dialog in the deployment shell. A legacy `SUPABASE_ANON_KEY` with role `anon` is also supported. The generated browser configuration is public. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

```sh
export SUPABASE_URL='https://YOUR_PROJECT_REF.supabase.co'
export SUPABASE_PUBLISHABLE_KEY='YOUR_PUBLISHABLE_KEY'
```

On the original deployment checkout, `. ./.env.hosting.local` loads both variables. A fresh checkout needs the values from the Supabase dashboard.

```sh
firebase login
firebase deploy --only hosting --project alchimie-platform-01
```

Firebase runs the hosting build before uploading. The build stages the public pages, runtime scripts and images in `dist/hosting/`, then generates `alchimie-config.js` there. Open the Hosting URL printed by the CLI and follow both offering links from the platform.

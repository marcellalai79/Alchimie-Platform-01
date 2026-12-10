# Alchimie Platform

Alchimie brings together the founder’s retreats and journeys, The Conversation, the Earth to Heart book and the Journal. The public site is available in English and Italian.

[Open the live platform](https://alchimiejourney.com)

## Pages

- The homepage at `/` includes The Conversation. The Journal index at `/journal/` uses the same template in `apps/web/home/`.
- At `/offers/`, the template in `apps/web/offers/` presents Earth to Heart and The Alchimie Immersion. Each has a place-request form and a waiting list. A place request initiates contact with the founder.
- At `/book/`, the template in `apps/web/book/` presents the book and its related retreat. Set the optional Hosting build variable `BOOK_AMAZON_URL` to the official Amazon product URL when the book goes on sale.
- Journal articles have separate English and Italian URLs. The shared header links to `/catalog/` when the catalogue has a published entry. Historical URLs lead to the corresponding section and preserve the selected language and offer fragment.

## Repository layout

| Source | Purpose |
| --- | --- |
| `apps/web/` | Public page templates, Journal rendering, catalogue, navigation, forms, PWA, runtime and site assets. |
| `apps/admin/` | Private administration site. `auth/` handles sign-in, `inbox/` displays submissions, and `cms/` contains the bilingual editors and the catalogue manager (`catalogue.js`). |
| `shared/assets/` | Brand assets used by both sites. |
| `services/notifications/` | Email worker for accepted form submissions. |
| `supabase/` | Database migrations, deployment script and SQL tests. |
| `scripts/`, `tests/` | Hosting build, release checks and Node tests. |

Firebase serves the generated `dist/hosting/` and `dist/admin/` directories. The build maps source files to their public URLs and creates the historical page redirects. See the [contributor guide](AGENTS.md) for the source and build conventions.

## Editorial CMS

In **Content / Contenuti**, administrators can edit Home, Offers, the book, individual offers, the Journal index, articles and custom pages. Saving a draft keeps the current public edition. Publishing or withdrawing editorial content requests a Hosting update. Open **Content → Versions** to check which edition visitors can see. The panel’s **Help / Aiuto** menu includes guides for editors and agents, with downloadable English and Italian copies. [Panel guide](https://back.alchimiejourney.com/#help) · [AI agent guide](https://back.alchimiejourney.com/#help-agents) · [Editorial workflow](docs/administracion.md#contenido-editorial)

## Form delivery

The public site submits retreat requests, waiting-list entries, consultation requests and newsletter signups to Supabase. The founder reviews accepted submissions in the private panel under **Form submissions**. [Panel guide](docs/administracion.md)

A custom `listEndpoint` on the homepage or Offers takes precedence over Supabase. That recipient must accept JSON POST requests, return a 2xx after acceptance and make the submission available for follow-up. A cross-origin recipient must allow the site origin and the JSON content type through CORS. Visitors can retry a failed submission or use the contact address.

## Run locally

Build the public files and serve the output on loopback. Node.js and Python 3 are sufficient for this preview.

```sh
node scripts/build-hosting.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/hosting
```

Open `http://127.0.0.1:8080/`. Without Supabase variables the forms offer a contact address. To preview connected submissions, export the public configuration below before building.

## Supabase database

The browser calls `public.submit_enquiry`. Accepted records and the notification queue live in the private schema. Run the versioned SQL migrations in filename order on a new Supabase Free project with the Data API enabled, or use the GitHub deployment workflow. Administrators can review the records in the SQL Editor. [Migrations](supabase/migrations/) · [Alchimie Supabase dashboard](https://supabase.com/dashboard/project/gloldwwmnxfxmuarhwvf)

Run `node --test tests/submissions.test.cjs` to check the client contract and retry behavior. The [database checks](supabase/tests/form_submissions.sql) exercise the RPC and role permissions inside a transaction that rolls back.

## Deploy through GitHub Actions

Pull requests to `main` validate the static site and database migrations. Pushing to `main` applies pending Supabase migrations, deploys to Firebase Hosting and checks the published files. The same release can be started from the Actions tab. Configure the `production` environment before the first deployment. [GitHub Actions setup and operations](docs/github-actions.md)

## Deploy to Firebase Hosting on Spark

The default Alchimie project is `alchimie-platform-01` on Spark. This repository configures classic Firebase Hosting for static files. Install the Firebase CLI and authenticate the account that manages the target project. [Firebase Hosting setup](https://firebase.google.com/docs/hosting/quickstart) · [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)

After applying the Supabase migrations, set the public project URL and publishable key from the project's Connect dialog in the deployment shell. A legacy `SUPABASE_ANON_KEY` with role `anon` is also supported. The generated browser configuration is public. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

```sh
export SUPABASE_URL='https://YOUR_PROJECT_REF.supabase.co'
export SUPABASE_PUBLISHABLE_KEY='YOUR_PUBLISHABLE_KEY'
```

On the original deployment checkout, `. ./.env.hosting.local` loads both variables. A fresh checkout needs the values from the Supabase dashboard.

```sh
firebase login
firebase deploy --only hosting --project alchimie-platform-01
```

Firebase runs the hosting build before uploading. The build stages the public pages in `dist/hosting/`, the administration interface in `dist/admin/`, and generates `alchimie-config.js` in each output directory. Open the Hosting URL printed by the CLI and follow both offering links from the platform.

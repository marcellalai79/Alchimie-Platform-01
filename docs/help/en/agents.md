# Alchimie backend guide for AI agents

Use the admin panel and its Supabase operations to manage editorial content, request forms, visitor enquiries, the catalogue and email campaigns. Identify the record and the requested outcome. Confirm the result in the public site, inbox or message history as appropriate.

## Use the authorised session

Open the requested section in the authorised admin tab. Supabase Auth identifies the account. The admin RPCs check that its UUID belongs to `alchimie_private.platform_admins`. The panel calls `admin_is_authorized()` when restoring the session. If access has expired or is denied, use the normal sign-in or ask the operator to restore access. In panel code, `rpc(name, body)` in `apps/admin/api.js` uses that tab’s session.

Use the records and actions covered by the request. For example, testing an editorial draft needs access to Content. Publishing, withdrawing, sending email and changing access have separate effects and each needs to be within the requested work. Let the panel handle the credentials. Keep passwords, tokens, database connection strings, complete drafts and visitor records out of logs, screenshots and handovers. For editorial evidence, record the item key, block ID, locale, revision and the relevant short excerpt.

## Read and save an editorial draft

1. Open [Content](https://back.alchimiejourney.com/#cms). For a known record call `admin_cms_versions(item_kind, item_key)`. To discover an unknown key, find the row in `admin_list_cms_items()` by `kind` and `item_key`. Record its `revision` and compare `draft` with `published` before editing.
2. Copy the full draft. Change the requested fields and review both `en` and `it`. Preserve the other fields, reserved routes, offer and edition IDs, block IDs and parent links. Blocks in the same list share their structure across languages. Their array order determines sibling order.
3. Call `admin_save_cms_item(item_kind, item_key, expected_revision, document, action)` with the revision you read, the full draft as `document` and `draft` as the action. Use revision `0` to create a new item. Take the next revision from the returned row.
4. On `PT409`, reload the row and compare the latest draft to the one you started from. Reapply compatible edits and resolve overlapping changes with the editor. After an interrupted response, check the stored result before retrying.

In **Versions**, **Preview** opens the saved draft in either language for read-only inspection. For an archived editorial page, **Restore draft** calls `admin_save_cms_item` with `item_kind = page`, its `item_key`, the current `expected_revision`, `document = null` and `action = restore`. Publication is a separate action. A confirmed **Delete permanently** calls `admin_delete_archived_page(page_key, expected_revision)` and removes the archived page and its publication history. Previously published addresses stay reserved.

To discard confirmed changes to an existing publication, call `admin_discard_cms_draft(item_kind, item_key, expected_revision, layout_kind)`. Set `layout_kind` to the item kind, or to `journal` for the Journal index on `home/home`. This replaces the selected layout’s saved draft in both languages with its latest CMS publication. The public edition and its history keep their version. For a custom page with no current publication, **Move to trash** calls `admin_save_cms_item` with `item_kind = page`, its key and current revision, `document = null` and `action = archive`.

On a published custom page, **Withdraw from website** and **Move to trash** both show affected links and redirect sources. After confirmation they call `admin_withdraw_page(page_key, expected_revision, document, action, replacement)` with the saved draft and the chosen destination. Use `unpublish` to keep the page among active drafts or `archive` to move it to the trash.

To place sibling blocks side by side, set `gridSpan` on each block to an integer from 1 to 12. Two consecutive siblings with a span of 6 fill one row. Set `newRow` to `true` to start a fresh row. Both fields are optional and shared across EN and IT. Their defaults are a span of 12 and automatic wrapping. Check the preview at wide and narrow widths before publishing.

## Exercise – Check a page with columns and a form

In **Content**, filter by **Block type → Quote** and enter a phrase from either translation. Check the page and parent in the results before choosing **Edit**. **Block index** shows the position of the same block in the composition.

Choose **Preview** on the block and check its copy in both languages. From the editor the preview uses the current changes. In **Versions → Blocks** it uses the saved edition shown in the list. Use the full page preview to check how the block sits beside its neighbours.

1. Read the **CMS practice page** with `admin_list_cms_items()`. Find `kind = page` and `item_key = cms-practice-page`. In `draft.blocks`, the original photo `water-photo` and quote `editing-note` share the `parentId` value `practice-intro` and span six columns each. Record the current layout of the shared draft before comparing results.
2. In the same draft, find `practice-request`. Read its `moduleKey` and look up that row in `admin_list_request_modules()`. The original exercise uses `cms-practice-form`. Compare the English and Italian draft titles and options with the form displayed inside **Page preview**.
3. Check the photo row on desktop and phone, then try the form with a fictitious address and **Simulate submission**. Record the language, selected width and visible result. Reading the drafts and using the preview is sufficient for this check. If an edit is also requested, save with the `draft` action and read the document again to verify it.

For a reversible edit test, take one field at a time. Append a short test phrase to its existing draft value, save, reopen the record and check the phrase in the intended language. Remove the phrase from the latest draft, save using its current revision, then compare the field, its translation and the public edition with their starting values. A concurrent change to that field needs reconciliation. Keep test text in drafts and record which sections were exercised.

## Publish the requested scope

- **One block.** Call `admin_set_cms_block_publication(item_kind, item_key, expected_revision, document, block_field, block_id, action)` with `publish` or `unpublish`. Use `blocks` for the page and `journalBlocks` for the Journal index. The page and any parent block must already be published. If either is a draft, tell the editor which parent needs publication before proceeding. Withdrawing a block also withdraws its published descendants.
- **Home, Journal, Offers or Book.** Call `admin_set_cms_layout_publication(item_kind, item_key, expected_revision, document, block_field, action)`. Home and Journal both use `home` for kind and key. Select `blocks` for Home or `journalBlocks` for Journal. Offers and Book use their respective lowercase kind and key with `blocks`.
- **An editorial page, article or offer.** Use `admin_save_cms_item` with `publish` for the complete draft. This can restore blocks withdrawn individually. To withdraw an article or offer, use `unpublish`. For a published editorial page, review incoming links and use `admin_withdraw_page(page_key, expected_revision, document, action, replacement)` with `unpublish` and the selected destination or `null`.

A block publication also saves the entire supplied `document` as the new draft. Start from the latest complete draft. Inspect every difference in the selected block, including both translations, position, parent, layout, shared images and native fields. If another pending change in that block would be published with the requested edit, agree its scope with the editor first. Other blocks keep their published values. A native block can have its default position even when the document omits `blocks`.

On Home, `hero` owns the cover photo, captions and `featuredLabel` above the featured offers. The offer action labels belong to `offers`, and the consultation-specific fields and messages belong to `conversation`. Offer cards and Journal stories read the respective published records. Newsletter, footer and shared form labels such as `fieldEmail` publish with the Home layout.

For **The Conversation**, select the native `conversation` block in `home/home`, then edit `en.consultSummary` and `it.consultSummary`. Switch the content language inside the block and reread both versions. The Offers founder section has a separate `consultLink` in each language. Check that link when reviewing a price change and publish its `founder` block in `offers/offers` if it is included in the requested change.

For shared site settings, read `admin_site_settings()`. Start with the latest draft, or the published document, or empty `en`, `it` and `shared` objects. Preserve unrelated overrides. Save with `admin_save_site_settings(expected_revision, document, action)` using `draft` or `publish`. Missing fields use their defaults. An explicitly empty `book.amazonUrl` disables the purchase action. Check `cmsVersions["site_settings/global"]` in the delivered release and open the affected translations.

## Verify the public edition

In **Versions**, **Next automatic check** counts down to the scheduled comparison of published CMS content and media with the Hosting manifest. The schedule runs at minutes 11 and 41 of each UTC hour. **Due now** marks that minute. Use the release status and manifest to confirm delivery.

1. Refresh [Versions](https://back.alchimiejourney.com/#versions). `revision` guards concurrent edits. The save response’s `publication_version` identifies the public edition. Check the stored `published` fields and the row’s edition in `public_cms_content()`. Publishing an identical document can leave the edition number unchanged.
2. Check `admin_cms_release_status()` for delivery progress. When Hosting serves the editorial site, compare the edition with `cmsVersions["kind/item_key"]` in `/media-release.json`. Check `withdrawnRoutes` too. Withdrawing `/offers/` hides offer cards on Home. Open both public translations and verify the edited text, removed block or replacement link. During maintenance the manifest reports `maintenance: true` and the public routes display the notice. In that case report the edition confirmed in the CMS and the visitor-facing maintenance state.
3. After an error, record the operation, HTTP status and SQLSTATE shown by the request, then reread the draft, published fields and release status. A `PT409` requires the latest revision. For HTTP 401 or 403, check the session and admin authorisation. An HTTP 400 with `21000` requires the database error details for diagnosis. One known cause was an unqualified release-queue update rejected by `pg-safeupdate`. Check the deployed migration and reproduce with the same protection on an isolated database. Keep credentials and request bodies out of the report.
4. If the stored edition is correct and Hosting reports a failed or scheduled release, use **Retry publication** in the panel (`admin_retry_cms_release()`) for the requested delivery. Follow the build to completion, then check the manifest and both translations again.

## Reuse editorial media

Read the optional technical fields returned by `admin_list_media_assets`. `width_px` and `height_px` give the dimensions of images and video in pixels, `duration_seconds` gives the running time of video and audio, and `size_bytes` gives the file size in bytes. A missing value means the property is unknown. The panel can also read measurements from an existing file. Send only the supported editorial metadata to the edit RPC.

In [Media library](https://back.alchimiejourney.com/#media), use `admin_list_media_assets` with `archive_filter: active`. Identify a file by `kind` and `path`. Set `sort_order` to values such as `title-asc`, `name-desc`, `largest` or `newest` to order results before pagination. To edit its title and alternative text, call `admin_save_media_asset` with both translations, the revision you read and the `save` action. Reload the record on a revision conflict. The `archive` and `restore` actions change its availability in pickers. Its address stays the same.

In a form document, `media` is an optional ordered list of up to 12 attachments. Each entry contains `kind`, `url`, `en.label` and `it.label`. Publishing requires a valid address and both labels. Older forms can omit this field. Preserve attachments when updating questions.

## Operate request forms and courtesy replies

Use **Preview** in the form or page editor to check labels, attachments and validation. The preview uses the draft, keeps test answers in the open view and simulates confirmation. It creates no inbox entry or courtesy email.

1. Under **Editorial CMS**, open [Request forms](https://back.alchimiejourney.com/#request-modules) or call `admin_list_request_modules()`. Use `admin_save_request_module(module_key, expected_revision, document, action)` with `draft`, `publish` or `unpublish`. Keep field and option IDs stable. Create or edit templates in [Courtesy replies](https://back.alchimiejourney.com/#courtesy). In the form editor, select a template for each language that needs a reply.
2. Place the published module in a `request-form` block using its `moduleKey`. Publishing that block makes it available after Hosting updates. Once placed, the form reads `public_request_module(module_key)` at runtime. Republishing or withdrawing the module affects all its placements.
3. When testing against an isolated backend, use the public form client. It calls `submit_module_request(entry)` with `moduleKey`, the public `moduleRevision`, language in `lang`, email, explicit consent, answers keyed by field ID and a fresh `requestId`. Retry an uncertain submission with the original ID and payload. Give a genuinely new action a new ID.
4. Check the submission reference, translated labels and answers in the inbox. A queued courtesy message keeps its saved recipient and content when the template changes.

## Check the inbox and reply

1. Open [Form submissions](https://back.alchimiejourney.com/#inbox), filter by form or language and match the `request_id`. Open **Reply and history** and check for a courtesy message or an earlier manual reply.
2. Save the reply as a draft. When sending is requested, verify the displayed recipient, subject and message, then confirm. The panel calls `admin_queue_reply(message_id, expected_revision, expected_email)`. If the address changed, reload the request and verify the new recipient before confirming.
3. Refresh the history and report the recorded state. `queued` awaits the worker. `accepted` records the email provider’s acceptance. If a message is in `review`, check its history before sending another copy.

## Publish a catalogue entry or send a campaign

- To edit the shared heading and paragraph above the example resorts, open **Catalogue → Resort introduction**. Read `admin_get_catalogue_intro()` for the draft, published copy and revision. Send both translations to `admin_save_catalogue_intro` with that revision and the requested action, `draft` or `publish`. After publication, check `get_published_catalogue_intro()` and reload the catalogue in each language.
- **Catalogue.** Read the entry and revision in [Catalogue](https://back.alchimiejourney.com/#catalogue). For a real property (`place`), verify its agreement, HTTPS link, location, description and founder’s note in both languages. An `example` uses an image, location and bilingual description. The entry type is fixed at creation. Save with `admin_save_catalogue_item(item_id, expected_revision, item)` and the requested status, `published` or `draft`. Reload `/catalog/` and verify the listing. The website reads current entries through `list_published_catalogue` on each query.
- **Campaigns.** Open [Campaign history](https://back.alchimiejourney.com/#campaigns). Save a draft, preview the selected list with `admin_mail_preview(list_id)` and check its eligible recipient count, language and message. When the send is authorised, confirm the preview. The panel calls `admin_queue_mail(message_id, expected_revision, audience_fingerprint)`. If the audience changes, review the new preview before confirming. Refresh the campaign history to verify the provider status.

## Check code and Hosting locally

Edit sources in `apps/`, shared components or a new migration under `supabase/migrations/`. Run the following commands from the repository root to test navigation against the local seed, including during maintenance.

```sh
node --test tests/*.test.cjs
node scripts/build-hosting.mjs --editorial-preview
node --test tests/navigation.integration.cjs tests/hosting-layout.integration.cjs
```

When finished, run `node scripts/build-hosting.mjs` to restore the visibility configured in `site-visibility.json`. With `maintenance: true`, the public site shows the maintenance notice and the admin panel stays available. To verify the published edition of a test project, set `maintenance: false` in a local copy, configure that project’s public Supabase settings and build with `--public --require-config --sync-cms --sync-media`.

## Legal texts and cookies

In [Legal texts and cookies](https://back.alchimiejourney.com/#legal-content), `admin_legal_content()` returns the draft, publication and revision. When both editions are empty, the panel uses `/legal-defaults.json`. Pass the complete EN/IT document to `admin_save_legal_content(expected_revision, document, action)`. Use `draft` to save and `publish` to request delivery. On `PT409`, preserve local edits and compare them with the saved version. The public release manifest uses the key `legal/legal`.

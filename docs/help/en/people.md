# Using the Alchimie panel

Open the section you need to update the website, reply to a visitor or send a campaign.

## Sign in

1. Open `back.alchimiejourney.com`, choose **EN**, enter the email and password for your authorised account, then select **Sign in**.
2. On your first invitation, follow the link and choose **Save password**. To recover your password, choose **Set or reset your password**, then **Send password link**.
3. On a phone, tap **Menu** for navigation. **EN** and **IT** at the top change the panel language.

## Try all six blocks on the practice page

In [Content](https://back.alchimiejourney.com/#cms), find **CMS practice page** and choose **Edit**. This shared draft contains text, an image, image with text, a quote, a button and a request form. Expand **Page content** to inspect the blocks. Use **Page preview → Desktop** to see how they fit together.

![Desktop preview of the practice page showing the photo and a quote side by side](https://back.alchimiejourney.com/help/images/en-grid.webp)

**Try two columns.** Choose **Continue editing**. Expand the image block and the quote beside it. They have the same **Parent block**, and **Width (columns out of 12)** is **6** on both. Change the photo to **8** and the quote to **4**. Switch between **Desktop** and **Compact mobile** in the preview to see the wide image beside the quote and then above it. For a fresh line with space left on the previous row, turn on **Start a new row** on the block that should move down. Choose **Save draft** before leaving the page.

![Block settings in the editor showing its parent, a width of six columns and the new-row checkbox](https://back.alchimiejourney.com/help/images/en-columns.webp)

**Try the form.** Under **Editorial CMS**, open [Request forms](https://back.alchimiejourney.com/#request-modules) and edit **Practice request form**. It contains short text, long text, a dropdown and a checkbox. In the **Preferred time** field, use **Add option**, enter the English and Italian labels and choose **Save draft**. Name, email and contact consent are included automatically.

![The practice form editor showing the Preferred time dropdown and the Morning option in both languages](https://back.alchimiejourney.com/help/images/en-form.webp)

Return to **CMS practice page** and expand its **Request form** block. The selector points to **Practice request form · Draft**. To add this component to another draft, choose **Insert here** at the desired position, select **Request form** under **Block type**, click **Add block**, then pick the form in the new block. In the page preview the form is identified by its key, `cms-practice-form`. Use **Save draft** for your exercises so the page and form stay in the panel.

## Find a page or a block

1. Open [Content](https://back.alchimiejourney.com/#cms) under **Editorial CMS**. Select the triangle ▸ to the left of a page to see its children. For example, expand **Journal** to see its articles and the blocks on its landing page.
2. Choose **Edit** on the row for the page or block you want. To create a page, choose **New page**.
3. Use **English** and **Italiano** in the editor to review both translations. **Save draft** keeps your edits for the next publication.

## Move, publish or withdraw content

1. To move an editorial page, open **Position in the site** and choose its **Parent**. Lower numbers appear first. **After** and **Before** identify the neighbouring pages.
2. To move a block, change its **Parent block**, or use **Move up** and **Move down** among blocks at the same level. Its children move with it in both languages. Choose **Add child block** to insert a block underneath it.
3. Once the page and parent block are published, use **Publish block** to update just that block. To withdraw it, choose **Withdraw block** or **Withdraw block and children**. Drafts on other branches stay private.
4. **Publish whole page** publishes the entire draft in both languages, including individually withdrawn blocks still in the draft. **Withdraw whole page** withdraws the page and keeps its draft. For an editorial page, review the affected links and choose an optional destination for the old address before confirming.

## Place multiple blocks on one row

In [Content](https://back.alchimiejourney.com/#cms), open the page and choose two blocks with the same **Parent block**. Set **Width (columns out of 12)** to **6** on each and put them next to each other in the block order. For three equal blocks, choose **4** on each. You can also mix widths, for example **8** for text and **4** for a photo.

A block wraps when the remaining columns are too narrow. Select **Start a new row** on the block that should wrap earlier. A width of **12** takes the full row. Children are arranged within their parent. Check **Preview** in both languages and in desktop and mobile views. On small screens blocks stack in reading order. Save the draft, then publish the changed blocks or the whole page.

The editor groups sibling blocks on the same row as soon as you change their widths. On a narrow screen, the blocks stack in reading order.

![The image and quote are open side by side in the editor, both set to six columns under the same text block](https://back.alchimiejourney.com/help/images/en-edit-row.webp)

## Manage and reuse media

1. Under **Editorial CMS**, open [Media library](https://back.alchimiejourney.com/#media). Search by filename or title, or filter by file type, source and status. Search also matches paths, formats and descriptions in either language. Use **Sort by** for title, filename, type, source, update date or size. Sorting includes every result. Files with an unknown size or date appear last when sorted by that value. Open a file to preview it, copy its public URL or edit its English and Italian titles and alternative text.
2. Choose **Upload file** for a JPEG, PNG or WebP up to 5 MiB, or an MP4, WebM, MP3, M4A, Ogg audio file or PDF up to 25 MiB. The uploaded file is public in Storage immediately. Its Alchimie website URL becomes available after the next media sync.
3. When editing an image block, open **Image library** to select a photo. In a button block, use **Choose a file for this link** to link to a PDF, recording or other file. In any block, **Add a file after this block** inserts a neighbouring image or file link. In a text editor, select a word before opening the library to turn it into a link. These choices apply to the draft you are editing.
4. In [Request forms](https://back.alchimiejourney.com/#request-modules), open a form and choose files from the library. Review the English and Italian labels, put the attachments in the order you want, then save the draft. Publishing the form makes the attachments visible above its questions wherever that form is used.
5. **Archive file** removes a file from future selections. Existing pages, forms and shared URLs keep working. To make the file available again, filter by **Archived**, open it and choose **Restore file**.

## Check which edition visitors can see

1. Open [Versions](https://back.alchimiejourney.com/#versions) and select **Page or story**. Look for **Visible on the website** for the edition Firebase serves, **Awaiting publication** for a pending change, and **Absent from the website** after withdrawal.
2. Under **Compare changes**, choose the **Before** and **After** editions, or compare the publication with **Saved draft**. Select the language you want to check. **Refresh** reloads the records.

## Add a request form to a page

1. If you want an automatic reply, open [Courtesy replies](https://back.alchimiejourney.com/#courtesy), choose **Create template** and select **Custom request form** as the reply type. Enter the language, name, subject and message, then choose **Save template**. You can also reuse an existing template in the same language.
2. Under **Editorial CMS**, open [Request forms](https://back.alchimiejourney.com/#request-modules) and choose **Create form**. Enter the EN and IT titles and an optional description. Use **Add field** for short text, long text, a dropdown list or a checkbox. Translate each label and option, select **Required field** where needed and arrange the fields in order. Each form already includes an optional name, a required email address and consent to be contacted.
3. Under **Courtesy email**, choose a template for each language or select **No courtesy email**. Choose **Publish form**. In [Content](https://back.alchimiejourney.com/#cms), open the page, add a **Request form** block, select the form and publish the block or page.
4. **Publish form** updates all pages that use it. **Withdraw form** withdraws it everywhere. To remove it from one page, use **Withdraw block**.

## Read and reply to a submission

Open [Form submissions](https://back.alchimiejourney.com/#inbox). Choose **Request form** in the **Form** filter to find custom form submissions. Open a submission to see contact details and answers. Choose **Reply and history** to check earlier replies, then **Write a reply** for a personal response. Check the address and message with **Review before sending**, then choose **Confirm and send reply**.

## Publish a place in the catalogue

In [Catalogue](https://back.alchimiejourney.com/#catalogue), choose **New place**. Enter the name and complete the location, description and founder’s personal note in EN and IT. Add the property’s HTTPS link and confirm the partner agreement. Set **Catalogue status** to **Published** and choose **Save place**. The public catalogue updates immediately. To withdraw a place, set it back to **Draft** and save.

## Compose email with blocks and columns

In a campaign, reply, courtesy template or signature, open the visual editor. Under **Blocks and columns**, choose the current block to add a paragraph, heading or quotation, move it up or down, or remove it. Use **Undo** to recover a change.

For a new row choose **Column widths out of 12**, for example **8 + 4**, then **Insert row**. Put the cursor in a column and choose **Insert from media library** to insert a photo or a link to a recording or PDF. The picker also works in HTML mode. Use the preview to check the message before saving. To resize an existing column row, select it and choose **Apply to selected row**.

## Prepare and send a campaign

1. Open [Newsletter subscribers](https://back.alchimiejourney.com/#subscribers) to find an address or add a subscriber who has agreed to receive the newsletter. Before adding someone who enquired about a retreat, check their newsletter consent.
2. In [Distribution lists](https://back.alchimiejourney.com/#distribution-lists), choose **Create a list**, then enter a name and language. An automatic list includes current and future subscribers matching its filter. For a smaller group, select the recipients manually, then choose **Save list**.
3. Open [Campaign history](https://back.alchimiejourney.com/#campaigns), choose **New campaign** and enter the list, subject and message. Choose **Review before sending**, check the content and recipient count, then choose **Confirm and send campaign**. The message enters the sending queue. Use **Refresh** in the history to check its progress.

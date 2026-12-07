-- The purchase destination is configured by Hosting. Replace the former
-- share URL only where it is still used as the English button's label.
update alchimie_private.cms_items
set draft = case when draft#>>'{en,buy}' = 'https://a.co/d/034dRHW0'
      then jsonb_set(draft, '{en,buy}', '"Find the book on Amazon"') else draft end,
    published = case when published#>>'{en,buy}' = 'https://a.co/d/034dRHW0'
      then jsonb_set(published, '{en,buy}', '"Find the book on Amazon"') else published end,
    revision = revision + 1
where kind = 'book' and item_key = 'book'
  and (draft#>>'{en,buy}' = 'https://a.co/d/034dRHW0' or published#>>'{en,buy}' = 'https://a.co/d/034dRHW0');

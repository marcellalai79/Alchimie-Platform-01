-- A library edit addresses an asset independently of its placements. The
-- uploaded object and published references are never renamed or deleted.
create table alchimie_private.media_asset_edits (
  kind text not null check (kind in ('storage','site','external')),
  path text not null check (length(path) between 1 and 2048),
  revision integer not null check (revision > 0),
  metadata jsonb,
  updated_at timestamptz not null default now(),
  archived boolean not null default false,
  primary key (kind,path)
);
alter table alchimie_private.media_asset_edits enable row level security;
revoke all on alchimie_private.media_asset_edits from public, anon, authenticated, service_role;

create function alchimie_private.asset_mime(path text)
returns text language sql immutable strict set search_path = '' as $$
  select case lower(substring(path from '\.([^./]+)$'))
    when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp'
    when 'mp4' then 'video/mp4' when 'webm' then 'video/webm' when 'mp3' then 'audio/mpeg' when 'm4a' then 'audio/mp4'
    when 'ogg' then 'audio/ogg' when 'pdf' then 'application/pdf' end
$$;

create function alchimie_private.asset_object_path(path text)
returns boolean language sql immutable strict set search_path = '' as $$
  select length(path) between 1 and 2048 and path !~ '(^|/)\.|(^/|//)|[[:cntrl:]\\]'
    and path !~* '%[[:xdigit:]]{2}' and alchimie_private.asset_mime(path) is not null
    -- Match the C1 controls and Unicode format characters refused by Hosting.
    and path collate pg_catalog."C" !~ U&'[\0080-\009F\00AD\0600-\0605\061C\06DD\070F\0890-\0891\08E2\180E\200B-\200F\202A-\202E\2060-\2064\2066-\206F\FEFF\FFF9-\FFFB\+0110BD\+0110CD\+013430-\+01343F\+01BCA0-\+01BCA3\+01D173-\+01D17A\+0E0001\+0E0020-\+0E007F]'
$$;

-- Storage probes permission before the byte stream is stored. The probe may
-- carry only a MIME type or declared Content-Length. Validate the final
-- Storage metadata (mimetype + size) using the same rules when present.
create function alchimie_private.asset_upload_allowed(path text, object_meta jsonb)
returns boolean language plpgsql immutable security definer set search_path = '' as $$
declare mime text := alchimie_private.asset_mime(path); bytes text;
begin
  if not coalesce(alchimie_private.asset_object_path(path),false) then return false; end if;
  if object_meta->>'mimetype' is not null and object_meta->>'mimetype' <> mime then return false; end if;
  bytes := coalesce(object_meta->>'size',object_meta->>'contentLength');
  if bytes is null then return true; end if;
  if bytes !~ '^[0-9]{1,10}$' then return false; end if;
  return bytes::bigint between 1 and case when mime like 'image/%' then 5242880 else 26214400 end;
end;
$$;
revoke all on function alchimie_private.asset_mime(text), alchimie_private.asset_object_path(text),
  alchimie_private.asset_upload_allowed(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function alchimie_private.asset_upload_allowed(text,jsonb) to authenticated;

update storage.buckets set file_size_limit=26214400,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/ogg','application/pdf']
  where id='web-media';
alter policy "Alchimie administrators can upload web photos" on storage.objects
  with check (bucket_id='web-media' and (select public.admin_is_authorized())
    and alchimie_private.asset_upload_allowed(name,metadata));

-- Resolve editorial links with the same host boundaries as the image gallery.
-- The bucket key remains the identity across encoded URLs and Hosting syncs.
create function alchimie_private.asset_reference(url text, hint text)
returns table (kind text,path text,object_key text,name text,media_type text,mime_type text)
language plpgsql immutable set search_path = '' as $$
declare addr text[]; host text; local_path text; decoded text; direct_object boolean := false;
begin
  if url is null or length(url) not between 1 and 2048 or url ~ '[[:space:][:cntrl:]\\]' or
    url ~* '%(0[0-9a-f]|1[0-9a-f]|7f)' then return; end if;
  if left(url,1)='/' then
    local_path := regexp_replace(url,'[?#].*$','');
  else
    addr := regexp_match(url,'^https://([a-z0-9.-]+(:[0-9]{1,5})?)(/[^?#]*)?([?#].*)?$','i');
    if addr is null or substr(addr[2],2)::int > 65535 then return; end if;
    host := regexp_replace(lower(addr[1]),':443$','');
    local_path := coalesce(addr[3],'/');
    if host='gloldwwmnxfxmuarhwvf.supabase.co' then
      if not starts_with(local_path,'/storage/v1/object/public/web-media/') then return; end if;
      local_path := '/media/' || substr(local_path,length('/storage/v1/object/public/web-media/')+1);
      direct_object := true;
    elsif host not in ('alchimiejourney.com','www.alchimiejourney.com','alchimie-platform-01.web.app','alchimie-platform-01.firebaseapp.com') then
      kind := 'external'; path := url;
    end if;
  end if;
  if kind is null and local_path !~ '^/(assets|media)/.' then return; end if;
  decoded := alchimie_private.media_gallery_decode(ltrim(local_path,'/'));
  if decoded is null and local_path <> '/' then return; end if;
  name := coalesce(nullif(regexp_replace(decoded,'^.*/',''),''),host);
  mime_type := alchimie_private.asset_mime(name);
  media_type := case when mime_type='application/pdf' then 'document' else split_part(mime_type,'/',1) end;
  if kind='external' then
    -- A known editorial image/video/audio element can use an extensionless CDN.
    media_type := coalesce(media_type,hint);
  else
    kind := case when direct_object then 'object' else 'site' end;
    path := local_path;
    if starts_with(decoded,'media/') then object_key := substr(decoded,7); end if;
  end if;
  if media_type is null or (hint is not null and media_type <> hint) then return; end if;
  return next;
end;
$$;

-- Read only asset-bearing wire-format nodes. Plain text, broken drafts and
-- ordinary external hyperlinks do not turn into library entries.
create function alchimie_private.asset_embeds(body text)
returns table (url text,hint text,description text) language plpgsql immutable strict set search_path = '' as $$
declare tree jsonb; node jsonb; address text; caption text; idx integer;
begin
  if body !~ '^@alchimie/(rich:[12]|email:1):' then return; end if;
  begin
    tree := substr(body,length(substring(body from '^@alchimie/(?:rich:[12]|email:1):'))+1)::jsonb;
  exception when data_exception then return; end;
  if jsonb_typeof(tree) <> 'array' then return; end if;
  if starts_with(body,'@alchimie/email:1:') then
    for node in select n from jsonb_path_query(tree,'strict $.** ? (@.type() == "array")') n loop
      if node->>0='img' then
        url := node#>>'{1,src}'; hint := 'image'; description := node#>>'{1,alt}'; return next;
      elsif node->>0='a' then
        url := node#>>'{1,href}'; hint := null; description := null; return next;
      end if;
    end loop;
  else
    for node in select value from jsonb_array_elements(tree) loop
      if jsonb_typeof(node)<>'array' then continue; end if;
      if node->>0 in ('image','video','audio') then
        idx := case when jsonb_typeof(node->1)='object' then 2 else 1 end;
        if jsonb_typeof(node->idx)='string' and jsonb_typeof(node->(idx+1))='string' then
          url := node->>idx; hint := node->>0; description := node->>(idx+1); return next;
        end if;
      elsif node->>0 in ('p','ul','ol','h2','h3','blockquote') then
        for address,caption in select r->>2,r->>0 from jsonb_array_elements(node) r
          where jsonb_typeof(r)='array' and jsonb_typeof(r->2)='string' loop
          url := address; hint := null; description := caption; return next;
        end loop;
      end if;
    end loop;
  end if;
end;
$$;

create view alchimie_private.media_asset_inventory as
with docs as materialized (
  select c.kind || '/' || c.item_key as item,c.archived,v.doc,v.priority
  from alchimie_private.cms_items c cross join lateral (values(c.draft,1),(c.published,2)) v(doc,priority)
  where v.doc is not null
), blocks as (
  select d.*,b.data from docs d
  cross join lateral (values (doc->'blocks'),(doc->'journalBlocks')) layout(nodes)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(nodes)='array' then nodes else '[]'::jsonb end) b(data)
  where not d.archived
), editorial_documents as (
  -- CMS text can occur in localized objects inside blocks, offers or sections.
  select d.item,d.priority,l.lang,s#>>'{}' as body,null::text as title
  from docs d cross join (values('en'),('it')) l(lang)
  cross join lateral jsonb_path_query(d.doc,'strict $.** ? (@.type() == "object")') n
  cross join lateral jsonb_path_query(n->l.lang,'strict $.** ? (@.type() == "string" && @ starts with "@alchimie/rich:")') s
  union all
  select 'catalogue/'||c.id,3,l.lang,l.body,c.name from alchimie_private.catalogue_items c
    cross join lateral (values('en',c.description_en),('it',c.description_it),('en',c.founder_note_en),('it',c.founder_note_it)) l(lang,body)
    where l.body like '@alchimie/rich:%'
  union all
  select 'template/'||t.id,4,t.lang,t.body,t.name from alchimie_private.courtesy_templates t
  union all
  select 'signature/'||s.id,4,s.lang,s.body,s.name from alchimie_private.email_signatures s
  union all
  select 'campaign/'||m.id,5,l.lang,m.body,m.subject from alchimie_private.mail_messages m
    join alchimie_private.mail_lists l on l.id=m.list_id where m.form_id is null
), refs as (
  select d.doc->>field as url,'image' as hint,d.item||'/'||field as tie,d.priority,true as in_cms,
    l.lang,alchimie_private.media_gallery_text(d.doc,l.lang,case when field='founderImage'
      then array['founderLabel','founderTitle','title','heading','pageTitle'] else array['title','heading','pageTitle','tagline','label'] end) as title,
    alchimie_private.media_gallery_text(d.doc,l.lang,case when field='founderImage' then array['founderAlt','founderPhoto'] else array['photo','alt'] end) as alt
  from docs d cross join (values ('image'),('founderImage')) f(field) cross join (values ('en'),('it')) l(lang)
  where jsonb_typeof(d.doc->field)='string'
  union all
  select b.data->>'image','image',b.item||'/'||(b.data->>'id'),b.priority,true,l.lang,
    alchimie_private.media_gallery_text(b.doc,l.lang,array['title']),alchimie_private.media_gallery_text(b.data,l.lang,array['alt'])
  from blocks b cross join (values ('en'),('it')) l(lang) where b.data->>'type' in ('image','image-text')
  union all
  select b.data#>>array[l.lang,'href'],null,b.item||'/'||(b.data->>'id'),b.priority,true,l.lang,b.data#>>array[l.lang,'label'],null
  from blocks b cross join (values ('en'),('it')) l(lang) where b.data->>'type'='button'
  union all
  select c.image_url,'image',c.id::text,3,true,'all',c.name,null from alchimie_private.catalogue_items c where c.image_url is not null
  union all
  select e.url,e.hint,d.item,d.priority,true,d.lang,d.title,e.description from editorial_documents d
    cross join lateral alchimie_private.asset_embeds(d.body) e
  union all
  select a->>'url',a->>'kind','module/'||m.module_key,v.priority,true,l.lang,
    v.doc#>>array[l.lang,'title'],a#>>array[l.lang,'label']
    from alchimie_private.request_modules m cross join lateral (values(m.draft,1),(m.published,2)) v(doc,priority)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(v.doc->'media')='array' then v.doc->'media' else '[]'::jsonb end) a
    cross join (values('en'),('it')) l(lang) where a->>'kind' in ('image','video','audio','document')
  union all
  -- Public /assets paths installed by scripts/build-hosting.mjs, including the
  -- historical hero alias and the application icons. They need no CMS usage.
  select '/assets/'||asset,'image',asset,6,false,'all',null,null from unnest(array[
    'alchimie-hero.jpg','hero-sand.jpg','alchimie-cover.jpg',
    'founder-480.webp','founder-800.webp','founder-1200.webp','founder-1600.webp',
    'retreat-480.webp','retreat-800.webp','retreat-1200.webp','travel-480.webp','travel-800.webp','travel-1200.webp',
    'alchimie-3c-wordmark-cream.png','alchimie-3c-wordmark-mauve.png','alchimie-wordmark.png','alchimie-monogram-black.png','alchimie-monogram-cream.png',
    'icon-180.png','icon-192.png','icon-512.png'
  ]) asset
), objects as materialized (
  select o.name as key,o.updated_at,alchimie_private.asset_mime(o.name) as mime,
    case when o.metadata->>'size' ~ '^[0-9]{1,15}$' then (o.metadata->>'size')::bigint end as size_bytes
    from storage.objects o join storage.buckets s on s.id=o.bucket_id
    where s.id='web-media' and s.public and alchimie_private.asset_object_path(o.name)
), candidates as (
  select case when o.key is not null then 'storage' else f.kind end as kind,coalesce(o.key,f.path) as path,
    coalesce(f.object_key,f.path) as identity_path,case when f.object_key is not null then 'storage' else f.kind end as identity_kind,
    f.name,f.media_type,f.mime_type,o.size_bytes,o.updated_at,r.in_cms,r.tie,r.priority,r.lang,r.title,r.alt
  from refs r cross join lateral alchimie_private.asset_reference(r.url,r.hint) f
  left join objects o on o.key=f.object_key where f.kind<>'object' or o.key is not null
  union all
  select 'storage',o.key,o.key,'storage',regexp_replace(o.key,'^.*/',''),case when o.mime='application/pdf' then 'document'
    else split_part(o.mime,'/',1) end,o.mime,o.size_bytes,o.updated_at,false,o.key,7,'all',null,null from objects o
), merged as (
  select kind,path,identity_kind,identity_path,max(name) as name,max(mime_type) as mime_type,max(size_bytes) as size_bytes,max(updated_at) as updated_at,
    (array_agg(media_type order by priority,tie,media_type))[1] as media_type,bool_or(in_cms) as in_cms,
    (array_agg(title order by priority,tie,title) filter (where lang in ('en','all') and nullif(title,'') is not null))[1] en_title,
    (array_agg(title order by priority,tie,title) filter (where lang in ('it','all') and nullif(title,'') is not null))[1] it_title,
    (array_agg(alt order by priority,tie,alt) filter (where lang in ('en','all') and nullif(alt,'') is not null))[1] en_alt,
    (array_agg(alt order by priority,tie,alt) filter (where lang in ('it','all') and nullif(alt,'') is not null))[1] it_alt,
    string_agg(distinct concat_ws(' ',title,alt),' ') as search_aliases
  from candidates group by kind,path,identity_kind,identity_path
)
select m.kind,m.path,m.identity_kind,m.identity_path,m.search_aliases,
  jsonb_build_object('kind',m.kind,'path',m.path,'name',m.name,'media_type',m.media_type,'mime_type',m.mime_type,
    'size_bytes',m.size_bytes,'updated_at',greatest(m.updated_at,e.updated_at),'in_cms',m.in_cms,'revision',coalesce(e.revision,0),'archived',coalesce(e.archived,false),
    'en',coalesce(e.metadata->'en',jsonb_build_object('title',left(coalesce(m.en_title,m.name),200),'alt',left(coalesce(m.en_alt,''),600))),
    'it',coalesce(e.metadata->'it',jsonb_build_object('title',left(coalesce(m.it_title,m.name),200),'alt',left(coalesce(m.it_alt,''),600)))) as asset
from merged m left join alchimie_private.media_asset_edits e on (e.kind,e.path)=(m.identity_kind,m.identity_path);
revoke all on alchimie_private.media_asset_inventory from public, anon, authenticated, service_role;

create function public.admin_list_media_assets(search_text text default '',type_filter text default 'all',source_filter text default 'all',
  archive_filter text default 'active',language_code text default 'en',page_offset integer default 0,page_size integer default 25,
  sort_order text default 'used')
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare needle text := lower(btrim(search_text));
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset,page_size);
  if needle is null or length(search_text)>254 or type_filter is null or type_filter not in ('all','image','video','audio','document')
    or source_filter is null or source_filter not in ('all','cms','site','storage','external','editorial','editorial-cms')
    or archive_filter is null or archive_filter not in ('active','archived','all') or language_code is null or language_code not in ('it','en')
    or sort_order is null or sort_order not in ('used','title-asc','title-desc','name-asc','name-desc','type','source','newest','oldest','largest','smallest') then
    raise exception using errcode='22023',message='Invalid media library filter';
  end if;
  return query select v.asset from alchimie_private.media_asset_inventory v
    where (type_filter='all' or type_filter=v.asset->>'media_type') and (archive_filter='all' or (archive_filter='archived')=(v.asset->>'archived')::boolean)
      and (source_filter='all' or source_filter=v.kind or (source_filter='cms' and (v.asset->>'in_cms')::boolean)
        or (source_filter in ('editorial','editorial-cms') and v.kind in ('storage','site') and
          (source_filter='editorial' or (v.asset->>'in_cms')::boolean)))
      and strpos(lower(concat_ws(' ',v.path,v.asset->>'name',v.kind,v.asset->>'media_type',v.asset->>'mime_type',v.asset#>>'{it,title}',v.asset#>>'{en,title}',
        v.asset#>>'{it,alt}',v.asset#>>'{en,alt}',v.search_aliases)),needle)>0
    order by
      case when sort_order='used' then (v.asset->>'in_cms')::boolean end desc,
      case sort_order when 'title-desc' then lower(v.asset#>>array[language_code,'title']) when 'name-desc' then lower(v.asset->>'name') end collate "C" desc,
      case sort_order when 'name-asc' then lower(v.asset->>'name') when 'type' then v.asset->>'media_type' when 'source' then v.kind end collate "C",
      case when sort_order='newest' then (v.asset->>'updated_at')::timestamptz end desc nulls last,
      case when sort_order='oldest' then (v.asset->>'updated_at')::timestamptz end asc nulls last,
      case when sort_order='largest' then (v.asset->>'size_bytes')::bigint end desc nulls last,
      case when sort_order='smallest' then (v.asset->>'size_bytes')::bigint end asc nulls last,
      lower(v.asset#>>array[language_code,'title']) collate "C",v.kind collate "C",v.path collate "C"
    limit page_size offset page_offset;
end;
$$;

create function public.admin_save_media_asset(asset_kind text,asset_path text,expected_revision integer,metadata jsonb,action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare found_asset alchimie_private.media_asset_inventory%rowtype; saved alchimie_private.media_asset_edits%rowtype; lang text;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision<0 or asset_kind is null or asset_kind not in ('storage','site','external')
    or asset_path is null or length(asset_path) not between 1 and 2048 or action is null or action not in ('save','archive','restore') then
    raise exception using errcode='22023',message='Invalid asset change';
  end if;
  if action='save' then
    if jsonb_typeof(metadata) is distinct from 'object' or metadata-array['en','it'] <> '{}' then
      raise exception using errcode='22023',message='Invalid asset metadata';
    end if;
    foreach lang in array array['en','it'] loop
      if jsonb_typeof(metadata->lang) is distinct from 'object' or (metadata->lang)-array['title','alt'] <> '{}' or
        jsonb_typeof(metadata#>array[lang,'title']) is distinct from 'string' or length(metadata#>>array[lang,'title'])>200 or
        jsonb_typeof(metadata#>array[lang,'alt']) is distinct from 'string' or length(metadata#>>array[lang,'alt'])>600 then
        raise exception using errcode='22023',message='Invalid translated asset metadata';
      end if;
    end loop;
  end if;
  select * into found_asset from alchimie_private.media_asset_inventory v where v.kind=asset_kind and v.path=asset_path;
  if not found then raise exception using errcode='22023',message='Unknown media asset'; end if;
  if expected_revision=0 then
    insert into alchimie_private.media_asset_edits(kind,path,revision,metadata,archived)
      values(found_asset.identity_kind,found_asset.identity_path,1,case when action='save' then metadata end,action='archive')
      on conflict do nothing returning * into saved;
  else
    update alchimie_private.media_asset_edits e set revision=e.revision+1,updated_at=now(),
      metadata=case when action='save' then admin_save_media_asset.metadata else e.metadata end,
      archived=case action when 'archive' then true when 'restore' then false else e.archived end
      where (e.kind,e.path)=(found_asset.identity_kind,found_asset.identity_path) and e.revision=expected_revision returning e.* into saved;
  end if;
  if saved.revision is null then raise exception using errcode='PT409',message='The asset changed. Reload before saving.'; end if;
  return found_asset.asset || coalesce(saved.metadata,'{}') || jsonb_build_object('revision',saved.revision,'archived',saved.archived);
end;
$$;
revoke all on function alchimie_private.asset_reference(text,text),alchimie_private.asset_embeds(text),
  public.admin_list_media_assets(text,text,text,text,text,integer,integer,text),
  public.admin_save_media_asset(text,text,integer,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_list_media_assets(text,text,text,text,text,integer,integer,text),
  public.admin_save_media_asset(text,text,integer,jsonb,text) to authenticated;

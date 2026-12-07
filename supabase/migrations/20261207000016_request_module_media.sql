-- Keep the existing question/courtesy validator intact. Media placements
-- belong to the same draft/published document and use its revision.
alter function alchimie_private.validate_request_module(jsonb,boolean) rename to validate_request_module_fields;
create function alchimie_private.validate_request_module(doc jsonb, publishing boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare attachment jsonb; lang text; copy jsonb; url text;
begin
  if jsonb_typeof(doc) is distinct from 'object' or octet_length(doc::text)>524288 then
    raise exception using errcode='22023',message='Invalid request module document';
  end if;
  perform alchimie_private.validate_request_module_fields(doc-'media',publishing);
  if not doc ? 'media' then return; end if;
  if jsonb_typeof(doc->'media') is distinct from 'array' or jsonb_array_length(doc->'media')>12 then
    raise exception using errcode='22023',message='Invalid number of media attachments';
  end if;
  for attachment in select value from jsonb_array_elements(doc->'media') loop
    if jsonb_typeof(attachment) is distinct from 'object' or attachment - array['kind','url','en','it'] <> '{}' or
      jsonb_typeof(attachment->'kind') is distinct from 'string' or attachment->>'kind' not in ('image','video','audio','document') or
      not alchimie_private.page_field(attachment,'url',2048,publishing) then
      raise exception using errcode='22023',message='Invalid media attachment';
    end if;
    url := attachment->>'url';
    if url ~ '[^[:space:]]' and not exists(select from alchimie_private.asset_reference(url,attachment->>'kind')) then
      raise exception using errcode='22023',message='Invalid media attachment URL or type';
    end if;
    foreach lang in array array['en','it'] loop
      copy := coalesce(attachment->lang,'{}');
      if jsonb_typeof(copy) is distinct from 'object' or copy-'label' <> '{}' or
        not alchimie_private.page_field(copy,'label',300,publishing) then
        raise exception using errcode='22023',message='Invalid translated media label';
      end if;
    end loop;
  end loop;
end;
$$;
revoke all on function alchimie_private.validate_request_module(jsonb,boolean) from public, anon, authenticated, service_role;

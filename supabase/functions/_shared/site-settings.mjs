import common from './site-settings-common.mjs';
import offers from './site-settings-offers.mjs';
import catalog from './site-settings-catalog.mjs';
import { safePageImage } from './page-blocks.mjs';
import { safeMediaUrl } from './rich-text.mjs';

export const siteSettingsGroups = [...common, ...offers, ...catalog];
export const emptySiteSettings = () => ({ en:{}, it:{}, shared:{} });
const fields = new Map(siteSettingsGroups.flatMap(group => group.fields.map(field => [field.key, field])));
const keyPattern = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const marketplace = /^(?:www\.)?amazon\.(?:com|it|es|fr|de|nl|se|pl|be|com\.be|ie|co\.uk|ca|com\.au|co\.jp|in|com\.mx|com\.br|ae|sa|sg|com\.tr|co\.za)$/;
const productPath = /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:\/|$)/i;
const iconKeys = new Set(['brand.favicon','brand.appIcon']);

// An explicit empty purchase URL disables sales, including when a deployment
// has a fallback bookstore URL. An absent override retains that fallback.
export function safeBookAmazonUrl(value) {
  if (value === '') return '';
  const safe = safeMediaUrl(value);
  if (!safe || !/^https:\/\/[a-z\d.]+(?::443)?\//i.test(value) ||
      /%(?:2f|5c|25)|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(value.split(/[?#]/,1)[0])) return null;
  const url = new URL(safe);
  return !url.port && marketplace.test(url.hostname) && productPath.test(url.pathname) ? url.href : null;
}

function validField(value, key, type, complete) {
  if (typeof value !== 'string' || /[\p{Cc}]/u.test(value.replace(/[\t\r\n]/g,''))) return false;
  if (!value.trim()) return value === '' && (!complete || type === 'amazon');
  if (type === 'image') return Boolean(safePageImage(value)) && (!iconKeys.has(key) || /\.png$/i.test(value));
  if (type === 'amazon') return safeBookAmazonUrl(value) !== null;
  if (type === 'email') return value.length <= 254 && /^[a-z\d._+'-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(value);
  if (type === 'text') return [...value].length <= 160 && !/[\t\r\n]/.test(value);
  return [...value].length <= 4000 && (!complete || !fields.get(key)?.tokens?.some(token => !value.includes('{' + token + '}')));
}

// Only overrides are stored. Text namespaces may be extended by a later
// admin build without preventing the current build from reading its own keys.
export function siteSettingsIssue(doc, { complete = true } = {}) {
  if (!object(doc) || Object.keys(doc).some(key => !['en','it','shared'].includes(key))) return {key:'document'};
  let separators = 5; // jsonb::text inserts a space after each colon and comma.
  for (const lang of ['en','it','shared']) {
    if (!object(doc[lang]) || Object.keys(doc[lang]).length > 512) return {lang, key:lang};
    separators += Math.max(0, Object.keys(doc[lang]).length * 2 - 1);
    for (const [key,value] of Object.entries(doc[lang])) {
      const field = fields.get(key);
      if (key.length > 96 || !keyPattern.test(key) || (lang === 'shared' ? !field?.type : field?.type) ||
          !validField(value, key, lang === 'shared' ? field.type : undefined, complete)) return {lang,key};
    }
  }
  if (new TextEncoder().encode(JSON.stringify(doc)).length + separators > 1048576) return {key:'document'};
  return null;
}

export function resolveSiteSettings(doc) {
  const result = emptySiteSettings();
  for (const field of fields.values()) {
    for (const lang of field.type ? ['shared'] : ['en','it']) {
      const value = doc?.[lang]?.[field.key];
      result[lang][field.key] = validField(value,field.key,field.type,true) ? value : (field.type ? field.value : field[lang]);
    }
  }
  return result;
}

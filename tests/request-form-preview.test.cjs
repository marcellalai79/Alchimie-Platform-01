const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const runtime = readFileSync(join(__dirname,'../apps/web/forms/request-modules.js'),'utf8');
function register(previewOnly, subs) {
  let Form, pageshow;
  class Host {
    dataset = {};
    classList = new Set();
    lang = 'en';
    isConnected = false;
  }
  vm.runInNewContext(runtime,{
    HTMLElement:Host, customElements:{define(name,type) { assert.equal(name,'alchimie-request-form'); Form = type; }},
    document:{currentScript:{hasAttribute:name => previewOnly && name === 'data-preview-only'}},
    window:{AlchimieSubmissions:subs,addEventListener(key,fn) { if (key === 'pageshow') pageshow = fn; }}
  });
  const create = () => {
    const view = new Form();
    view.dataset = {moduleKey:'retreat',layout:'home',blockId:'one'};
    view.render = () => {}; // Browser tests exercise the shared DOM and validation.
    return view;
  };
  return {create,pageshow};
}

test('admin runtime cannot activate public requests, even for public markup and history restoration', () => {
  let reads = 0;
  const {create,pageshow} = register(true,{loadModule() { reads++; return Promise.resolve(null); }});
  const plain = create();
  plain.connectedCallback();
  assert.equal(plain.hidden,true);
  assert.equal(plain.state,undefined);
  const a = create(), b = create();
  const doc = {en:{title:'Test'},fields:[{id:'days',type:'select',en:{label:'Days'}},null,{id:'days'}],media:[null]};
  a.setPreview(doc,'it');
  b.setPreview(doc,'it');
  assert.notEqual(a.state,b.state);
  assert.deepEqual(Object.keys(doc),['en','fields','media']);
  const def = a.state.definition.document;
  assert.equal(def.it.title,'Modulo senza titolo');
  assert.equal(def.fields[0].it.label,'Campo 1');
  assert.equal(def.fields[0].options.length,0);
  assert.equal(new Set(def.fields.map(x=>x.id)).size,3);
  assert.equal(a.classList.has('page-request-form'),true);
  a.connectedCallback();
  a.state.draft.set('name',{type:'text',value:'Example'});
  a.disconnectedCallback();
  a.connectedCallback();
  assert.equal(a.state.draft.get('name').value,'Example');
  assert.equal(b.state.draft.size,0);
  pageshow({persisted:true});
  assert.equal(reads,0);
});

test('public elements still share the active revision, and explicitly initialized previews remain independent', async () => {
  let reads = 0;
  const {create,pageshow} = register(false,{loadModule(key) {
    reads++;
    return Promise.resolve({module_key:key,revision:reads,document:{en:{title:'Public'},fields:[]}});
  }});
  const publicView = create(), hydrated = create(), preview = create();
  publicView.connectedCallback();
  hydrated.connectedCallback();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,1);
  assert.equal(publicView.state,hydrated.state);
  assert.equal(publicView.state.status,'ready');
  assert.equal(publicView.state.definition.revision,1);
  preview.setPreview({en:{title:'Local'}},'en');
  preview.connectedCallback();
  pageshow({persisted:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,2);
  assert.equal(publicView.state.definition.revision,2);
  assert.equal(preview.state.definition.document.en.title,'Local');
  assert.equal(preview.state.status,'ready');
});

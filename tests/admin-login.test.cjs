const assert = require('node:assert/strict');
const { test } = require('node:test');

// Model the browser APIs only. Neither sessions nor passwords are persisted by this test.
test('the admin login offers the submitted username and password to the native manager', async t => {
  const { offerToSaveLogin } = await import('../apps/admin/auth/password-manager.js');
  const form = {
    elements: {
      email: { value: '  admin@example.invalid  ' },
      password: { value: ' fixture password ' },
    },
  };
  const attempts = [];
  class PasswordCredential {
    constructor(fields) { Object.assign(this, fields); }
  }
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const credentialsDescriptor = Object.getOwnPropertyDescriptor(navigator, 'credentials');
  globalThis.window = { PasswordCredential };
  Object.defineProperty(navigator, 'credentials', {
    configurable: true, writable: true,
    value: { async store(entry) { attempts.push(entry); } },
  });
  t.after(() => {
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else delete globalThis.window;
    if (credentialsDescriptor) Object.defineProperty(navigator, 'credentials', credentialsDescriptor);
    else delete navigator.credentials;
  });

  await offerToSaveLogin(form);
  assert.equal(attempts.length, 1);
  assert.ok(attempts[0] instanceof PasswordCredential);
  assert.deepEqual({ ...attempts[0] }, { id: 'admin@example.invalid', password: ' fixture password ' });

  navigator.credentials.store = async () => { throw new DOMException('Dismissed', 'NotAllowedError'); };
  await assert.doesNotReject(offerToSaveLogin(form));
  window.PasswordCredential = undefined;
  navigator.credentials.store = t.mock.fn();
  await offerToSaveLogin(form);
  assert.equal(navigator.credentials.store.mock.callCount(), 0);
  navigator.credentials = undefined;
  window.PasswordCredential = PasswordCredential;
  await assert.doesNotReject(offerToSaveLogin(form));
});

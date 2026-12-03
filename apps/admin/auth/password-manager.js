// The native manager decides whether to prompt or save, according to the user's settings.
export async function offerToSaveLogin(form) {
  if (typeof window.PasswordCredential !== 'function' || typeof navigator.credentials?.store !== 'function') return;
  try {
    const credential = new window.PasswordCredential({
      id: form.elements.email.value.trim(),
      password: form.elements.password.value,
    });
    await navigator.credentials.store(credential);
  } catch {
    // Dismissed, disabled or unavailable password managers must not interrupt the session.
  }
}

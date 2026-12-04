// Each selector identifies the editable control. Rich fields use the visible
// textbox so its help is available to keyboard and screen-reader users.
export const operationsFieldHelp = [
  ['#login', '#login-email', 'Use the email address invited to manage Alchimie.', 'Usa l’indirizzo email invitato ad amministrare Alchimie.'],
  ['#login', '#login-password', 'Enter the password for this Alchimie account. Your browser can fill a saved password.', 'Inserisci la password di questo account Alchimie. Il browser può compilare una password salvata.'],
  ['#recovery', '[name=email]', 'Enter your admin email address to receive the password reset link.', 'Inserisci l’email del tuo account amministratore per ricevere il link di reimpostazione.'],
  ['#set-password', '[name=password]', 'Choose a password with at least eight characters for your admin account.', 'Scegli una password di almeno otto caratteri per il tuo account amministratore.'],
  ['#set-password', '[name=confirmation]', 'Enter the new password a second time to confirm it.', 'Digita di nuovo la nuova password per confermarla.'],
  ['#inbox-filters', '[name=search_text]', 'Enter part of a name or email address, then press Enter or Search.', 'Inserisci parte del nome o dell’email, poi premi Invio o Cerca.'],
  ['#inbox-filters', '[name=source_filter]', 'Show requests from a particular form, such as the waiting list or The Conversation.', 'Mostra solo le richieste di un modulo, ad esempio la lista d’attesa o The Conversation.'],
  ['#inbox-filters', '[name=language_filter]', 'Filter by the language recorded on the original form.', 'Filtra per la lingua registrata nel modulo inviato.'],
  ['#inbox-filters', '[name=read_filter]', 'Choose New to see requests you have yet to open. Each administrator has their own read status.', 'Scegli Nuove per vedere le richieste che devi ancora aprire. Ogni amministratore ha il proprio stato di lettura.'],
  ['#inbox-filters', '[name=sort_order]', 'The inbox shows the newest submissions first. Choose oldest first to work in arrival order, or sort by email address.', 'La prima richiesta in elenco è la più recente. Puoi partire dalla meno recente per rispondere in ordine di arrivo oppure ordinare per indirizzo email.'],
  ['#submission-form', '[name=email]', 'Replies to this request use this address. Manage newsletter subscriptions separately in Newsletter subscribers.', 'Le risposte a questa richiesta usano questo indirizzo. Gestisci le iscrizioni marketing in Iscritti alla newsletter.'],
  ['#submission-form', '[name=lang]', 'Record the language for this request. A subscriber’s newsletter language is managed in Newsletter subscribers.', 'Indica la lingua della richiesta. La lingua della newsletter si gestisce in Iscritti alla newsletter.'],
  ['#submission-form', '[name=name]', 'Enter the name the guest uses for this request.', 'Inserisci il nome indicato dall’ospite per questa richiesta.'],
  ['#submission-form', '[data-field=message]', 'Edit the message kept with the request. To email the guest, open the reply history.', 'Modifica il messaggio conservato nella richiesta. Per scrivere all’ospite, apri la cronologia delle risposte.'],
  ['#submission-form', '[name=phone]', 'Record a contact number, including the country code when available.', 'Indica un numero di contatto, con il prefisso internazionale se disponibile.'],
  ['#submission-form', '[name=season]', 'Record the guest’s preferred season or their flexibility about dates.', 'Indica la stagione preferita dall’ospite o la sua flessibilità sulle date.'],
  ['#submission-form', '[name=party_size]', 'Describe how the guest plans to travel, for example alone or as a couple.', 'Indica come intende viaggiare l’ospite, ad esempio da solo o in coppia.']
];

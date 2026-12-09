# Guida al backend di Alchimie per agenti IA

Usa il pannello e le sue operazioni Supabase per gestire contenuti editoriali, moduli, richieste dei visitatori, catalogo e campagne email. Individua la voce da modificare e il risultato richiesto. Verifica l’esito sul sito, nella casella delle richieste o nella cronologia del messaggio, secondo il caso.

## Usare la sessione autorizzata

Usa la sessione autorizzata nella scheda corrente del pannello. Se devi accedere, apri `back.alchimiejourney.com` con l’account autorizzato. La finestra di navigazione privata è facoltativa. Il pannello verifica `admin_is_authorized()` e conserva la sessione nella scheda corrente. Nel codice del pannello usa `rpc(name, body)` di `apps/admin/api.js` per utilizzare la sessione. Tieni token, credenziali e dati dei visitatori fuori da log, commit e note di consegna.

## Leggere e salvare una bozza editoriale

1. Apri [Contenuti](https://back.alchimiejourney.com/#cms) o chiama `admin_list_cms_items()`. Individua la riga tramite `kind` e `item_key`. Prendi nota di `revision` e confronta `draft` con `published` prima di intervenire.
2. Copia la bozza completa. Modifica i campi richiesti e verifica sia `en` sia `it`. Conserva gli altri campi, gli indirizzi riservati, gli ID delle offerte e delle edizioni, gli ID dei blocchi e i riferimenti ai genitori. La struttura di ogni elenco di blocchi è comune alle due lingue. La posizione nell’array determina l’ordine tra blocchi fratelli.
3. Chiama `admin_save_cms_item(item_kind, item_key, expected_revision, document, action)` con la revisione appena letta, la bozza completa come `document` e `draft` come azione. Usa la revisione `0` per creare un elemento. Per l’operazione successiva usa la revisione restituita.
4. Se ricevi `PT409`, ricarica la riga e confronta la bozza attuale con quella di partenza. Riapplica le modifiche compatibili e concorda con chi cura il contenuto come risolvere eventuali sovrapposizioni. Se si interrompe la risposta, verifica cosa è stato salvato prima di riprovare.

Per affiancare blocchi fratelli, imposta `gridSpan` a un intero da 1 a 12 su ciascun blocco. Due blocchi consecutivi con `gridSpan` pari a 6 occupano una riga. Imposta `newRow` a `true` per iniziare una nuova riga. Entrambi i campi sono facoltativi e condivisi tra EN e IT. In loro assenza valgono la larghezza 12 e il ritorno a capo automatico. Controlla l’anteprima su schermo largo e stretto prima di pubblicare.

## Esercizio – Verificare una pagina con colonne e modulo

1. Leggi la **Pagina di prova del CMS** con `admin_list_cms_items()`. Cerca `kind = page` e `item_key = cms-practice-page`. In `draft.blocks`, la foto `water-photo` e la citazione `editing-note` hanno in origine lo stesso `parentId`, `practice-intro`, e una larghezza di 6 colonne ciascuna. Annota l’assetto attuale della bozza condivisa prima di fare confronti.
2. Nella stessa bozza cerca `practice-request`. Leggi il suo `moduleKey` e trova la riga corrispondente in `admin_list_request_modules()`. La pagina iniziale dell’esercizio usa `cms-practice-form`. Confronta il titolo e le opzioni EN/IT della bozza con quanto appare nel blocco in **Anteprima della pagina**.
3. Controlla la riga della foto su computer e su cellulare, poi prova il modulo con un indirizzo fittizio e **Simula invio**. Registra la lingua, la larghezza scelta e il risultato visibile. Per questo controllo sono sufficienti le letture e l’anteprima. Se è richiesta anche una modifica, salva con l’azione `draft` e verifica il documento rileggendolo.

## Pubblicare il contenuto richiesto

- **Un blocco.** Chiama `admin_set_cms_block_publication(item_kind, item_key, expected_revision, document, block_field, block_id, action)` con `publish` o `unpublish`. Usa `blocks` per la pagina e `journalBlocks` per l’indice del Journal. La pagina e l’eventuale blocco genitore devono essere già pubblicati. Se uno dei due è in bozza, indica a chi cura il contenuto quale elemento deve essere pubblicato prima di procedere. Il ritiro comprende tutti i discendenti pubblicati del blocco.
- **Home, Journal, Offers o libro.** Chiama `admin_set_cms_layout_publication(item_kind, item_key, expected_revision, document, block_field, action)`. Per Home e Journal il tipo e la chiave sono `home`. Scegli `blocks` per Home o `journalBlocks` per Journal. Per Offers e libro usa rispettivamente `offers` e `book` come tipo e chiave, con `blocks`.
- **Una pagina editoriale, un articolo o un’offerta.** Usa `admin_save_cms_item` con `publish` per pubblicare la bozza completa. Questo può ripristinare blocchi ritirati singolarmente. Per ritirare un articolo o un’offerta usa `unpublish`. Per una pagina editoriale pubblicata verifica i collegamenti in entrata e usa `admin_withdraw_page(page_key, expected_revision, document, action, replacement)` con `unpublish` e la destinazione scelta o `null`.

## Verificare l’edizione pubblica

Aggiorna [Versioni](https://back.alchimiejourney.com/#versions). Il controllo delle modifiche concorrenti usa `revision`. Il CMS registra le modifiche pubbliche in `publication_version`. Per un’offerta verifica anche `withdrawnRoutes`. Se la revisione include `/offers/` fra le pagine ritirate, le schede delle proposte sono nascoste anche in home. Confronta l’edizione con la voce in `cmsVersions` del file `/media-release.json` servito dal sito e apri entrambe le traduzioni su `alchimiejourney.com`. Dopo un ritiro verifica l’indirizzo o il blocco interessato e l’eventuale collegamento sostitutivo. Se Hosting è ancora in attesa, segnala la pubblicazione nel CMS e l’aggiornamento del sito ancora da verificare.

## Riutilizzare i media editoriali

Leggi i campi tecnici facoltativi restituiti da `admin_list_media_assets`. `width_px` e `height_px` sono le dimensioni in pixel di foto e video, `duration_seconds` è la durata di video e audio e `size_bytes` è il peso in byte. Un valore mancante indica un dato sconosciuto. Il pannello può ricavare le misure anche da un file già presente. Invia alla RPC di modifica soltanto i metadati editoriali previsti.

In [Biblioteca multimediale](https://back.alchimiejourney.com/#media), usa `admin_list_media_assets` con `archive_filter: active`. Identifica il file tramite `kind` e `path`. Usa `sort_order` con `title-asc`, `name-desc`, `largest` o `newest` per ordinare prima di paginare. Per modificare titolo e testo alternativo usa `admin_save_media_asset` con entrambe le traduzioni, la revisione appena letta e l’azione `save`. Gestisci un conflitto rileggendo la scheda. Le azioni `archive` e `restore` cambiano la disponibilità nei selettori. Il file conserva il proprio indirizzo.

Nel documento del modulo, `media` è un elenco facoltativo di massimo 12 allegati ordinati. Ogni voce contiene `kind`, `url`, `en.label` e `it.label`. Per pubblicare, fornisci un indirizzo valido ed entrambe le etichette. I moduli precedenti possono omettere il campo. Conserva gli allegati quando aggiorni le domande.

## Gestire moduli di richiesta e risposte di cortesia

Per verificare le etichette, gli allegati e la validazione usa **Anteprima** dal modulo o dalla pagina. La prova usa la bozza, conserva le risposte nella vista aperta e simula la conferma. Non crea richieste nella casella di posta e non attiva email di cortesia.

1. Nel **CMS editoriale**, apri [Moduli di richiesta](https://back.alchimiejourney.com/#request-modules) o chiama `admin_list_request_modules()`. Usa `admin_save_request_module(module_key, expected_revision, document, action)` con `draft`, `publish` o `unpublish`. Conserva gli ID di campi e opzioni. Crea o modifica i modelli in [Risposte di cortesia](https://back.alchimiejourney.com/#courtesy). Nell’editor del modulo scegli un modello per ciascuna lingua che deve ricevere una risposta.
2. Inserisci il modulo pubblicato in un blocco `request-form` usando `moduleKey`. Dopo la pubblicazione del blocco, il modulo compare quando Hosting aggiorna il sito. Il modulo carica `public_request_module(module_key)` durante la visita. La ripubblicazione o il ritiro del modulo riguarda tutte le pagine che lo usano.
3. Per le prove su un backend isolato usa il client del modulo pubblico. Chiama `submit_module_request(entry)` con `moduleKey`, la `moduleRevision` pubblica, la lingua in `lang`, l’email, il consenso esplicito, le risposte indicizzate per ID del campo e un nuovo `requestId`. Se l’esito è incerto, riprova con l’ID e i dati originali. Assegna un altro ID a ogni nuova richiesta.
4. Nella casella delle richieste verifica il riferimento dell’invio, le etichette tradotte e le risposte. Se il modello cambia, il messaggio di cortesia già in coda conserva il destinatario e il contenuto salvati.

## Controllare le richieste e rispondere

1. Apri [Richieste dai moduli](https://back.alchimiejourney.com/#inbox), filtra per modulo o lingua e individua il relativo `request_id`. Seleziona **Rispondi e vedi la cronologia** e controlla se è già presente un messaggio di cortesia o una risposta manuale.
2. Salva la risposta in bozza. Quando ti viene richiesto l’invio, controlla il destinatario visualizzato, l’oggetto e il messaggio, poi conferma. Il pannello chiama `admin_queue_reply(message_id, expected_revision, expected_email)`. Se l’indirizzo è cambiato, ricarica la richiesta e verifica il nuovo destinatario prima di confermare.
3. Aggiorna la cronologia e riporta lo stato registrato. `queued` indica che il messaggio è in attesa di elaborazione. `accepted` indica che il fornitore email ha accettato l’invio. Se il messaggio è in `review`, verifica la cronologia prima di inviarne un’altra copia.

## Pubblicare una scheda del catalogo o inviare una campagna

- Per modificare il titolo e il paragrafo sopra i resort di esempio, apri **Catalogo → Introduzione dei resort**. Leggi bozza, testo pubblicato e revisione con `admin_get_catalogue_intro()`. Invia entrambe le traduzioni a `admin_save_catalogue_intro` con quella revisione e l’azione richiesta, `draft` o `publish`. Dopo la pubblicazione, verifica `get_published_catalogue_intro()` e ricarica il catalogo in entrambe le lingue.
- **Catalogo.** Apri la scheda in [Catalogo](https://back.alchimiejourney.com/#catalogue) e leggi la revisione. Prima di pubblicare, verifica l’accordo con la struttura, il link HTTPS, la località, la descrizione e la nota della fondatrice in entrambe le lingue. Salva con `admin_save_catalogue_item(item_id, expected_revision, item)` e lo stato richiesto, `published` o `draft`. Ricarica `/catalog/` e verifica la presenza della scheda. A ogni consultazione il sito legge le voci aggiornate tramite `list_published_catalogue`.
- **Campagne.** Apri [Cronologia delle campagne](https://back.alchimiejourney.com/#campaigns). Salva una bozza, visualizza l’anteprima della lista con `admin_mail_preview(list_id)` e controlla il numero di destinatari idonei, la lingua e il messaggio. Quando l’invio è autorizzato, conferma l’anteprima. Il pannello chiama `admin_queue_mail(message_id, expected_revision, audience_fingerprint)`. Se i destinatari cambiano, controlla la nuova anteprima prima di confermare. Aggiorna la cronologia per verificare lo stato dell’invio presso il fornitore.

## Verificare il codice e Hosting in locale

Modifica i sorgenti in `apps/`, i componenti condivisi o una nuova migrazione in `supabase/migrations/`. Esegui questi comandi dalla radice del repository per verificare la navigazione con i contenuti iniziali locali, anche durante la manutenzione.

```sh
node --test tests/*.test.cjs
node scripts/build-hosting.mjs --editorial-preview
node --test tests/navigation.integration.cjs tests/hosting-layout.integration.cjs
```

Al termine esegui `node scripts/build-hosting.mjs` per ripristinare la visibilità definita in `site-visibility.json`. Con `maintenance: true`, la pagina pubblica mostra l’avviso di manutenzione e il pannello rimane disponibile. Per verificare l’edizione pubblicata di un progetto di prova, usa una copia locale con `maintenance: false`, configura i parametri pubblici di quel progetto e compila con `--public --require-config --sync-cms --sync-media`.

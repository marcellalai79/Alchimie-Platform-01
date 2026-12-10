# Guida al backend di Alchimie per agenti IA

Usa il pannello e le sue operazioni Supabase per gestire contenuti editoriali, moduli, richieste dei visitatori, catalogo e campagne email. Individua la voce da modificare e il risultato richiesto. Verifica l’esito sul sito, nella casella delle richieste o nella cronologia del messaggio, secondo il caso.

## Usare la sessione autorizzata

Apri la sezione richiesta nella scheda autorizzata del pannello. Supabase Auth identifica l’account. Le RPC amministrative verificano che il suo UUID sia presente in `alchimie_private.platform_admins`. Al ripristino della sessione il pannello chiama `admin_is_authorized()`. Se la sessione è scaduta o l’accesso è negato, usa l’accesso ordinario o chiedi a chi gestisce il pannello di ripristinarlo. Nel codice del pannello, `rpc(name, body)` in `apps/admin/api.js` usa la sessione della scheda.

Accedi alle voci ed esegui le azioni previste dalla richiesta. Per esempio, per verificare una bozza editoriale basta aprire Contenuti. Pubblicare, ritirare, inviare email e cambiare i permessi hanno effetti distinti e ciascuna azione deve rientrare nell’incarico. Lascia al pannello la gestione delle credenziali. Tieni password, token, stringhe di connessione, bozze integrali e dati dei visitatori fuori da log, schermate e resoconti. Per documentare una prova editoriale annota la chiave della voce, l’ID del blocco, la lingua, la revisione e un breve estratto pertinente.

## Leggere e salvare una bozza editoriale

1. Apri [Contenuti](https://back.alchimiejourney.com/#cms). Per una voce nota chiama `admin_cms_versions(item_kind, item_key)`. Per trovare una chiave sconosciuta, individua la riga tramite `kind` e `item_key` in `admin_list_cms_items()`. Prendi nota di `revision` e confronta `draft` con `published` prima di intervenire.
2. Copia la bozza completa. Modifica i campi richiesti e verifica sia `en` sia `it`. Conserva gli altri campi, gli indirizzi riservati, gli ID delle offerte e delle edizioni, gli ID dei blocchi e i riferimenti ai genitori. La struttura di ogni elenco di blocchi è comune alle due lingue. La posizione nell’array determina l’ordine tra blocchi fratelli.
3. Chiama `admin_save_cms_item(item_kind, item_key, expected_revision, document, action)` con la revisione appena letta, la bozza completa come `document` e `draft` come azione. Usa la revisione `0` per creare un elemento. Per l’operazione successiva usa la revisione restituita.
4. Se ricevi `PT409`, ricarica la riga e confronta la bozza attuale con quella di partenza. Riapplica le modifiche compatibili e concorda con chi cura il contenuto come risolvere eventuali sovrapposizioni. Se si interrompe la risposta, verifica cosa è stato salvato prima di riprovare.

In **Versioni**, **Anteprima** apre la bozza salvata in sola lettura nella lingua scelta. Per una pagina editoriale nel cestino, **Ripristina bozza** chiama `admin_save_cms_item` con `item_kind = page`, il suo `item_key`, la revisione corrente come `expected_revision`, `document = null` e `action = restore`. La pubblicazione richiede un’azione successiva. Dopo conferma, **Elimina definitivamente** chiama `admin_delete_archived_page(page_key, expected_revision)` ed elimina la pagina archiviata e il suo storico. Gli indirizzi già pubblicati restano riservati.

Per scartare modifiche confermate a una voce pubblicata, chiama `admin_discard_cms_draft(item_kind, item_key, expected_revision, layout_kind)`. Usa il tipo della voce come `layout_kind`, oppure `journal` per l’indice del Journal su `home/home`. La bozza del layout scelto torna all’ultima pubblicazione CMS in entrambe le lingue. L’edizione pubblica e il suo storico mantengono la stessa versione. Per una pagina personalizzata senza pubblicazione attiva, **Sposta nel cestino** chiama `admin_save_cms_item` con `item_kind = page`, la sua chiave, la revisione corrente, `document = null` e `action = archive`.

Su una pagina personalizzata pubblicata, **Ritira dal sito** e **Sposta nel cestino** mostrano i collegamenti interessati e gli indirizzi che reindirizzano alla pagina. Dopo la conferma chiamano `admin_withdraw_page(page_key, expected_revision, document, action, replacement)` con la bozza salvata e la destinazione scelta. Usa `unpublish` per mantenere la pagina tra le bozze attive oppure `archive` per spostarla nel cestino.

Per affiancare blocchi fratelli, imposta `gridSpan` a un intero da 1 a 12 su ciascun blocco. Due blocchi consecutivi con `gridSpan` pari a 6 occupano una riga. Imposta `newRow` a `true` per iniziare una nuova riga. Entrambi i campi sono facoltativi e condivisi tra EN e IT. In loro assenza valgono la larghezza 12 e il ritorno a capo automatico. Controlla l’anteprima su schermo largo e stretto prima di pubblicare.

## Esercizio – Verificare una pagina con colonne e modulo

In **Contenuti**, scegli **Tipo di blocco → Citazione** e cerca una frase di una delle due traduzioni. Controlla la pagina e il blocco padre nei risultati prima di premere **Modifica**. **Indice dei blocchi** mostra la posizione dello stesso blocco nella composizione.

Premi **Anteprima** sul blocco e controlla il testo in entrambe le lingue. Dall’editor l’anteprima usa le modifiche in corso. In **Versioni → Blocchi** usa l’edizione salvata che compare nell’elenco. Apri l’anteprima dell’intera pagina per controllare la disposizione rispetto ai blocchi vicini.

1. Leggi la **Pagina di prova del CMS** con `admin_list_cms_items()`. Cerca `kind = page` e `item_key = cms-practice-page`. In `draft.blocks`, la foto `water-photo` e la citazione `editing-note` hanno in origine lo stesso `parentId`, `practice-intro`, e una larghezza di 6 colonne ciascuna. Annota l’assetto attuale della bozza condivisa prima di fare confronti.
2. Nella stessa bozza cerca `practice-request`. Leggi il suo `moduleKey` e trova la riga corrispondente in `admin_list_request_modules()`. La pagina iniziale dell’esercizio usa `cms-practice-form`. Confronta il titolo e le opzioni EN/IT della bozza con quanto appare nel blocco in **Anteprima della pagina**.
3. Controlla la riga della foto su computer e su cellulare, poi prova il modulo con un indirizzo fittizio e **Simula invio**. Registra la lingua, la larghezza scelta e il risultato visibile. Per questo controllo sono sufficienti le letture e l’anteprima. Se è richiesta anche una modifica, salva con l’azione `draft` e verifica il documento rileggendolo.

Per una prova reversibile modifica un campo alla volta. Aggiungi una breve frase al valore esistente della bozza, salva, riapri la voce e verifica la frase nella lingua scelta. Rimuovi la frase dall’ultima bozza, salva con la revisione corrente e confronta il campo, la sua traduzione e l’edizione pubblica con i valori iniziali. Se un’altra persona ha modificato lo stesso campo, concorda come conservare entrambe le modifiche. Mantieni il testo di prova in bozza e annota le sezioni verificate.

## Pubblicare il contenuto richiesto

- **Un blocco.** Chiama `admin_set_cms_block_publication(item_kind, item_key, expected_revision, document, block_field, block_id, action)` con `publish` o `unpublish`. Usa `blocks` per la pagina e `journalBlocks` per l’indice del Journal. La pagina e l’eventuale blocco genitore devono essere già pubblicati. Se uno dei due è in bozza, indica a chi cura il contenuto quale elemento deve essere pubblicato prima di procedere. Il ritiro comprende tutti i discendenti pubblicati del blocco.
- **Home, Journal, Offers o libro.** Chiama `admin_set_cms_layout_publication(item_kind, item_key, expected_revision, document, block_field, action)`. Per Home e Journal il tipo e la chiave sono `home`. Scegli `blocks` per Home o `journalBlocks` per Journal. Per Offers e libro usa rispettivamente `offers` e `book` come tipo e chiave, con `blocks`.
- **Una pagina editoriale, un articolo o un’offerta.** Usa `admin_save_cms_item` con `publish` per pubblicare la bozza completa. Questo può ripristinare blocchi ritirati singolarmente. Per ritirare un articolo o un’offerta usa `unpublish`. Per una pagina editoriale pubblicata verifica i collegamenti in entrata e usa `admin_withdraw_page(page_key, expected_revision, document, action, replacement)` con `unpublish` e la destinazione scelta o `null`.

Pubblicare un singolo blocco salva anche tutto il `document` fornito come nuova bozza. Parti dalla bozza completa più recente. Esamina ogni differenza nel blocco selezionato, comprese entrambe le traduzioni, la posizione, il genitore, l’impaginazione, le immagini condivise e i campi della sezione nativa. Se insieme al cambiamento richiesto verrebbe pubblicata un’altra modifica in attesa nello stesso blocco, concordane prima la pubblicazione con chi cura il contenuto. Gli altri blocchi conservano i rispettivi valori pubblicati. Un blocco nativo può trovarsi nella sua posizione predefinita anche quando il documento omette `blocks`.

Per **The Conversation**, seleziona il blocco nativo `conversation` in `home/home`, quindi modifica `en.consultSummary` e `it.consultSummary`. Cambia la lingua del contenuto nel blocco e rileggi entrambe le versioni. La sezione dedicata alla fondatrice in Offers ha un campo `consultLink` per ogni lingua. Controlla questo link quando verifichi un cambio di prezzo e pubblica il blocco `founder` in `offers/offers` se rientra nella modifica richiesta.

Nella Home, il blocco `hero` comprende la foto di copertina, le didascalie e il testo `featuredLabel` sopra le proposte in evidenza. Le etichette delle azioni sulle proposte appartengono a `offers`. I campi e i messaggi specifici della consulenza appartengono a `conversation`. Le schede delle proposte e gli articoli del Journal leggono i rispettivi elementi pubblicati. La newsletter, il piè di pagina e i testi condivisi dei moduli come `fieldEmail` si pubblicano insieme alla Home.

Per le impostazioni del sito leggi `admin_site_settings()`. Parti dall’ultima bozza, dal documento pubblicato o dagli oggetti vuoti `en`, `it` e `shared`. Conserva gli altri valori personalizzati. Salva con `admin_save_site_settings(expected_revision, document, action)` usando `draft` o `publish`. I campi assenti usano i valori predefiniti. Un valore esplicitamente vuoto in `book.amazonUrl` sospende l’acquisto. Controlla `cmsVersions["site_settings/global"]` nella pubblicazione consegnata e apri le traduzioni interessate.

## Verificare l’edizione pubblica

In **Versioni**, **Prossima verifica automatica** indica quanto manca al confronto programmato tra il contenuto pubblicato nel CMS, i file multimediali e il manifest di Hosting. La verifica è prevista ai minuti 11 e 41 di ogni ora UTC. **Prevista ora** identifica quel minuto. Per confermare la consegna, controlla lo stato della pubblicazione e il manifest.

1. Aggiorna [Versioni](https://back.alchimiejourney.com/#versions). `revision` protegge dalle modifiche concorrenti. Il valore `publication_version` restituito dal salvataggio identifica l’edizione pubblica. Verifica i campi in `published` e l’edizione della voce in `public_cms_content()`. Pubblicare un documento identico può lasciare invariato il numero di edizione.
2. Leggi `admin_cms_release_status()` per seguire la consegna. Quando Hosting serve il sito editoriale, confronta l’edizione con `cmsVersions["kind/item_key"]` in `/media-release.json`. Controlla anche `withdrawnRoutes`. Il ritiro di `/offers/` nasconde le schede delle proposte in Home. Apri entrambe le traduzioni pubbliche e verifica il testo modificato, il ritiro del blocco o il collegamento sostitutivo. Durante la manutenzione il file riporta `maintenance: true` e gli indirizzi pubblici mostrano l’avviso. In quel caso riporta l’edizione verificata nel CMS e l’avviso visibile ai visitatori.
3. In caso di errore annota operazione, stato HTTP e codice SQLSTATE restituiti dalla richiesta, poi rileggi bozza, campi pubblicati e stato della consegna. Un `PT409` richiede la revisione più recente. Per HTTP 401 o 403 verifica sessione e autorizzazione amministrativa. Per diagnosticare HTTP 400 con `21000` servono i dettagli dell’errore del database. Una causa riscontrata è stata un’istruzione di aggiornamento della coda senza clausola WHERE, respinta da `pg-safeupdate`. Verifica la migrazione distribuita e riproduci il caso su un database isolato con la stessa protezione. Tieni credenziali e corpi delle richieste fuori dal resoconto.
4. Se l’edizione salvata è corretta e Hosting segnala una consegna fallita o in attesa della sincronizzazione programmata, usa **Riprova pubblicazione** nel pannello (`admin_retry_cms_release()`) per completare la consegna richiesta. Segui la compilazione fino al termine, quindi verifica di nuovo il file delle versioni e le due traduzioni.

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
- **Catalogo.** Apri la scheda in [Catalogo](https://back.alchimiejourney.com/#catalogue) e leggi la revisione. Per una struttura reale (`place`), verifica l’accordo, il link HTTPS, la località, la descrizione e la nota della fondatrice nelle due lingue. Una scheda di esempio (`example`) usa una foto, la località e la descrizione bilingue. Il tipo viene fissato alla creazione. Salva con `admin_save_catalogue_item(item_id, expected_revision, item)` e lo stato richiesto, `published` o `draft`. Ricarica `/catalog/` e verifica la presenza della scheda. A ogni consultazione il sito legge le voci aggiornate tramite `list_published_catalogue`.
- **Campagne.** Apri [Cronologia delle campagne](https://back.alchimiejourney.com/#campaigns). Salva una bozza, visualizza l’anteprima della lista con `admin_mail_preview(list_id)` e controlla il numero di destinatari idonei, la lingua e il messaggio. Quando l’invio è autorizzato, conferma l’anteprima. Il pannello chiama `admin_queue_mail(message_id, expected_revision, audience_fingerprint)`. Se i destinatari cambiano, controlla la nuova anteprima prima di confermare. Aggiorna la cronologia per verificare lo stato dell’invio presso il fornitore.

## Verificare il codice e Hosting in locale

Modifica i sorgenti in `apps/`, i componenti condivisi o una nuova migrazione in `supabase/migrations/`. Esegui questi comandi dalla radice del repository per verificare la navigazione con i contenuti iniziali locali, anche durante la manutenzione.

```sh
node --test tests/*.test.cjs
node scripts/build-hosting.mjs --editorial-preview
node --test tests/navigation.integration.cjs tests/hosting-layout.integration.cjs
```

Al termine esegui `node scripts/build-hosting.mjs` per ripristinare la visibilità definita in `site-visibility.json`. Con `maintenance: true`, la pagina pubblica mostra l’avviso di manutenzione e il pannello rimane disponibile. Per verificare l’edizione pubblicata di un progetto di prova, usa una copia locale con `maintenance: false`, configura i parametri pubblici di quel progetto e compila con `--public --require-config --sync-cms --sync-media`.

## Testi legali e cookie

In [Testi legali e cookie](https://back.alchimiejourney.com/#legal-content), `admin_legal_content()` restituisce bozza, pubblicazione e revisione. Quando entrambe le edizioni sono vuote, il pannello usa `/legal-defaults.json`. Invia il documento completo EN/IT a `admin_save_legal_content(expected_revision, document, action)`. Usa `draft` per salvare, `publish` per richiedere la consegna al sito. In caso di `PT409`, conserva le modifiche locali e confrontale con la versione salvata. Nel manifest pubblico la chiave è `legal/legal`.

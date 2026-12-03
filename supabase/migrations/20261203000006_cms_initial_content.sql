-- Immutable import of the public Alchimie edition at 59cb0d1.
-- Offline previews read this same snapshot. Later editorial changes live in the CMS.
insert into alchimie_private.cms_items (kind, item_key, draft, published)
select kind, item_key, document, document
from jsonb_to_recordset($cms_seed$
[
  {
    "kind": "offer",
    "item_key": "earth-to-heart",
    "document": {
      "order": 1,
      "image": "/media/retreat-800.webp",
      "booking": true,
      "waitlist": true,
      "editions": [],
      "en": {
        "title": "Earth to Heart",
        "no": "N°01",
        "sub": "Signature Retreat",
        "lede": "Five days of somatic immersion.",
        "desc": "Five days of somatic immersion — breathwork, movement, ceremony, and the alchemy of gathering in circle.",
        "facts": [
          [
            "Duration",
            "5 days"
          ],
          [
            "From",
            "€2,400"
          ],
          [
            "Practice",
            "Breathwork · Movement · Ceremony"
          ],
          [
            "Held for",
            "A small circle"
          ]
        ],
        "homeSub": "Retreat",
        "homePrice": "From €2,400 · 5 days",
        "homeDesc": "Five days of somatic immersion — breathwork, movement, ceremony, and the alchemy of gathering in circle."
      },
      "it": {
        "title": "Earth to Heart",
        "no": "N°01",
        "sub": "Ritiro Earth to Heart",
        "lede": "Cinque giorni di immersione somatica.",
        "desc": "Cinque giorni di immersione somatica — respiro, movimento, cerimonia e l’alchimia del ritrovarsi in cerchio.",
        "facts": [
          [
            "Durata",
            "5 giorni"
          ],
          [
            "Da",
            "€2.400"
          ],
          [
            "Pratica",
            "Respiro · Movimento · Cerimonia"
          ],
          [
            "Per",
            "Un piccolo cerchio"
          ]
        ],
        "homeSub": "Ritiro",
        "homePrice": "Da €2.400 · 5 giorni",
        "homeDesc": "Cinque giorni di immersione somatica — respiro, movimento, cerimonia e l’alchimia del ritrovarsi in cerchio."
      }
    }
  },
  {
    "kind": "offer",
    "item_key": "immersion",
    "document": {
      "order": 2,
      "image": "/media/travel-800.webp",
      "booking": true,
      "waitlist": true,
      "editions": [],
      "en": {
        "title": "The Alchimie Immersion",
        "no": "N°02",
        "sub": "Curated Travel Retreat",
        "lede": "One hand-chosen destination, travelled together.",
        "desc": "We travel together to a hand-chosen destination. Land, practice, and presence — woven into one unforgettable arc.",
        "facts": [
          [
            "Duration",
            "8 days"
          ],
          [
            "From",
            "€4,900"
          ],
          [
            "Woven from",
            "Land · Practice · Presence"
          ],
          [
            "Held for",
            "A small circle"
          ]
        ],
        "homeSub": "Journey",
        "homePrice": "From €4,900 · 8 days",
        "homeDesc": "We travel together to a hand-chosen destination. Land, practice, and presence — woven into one unforgettable arc."
      },
      "it": {
        "title": "The Alchimie Immersion",
        "no": "N°02",
        "sub": "Viaggio con la fondatrice",
        "lede": "Una destinazione scelta a mano, vissuta insieme.",
        "desc": "Viaggiamo insieme verso una destinazione scelta a mano. Terra, pratica e presenza in un unico arco indimenticabile.",
        "facts": [
          [
            "Durata",
            "8 giorni"
          ],
          [
            "Da",
            "€4.900"
          ],
          [
            "Intreccio",
            "Terra · Pratica · Presenza"
          ],
          [
            "Per",
            "Un piccolo cerchio"
          ]
        ],
        "homeSub": "Viaggio",
        "homePrice": "Da €4.900 · 8 giorni",
        "homeDesc": "Viaggiamo insieme verso una destinazione scelta a mano. Terra, pratica e presenza in un unico arco indimenticabile."
      }
    }
  },
  {
    "kind": "home",
    "item_key": "home",
    "document": {
      "image": "/media/alchimie-hero.jpg",
      "en": {
        "tagline": "Retreats & journeys",
        "navJournal": "The Journal",
        "navCatalog": "The catalogue",
        "h1a": "a soulful ",
        "h1b": "journey.",
        "heroDek": "I choose places through my work as a yoga and somatic movement teacher. Travel with me to find the place, practice and pace your body is asking for.",
        "worldwide": "Worldwide",
        "established": "Est. MMXXVI",
        "ctaOffers": "Explore Alchimie Offers",
        "ctaJournal": "Read the Journal",
        "bookNav": "The book",
        "bookLink": "About the Earth to Heart book",
        "consultSummary": "A 60-minute conversation with the founder about your next journey. The session costs €90. Ask about available times below.",
        "consultConsent": "I agree to be contacted about this consultation.",
        "consentErr": "Please agree to be contacted about this consultation.",
        "consultReceived": "Your enquiry has been received. The founder will contact you about availability.",
        "founderTitle": "A note from the founder",
        "founderBody": "I founded Alchimie to share the places where I can feel my body settle. As a holistic wellness curator, I choose each place myself and share a personal note about what draws me there. My choices are independent of sponsorship. Earth to Heart is the somatic method I bring to our retreats, through breath, movement and time to rest.",
        "requestPlace": "Request a place",
        "joinWaitlist": "Join the waiting list",
        "offerDetails": "View details",
        "offeringsTitleA": "Alchimie ",
        "offeringsTitleB": "Offers",
        "offeringsDek": "A retreat and a journey, each led personally by the founder.",
        "fieldName": "Your name",
        "fieldEmail": "Email address",
        "fieldSeeking": "What are you seeking?",
        "modalCta": "Request the Conversation",
        "sending": "Sending…",
        "deliveryErr": "We couldn’t confirm delivery. Try again or email us at",
        "emailErr": "Please enter a valid email address.",
        "letterLabel": "The Alchimie Letter",
        "letterBody": "One place, one ritual, one date. A monthly letter from the founder.",
        "letterCta": "Subscribe",
        "letterDone": "Thank you. You are on the list.",
        "journalMeta": "From the Journal",
        "explore": "Explore",
        "footerLine": "A curator of transformative wellness destinations — handpicked with embodied intention.",
        "footerCopy": "a soulful journey — Vol. 01, MMXXVI",
        "pageTitle": "Alchimie — a soulful journey.",
        "metaDescription": "I choose places through my work as a yoga and somatic movement teacher. Travel with me to find the place, practice and pace your body is asking for.",
        "consultTitle": "The Conversation"
      },
      "it": {
        "tagline": "Ritiri e viaggi",
        "navJournal": "Il Journal",
        "navCatalog": "Il catalogo",
        "h1a": "a soulful ",
        "h1b": "journey.",
        "heroDek": "Scelgo i luoghi attraverso il mio lavoro di insegnante di yoga e movimento somatico. Viaggia con me per trovare il luogo, la pratica e il ritmo che il tuo corpo cerca.",
        "worldwide": "Nel mondo",
        "established": "Dal MMXXVI",
        "ctaOffers": "Scopri Alchimie Offers",
        "ctaJournal": "Leggi il Journal",
        "bookNav": "Il libro",
        "bookLink": "Scopri il libro Earth to Heart",
        "consultSummary": "Una conversazione di 60 minuti con la fondatrice sul tuo prossimo viaggio. La sessione costa 90 €. Scrivici per conoscere gli orari disponibili.",
        "consultConsent": "Acconsento a essere contattato/a per questa consulenza.",
        "consentErr": "Per inviare la richiesta, accetta di essere contattato/a per questa consulenza.",
        "consultReceived": "Abbiamo ricevuto la tua richiesta. La fondatrice ti scriverà per concordare un orario.",
        "founderTitle": "Una nota della fondatrice",
        "founderBody": "Ho fondato Alchimie per condividere i luoghi in cui sento che il mio corpo può riposare. Come curatrice del benessere olistico, scelgo ogni luogo di persona e racconto in una nota ciò che mi ha attirata. Le mie scelte sono indipendenti dalle sponsorizzazioni. Earth to Heart è il metodo somatico che porto nei ritiri, attraverso il respiro, il movimento e il tempo per riposare.",
        "requestPlace": "Richiedi un posto",
        "joinWaitlist": "Iscriviti alla lista d’attesa",
        "offerDetails": "Vedi i dettagli",
        "offeringsTitleA": "Alchimie ",
        "offeringsTitleB": "Offers",
        "offeringsDek": "Un ritiro e un viaggio, entrambi accompagnati dalla fondatrice.",
        "fieldName": "Il tuo nome",
        "fieldEmail": "Indirizzo email",
        "fieldSeeking": "Cosa stai cercando?",
        "modalCta": "Richiedi la Conversazione",
        "sending": "Invio in corso…",
        "deliveryErr": "Non è stato possibile confermare l’invio. Riprova o scrivici a",
        "emailErr": "Inserisci un indirizzo email valido.",
        "letterLabel": "La Lettera di Alchimie",
        "letterBody": "Un luogo, un rituale, una data. Una lettera al mese dalla fondatrice.",
        "letterCta": "Iscriviti",
        "letterDone": "Grazie. Sei nella lista.",
        "journalMeta": "Dal Journal",
        "explore": "Esplora",
        "footerLine": "Curatrice di destinazioni di benessere trasformativo — scelte a mano con intenzione incarnata.",
        "footerCopy": "a soulful journey — Vol. 01, MMXXVI",
        "pageTitle": "Alchimie — a soulful journey.",
        "metaDescription": "Scelgo i luoghi attraverso il mio lavoro di insegnante di yoga e movimento somatico. Viaggia con me per trovare il luogo, la pratica e il ritmo che il tuo corpo cerca.",
        "consultTitle": "The Conversation"
      }
    }
  },
  {
    "kind": "offers",
    "item_key": "offers",
    "document": {
      "image": "/media/hero-sand.jpg",
      "founderImage": "/media/founder-800.webp",
      "en": {
        "pageTitle": "Alchimie Offers · Retreats & journeys",
        "navCta": "Enquire",
        "heroLeft": "Retreats · Travel",
        "label": "Alchimie Offers",
        "titleA": "Two ways to travel ",
        "titleB": "with us.",
        "dek": "A signature retreat and a curated travel journey, each held personally by the founder for a small circle.",
        "platformHome": "Alchimie platform",
        "enquire": "Request a place",
        "waitlist": "Join the waiting list",
        "founderLabel": "The Founder",
        "quote": "\"The body never lies. It knows where it needs to rest, what it needs to feel, and when it is finally home.\"",
        "quoteAttr": "— The Founder",
        "founderBody": "Holistic wellness curator, yoga and somatic movement teacher. Earth to Heart is the somatic method she brings to her retreats. She chooses each destination and leads the groups herself.",
        "bookLink": "Discover the Earth to Heart book",
        "consultLink": "The Conversation · €90",
        "closeLabel": "A Personal Invitation",
        "closeTitleA": "Not sure which ",
        "closeTitleB": "is yours?",
        "closeDek": "Write to the founder about dates, availability or the practice.",
        "closeCta": "Write to the Founder",
        "fieldName": "Your name",
        "fieldEmail": "Email address",
        "phone": "Phone (optional)",
        "season": "Preferred season",
        "guests": "Travelling as",
        "seasons": [
          "Spring 2027",
          "Summer 2027",
          "Autumn 2027",
          "Winter 2027",
          "I am flexible"
        ],
        "guestOpts": [
          "Alone",
          "With a partner",
          "A small group"
        ],
        "introEnquire": "Tell the founder when you would like to travel. She will contact you about availability and the steps to confirm a place.",
        "introWait": "Join the list for this journey to hear from the founder when dates or places become available.",
        "msgEnquire": "What draws you to this journey?",
        "msgWait": "Anything we should know?",
        "ctaEnquire": "Send place request",
        "ctaWait": "Join the Waiting List",
        "consent": "I agree to be contacted about this journey. No newsletters unless I ask.",
        "note": "No payment is taken at this stage.",
        "doneEnquire": "Request received.",
        "doneWait": "You are on the list.",
        "bodyEnquire": "The founder will email you about availability and how to confirm your place.",
        "bodyWait": "The founder will email you when a date or place becomes available for this journey.",
        "close": "Close",
        "emailErr": "Please enter a valid email address.",
        "consentErr": "Please agree to be contacted about this journey before sending your request.",
        "deliveryErr": "We could not confirm delivery. Try again or email us at",
        "sending": "Sending…",
        "footerLine": "A curator of transformative wellness destinations — handpicked with embodied intention.",
        "letterLabel": "The Alchimie Letter",
        "letterBody": "One place, one ritual, one date. Once a month, from the editors.",
        "letterCta": "Subscribe",
        "letterDone": "Thank you. You are on the list.",
        "footerCopy": "a soulful journey — Vol. 01, MMXXVI",
        "metaDescription": "Explore Earth to Heart and The Alchimie Immersion. Ask about a place or join the waiting list for a future retreat.",
        "heroTagline": "A soulful journey",
        "established": "Est. MMXXVI"
      },
      "it": {
        "pageTitle": "Alchimie Offers · Ritiri e viaggi",
        "navCta": "Contatti",
        "heroLeft": "Ritiri · Viaggi",
        "label": "Alchimie Offers",
        "titleA": "Due modi per viaggiare ",
        "titleB": "con noi.",
        "dek": "Un ritiro e un viaggio, entrambi guidati personalmente dalla fondatrice per un piccolo cerchio.",
        "platformHome": "Piattaforma Alchimie",
        "enquire": "Richiedi un posto",
        "waitlist": "Lista d’attesa",
        "founderLabel": "La Fondatrice",
        "quote": "«Il corpo non mente mai. Sa dove ha bisogno di riposare, cosa ha bisogno di sentire e quando è finalmente a casa.»",
        "quoteAttr": "— La Fondatrice",
        "founderBody": "Curatrice di benessere olistico, insegnante di yoga e movimento somatico. Earth to Heart è il metodo somatico che porta nei suoi ritiri. Sceglie ogni destinazione e accompagna personalmente i gruppi.",
        "bookLink": "Scopri il libro Earth to Heart",
        "consultLink": "The Conversation · 90 €",
        "closeLabel": "Un invito personale",
        "closeTitleA": "Non sai quale ",
        "closeTitleB": "fa per te?",
        "closeDek": "Scrivi alla fondatrice per conoscere date, disponibilità e pratiche.",
        "closeCta": "Scrivi alla Fondatrice",
        "fieldName": "Il tuo nome",
        "fieldEmail": "Indirizzo email",
        "phone": "Telefono (facoltativo)",
        "season": "Stagione preferita",
        "guests": "Viaggi",
        "seasons": [
          "Primavera 2027",
          "Estate 2027",
          "Autunno 2027",
          "Inverno 2027",
          "Sono flessibile"
        ],
        "guestOpts": [
          "Da sola",
          "In coppia",
          "In piccolo gruppo"
        ],
        "introEnquire": "Indica quando vorresti partire. La fondatrice ti contatterà per comunicarti la disponibilità e come confermare il tuo posto.",
        "introWait": "Iscriviti alla lista per questo viaggio. La fondatrice ti scriverà quando ci saranno nuove date o posti disponibili.",
        "msgEnquire": "Cosa ti attira di questo viaggio?",
        "msgWait": "C’è qualcosa che dovremmo sapere?",
        "ctaEnquire": "Invia la richiesta di posto",
        "ctaWait": "Iscriviti alla Lista",
        "consent": "Accetto di essere contattata riguardo a questo viaggio. Nessuna newsletter se non la chiedo.",
        "note": "In questa fase non è richiesto alcun pagamento.",
        "doneEnquire": "Richiesta ricevuta.",
        "doneWait": "Sei nella lista.",
        "bodyEnquire": "La fondatrice ti scriverà per comunicarti la disponibilità e come confermare il tuo posto.",
        "bodyWait": "La fondatrice ti scriverà quando ci saranno nuove date o posti disponibili per questo viaggio.",
        "close": "Chiudi",
        "emailErr": "Inserisci un indirizzo email valido.",
        "consentErr": "Per inviare la richiesta, accetta di essere contattata riguardo a questo viaggio.",
        "deliveryErr": "Non siamo riusciti a confermare la ricezione. Riprova o scrivici a",
        "sending": "Invio in corso…",
        "footerLine": "Curatrice di destinazioni di benessere trasformativo — scelte a mano con intenzione incarnata.",
        "letterLabel": "La Lettera di Alchimie",
        "letterBody": "Un luogo, un rituale, una data. Una volta al mese, dalla redazione.",
        "letterCta": "Iscriviti",
        "letterDone": "Grazie. Sei nella lista.",
        "footerCopy": "un viaggio dell’anima — Vol. 01, MMXXVI",
        "metaDescription": "Scopri Earth to Heart e The Alchimie Immersion. Richiedi un posto o iscriviti alla lista d’attesa per un prossimo ritiro.",
        "heroTagline": "A soulful journey",
        "established": "Dal MMXXVI"
      }
    }
  },
  {
    "kind": "book",
    "item_key": "book",
    "document": {
      "image": "/media/travel-800.webp",
      "en": {
        "languages": "Language",
        "home": "Alchimie home",
        "offers": "Offers",
        "title": "Earth to Heart · The book · Alchimie",
        "intro": "A book about the somatic method that runs through Alchimie’s retreats.",
        "author": "Alchimie’s founder is a holistic wellness curator and a teacher of yoga and somatic movement. Earth to Heart brings that practice to the page. At the retreat, she guides it in person.",
        "availability": "The book will be available on Amazon.",
        "buy": "Find the book on Amazon",
        "retreat": "Explore the Earth to Heart retreat",
        "photo": "A swimmer in sunlit water, seen from above",
        "heading": "Earth to Heart",
        "metaDescription": "Discover Earth to Heart, the book about the somatic method at the heart of Alchimie’s retreats."
      },
      "it": {
        "languages": "Lingua",
        "home": "Pagina iniziale di Alchimie",
        "offers": "Proposte",
        "title": "Earth to Heart · Il libro · Alchimie",
        "intro": "Un libro sul metodo somatico che prende vita nei ritiri di Alchimie.",
        "author": "La fondatrice di Alchimie è curatrice di percorsi di benessere olistico e insegnante di yoga e movimento somatico. Con Earth to Heart porta questa pratica sulla pagina. Durante il ritiro la guida di persona.",
        "availability": "Il libro sarà disponibile su Amazon.",
        "buy": "Trova il libro su Amazon",
        "retreat": "Scopri il ritiro Earth to Heart",
        "photo": "Una nuotatrice vista dall’alto nell’acqua illuminata dal sole",
        "heading": "Earth to Heart",
        "metaDescription": "Scopri Earth to Heart, il libro sul metodo somatico al centro dei ritiri di Alchimie."
      }
    }
  },
  {
    "kind": "article",
    "item_key": "choosing-a-retreat",
    "document": {
      "image": "/media/hero-sand.jpg",
      "order": 1,
      "en": {
        "path": "/journal/en/choosing-a-retreat/",
        "title": "Choosing a retreat by place, practice and pace",
        "description": "Three questions to help you choose the setting, practice and daily rhythm of a retreat.",
        "photo": "A woman resting on the sand",
        "opening": "Before reading another itinerary, picture the first morning away. Where would you like to wake up? What would you like to do with the hour before breakfast? The answers are a good place to begin when several retreats look equally inviting.",
        "sections": [
          [
            "Where would you like to spend an ordinary hour?",
            "Imagine walking out of your room with nothing planned. Perhaps you would head for the water. Perhaps you would find a patch of shade with a book. Look at the setting with that ordinary hour in mind. Check whether the walk starts at the door, whether the sea is within reach, or whether the quiet corner you pictured is a shared space. A small practical detail can tell you more than the view from the terrace."
          ],
          [
            "Which practice would you return to tomorrow?",
            "Read the description of a single session. Notice what catches your attention. It might be time to explore a movement slowly, a yoga practice with a teacher, or simply the chance to try something unfamiliar. If the description leaves you guessing, ask the person leading it what a morning together usually looks like and whether the practice can be adapted to your experience."
          ],
          [
            "How much of the day would you like to share?",
            "Take one day of the programme and read the spaces between sessions. Picture breakfast, the walk back to your room and the stretch of time before dinner. Some people enjoy a table already set with company. Others want an afternoon they can spend alone. Ask which moments are shared, which are optional and how much time is yours."
          ]
        ],
        "closing": "Keep your answers beside the itinerary. For an example of a retreat led by Alchimie’s founder, explore the [Earth to Heart retreat](/offers/?lang=en#earth-to-heart). To discover the somatic method behind it, visit the page for [the Earth to Heart book](/book/?lang=en)."
      },
      "it": {
        "path": "/journal/it/scegliere-un-ritiro/",
        "title": "Scegliere un ritiro tra luogo, pratica e ritmo",
        "description": "Tre domande per scegliere il luogo, la pratica e il ritmo delle giornate di un ritiro.",
        "photo": "Una donna riposa sulla sabbia",
        "opening": "Prima di leggere un altro programma, immagina la prima mattina del viaggio. Dove vorresti aprire gli occhi? Come passeresti l’ora prima di colazione? Quando più ritiri ti attirano allo stesso modo, puoi cominciare da qui.",
        "sections": [
          [
            "Dove passeresti un’ora qualunque?",
            "Immagina di uscire dalla tua stanza senza impegni. Forse prenderesti il sentiero verso il mare. Forse cercheresti un angolo all’ombra per leggere. Guarda il luogo pensando a quell’ora libera. Il sentiero parte dalla casa? Il mare è raggiungibile a piedi? Quell’angolo tranquillo è uno spazio comune? A volte un dettaglio concreto racconta più della vista dalla terrazza."
          ],
          [
            "Quale pratica avresti voglia di ripetere domani?",
            "Leggi la descrizione di una singola sessione. Che cosa ti incuriosisce? Potrebbe essere il tempo per esplorare un movimento con calma, una pratica yoga guidata o la possibilità di provare qualcosa per la prima volta. Se hai un dubbio, chiedi a chi conduce il ritiro come si svolge una mattina insieme e se la pratica si può adattare alla tua esperienza."
          ],
          [
            "Quanto tempo vorresti passare in compagnia?",
            "Scegli una giornata del programma e guarda gli intervalli tra una sessione e l’altra. Immagina la colazione, il ritorno in camera, le ore prima di cena. C’è chi ama trovare un posto a tavola in compagnia e chi desidera un pomeriggio tutto per sé. Chiedi quali momenti si vivono insieme, a quali puoi scegliere di partecipare e quanto tempo resta libero."
          ]
        ],
        "closing": "Tieni le tue risposte accanto al programma. Per conoscere un ritiro guidato dalla fondatrice di Alchimie, scopri [il ritiro Earth to Heart](/offers/?lang=it#earth-to-heart). Per avvicinarti al metodo somatico su cui si basa, visita la pagina del [libro Earth to Heart](/book/?lang=it)."
      }
    }
  }
]
$cms_seed$::jsonb) as entry(kind text, item_key text, document jsonb);

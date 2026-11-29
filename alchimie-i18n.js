/* ALCHIMIE · EN/IT runtime translation for Journey App, Account and Legal.
   Language is shared with the Platform via localStorage 'alchimie-lang' (or ?lang=it). */
(function () {
  var KEY = 'alchimie-lang';
  var lang = 'en';
  try {
    var q = new URLSearchParams(location.search).get('lang');
    if (q === 'it' || q === 'en') { localStorage.setItem(KEY, q); }
    lang = localStorage.getItem(KEY) === 'it' ? 'it' : 'en';
  } catch (e) {}
  window.ALC_LANG = lang;
  document.documentElement.lang = lang;

  var D = {

    'Welcome to the circle of kindred travellers': 'Benvenuti nel circolo dei viaggiatori affini',
    'Who chooses': 'Chi sceglie', 'Every place is read, weighed and chosen by hand': 'Ogni luogo è letto, ponderato e scelto a mano',
    'Edited by the ALCHIMIE editors, from Italy to Mexico': 'A cura degli editor di ALCHIMIE, dall’Italia al Messico',
    'Researched': 'Ricercato', 'We read, call and cross-check every stay before it enters the library.': 'Leggiamo, telefoniamo e verifichiamo ogni luogo prima che entri nella collezione.',
    'Considered': 'Ponderato', 'Each place is weighed on spirit, care and setting, never on commission.': 'Ogni luogo è valutato per spirito, cura e contesto, mai per la commissione.',
    'Never for sale': 'Mai in vendita', 'A stay cannot pay to be included. Partner places are always marked.': 'Un luogo non può pagare per entrare. I luoghi partner sono sempre indicati.',
    'A gift': 'Un regalo', 'Give a Soul Profile': 'Regala un Soul Profile', 'Give for €19': 'Regala per €19',
    'Twelve questions and three revealed matches, sent as a letter to someone you love.': 'Dodici domande e tre abbinamenti rivelati, inviati come una lettera a chi ami.',
    'For stays and retreat leaders': 'Per luoghi e guide di ritiri', 'Work with ALCHIMIE': 'Lavora con ALCHIMIE',
    'Partner places receive considered enquiries from members. Retreat leaders find venues for their groups.': 'I luoghi partner ricevono richieste ponderate dai membri. Le guide di ritiri trovano location per i loro gruppi.',
    'Write to us': 'Scrivici', 'Share my Soul Profile': 'Condividi il mio Soul Profile', 'A new season': 'Una nuova stagione',
    'Your season has changed. Retake your profile for three new matches.': 'La tua stagione è cambiata. Rifai il profilo per tre nuovi abbinamenti.',
    'Partner place': 'Luogo partner', 'Revealed with your shortlist': 'Rivelato con la tua selezione',
    'Why it fits you, photos and the link to book': 'Perché ti somiglia, foto e link per prenotare',
    'From €9 · Reveal': 'Da €9 · Rivela', 'Reveal for €9': 'Rivela per €9', 'Reveal your matches': 'Rivela i tuoi abbinamenti',
    'If none of the three feels right, we refund your €9.': 'Se nessuno dei tre ti somiglia, ti rimborsiamo i €9.',
    'Reserved for you': 'Riservati a te', 'Members read the full story': 'I membri leggono il racconto completo',
    'Gatherings': 'Incontri', 'Small circles at the houses we love': 'Piccoli cerchi nelle case che amiamo',
    'A few times a year the founder and members meet at one of the stays in the library. Members hear first and come at a member price.': 'Alcune volte l’anno la fondatrice e i membri si incontrano in uno dei luoghi della collezione. I membri lo sanno per primi e partecipano a prezzo riservato.',
    'Tell me first': 'Avvisami per prima', 'You will hear first': 'Lo saprai per prima', 'We will write to you first.': 'Ti scriveremo per prima.',
    'Most chosen': 'Il più scelto', 'One payment': 'Pagamento unico', 'One payment · sent by email': 'Pagamento unico · inviato via email',
    'A journey, given': 'Un viaggio in regalo',
    'Reveal your three matches for this Soul Profile, with compare and journal. Credited to your first month if you become a Member.': 'Rivela i tuoi tre abbinamenti per questo Soul Profile, con confronto e diario. Scalato dal primo mese se diventi Membro.',
    '€288 billed once a year · save €60': '€288 addebitati una volta l’anno · risparmi €60', '€288 a year · save €60 · €9 credited': '€288 l’anno · risparmi €60 · €9 scalati', 'Billed monthly · €9 credited': 'Addebito mensile · €9 scalati',
    'Founding members · 20% off your first year with the code FOUNDING at checkout.': 'Membri fondatori · 20% sul primo anno con il codice FOUNDING al pagamento.',
    'Gift noted. We will send the letter by email.': 'Regalo registrato. Invieremo la lettera via email.',
    'Your Soul Profile card is saved. Share it in your stories.': 'La card del tuo Soul Profile è salvata. Condividila nelle tue storie.',
    'My Soul Profile': 'Il mio Soul Profile', 'My three places': 'I miei tre luoghi', 'Revealed on ALCHIMIE': 'Rivelato su ALCHIMIE',
    'One member is open to travel together': 'Un membro è disponibile a viaggiare insieme', 'One member is open to travel here': 'Un membro è disponibile a viaggiare qui',
    // Journey App · onboarding
    'Soulful journey matchmaking': 'Matchmaking di viaggi dell’anima',
    'Find the place your soul is asking for': 'Trova il luogo che la tua anima sta cercando',
    'soulful stays, each hand-chosen by our editors. Twelve questions, three matches made for you alone. Keep them in your journal, share your journey with kindred souls and meet them at our gatherings, in real life. Your first match is free.': 'luoghi dell’anima, ciascuno scelto a mano dai nostri editor. Dodici domande, tre abbinamenti pensati solo per te. Conservali nel tuo diario, condividi il tuo viaggio con anime affini e ritrovale nei nostri incontri, nella vita reale. Il primo abbinamento è gratuito.',
    'Gatherings · Small circles at the houses we love': 'Incontri · Piccoli cerchi nelle case che amiamo',
    'Your private journal · Honest stories with photos and links · Post your dates and travel together · Gatherings at the houses we love, at a member price': 'Il tuo diario privato · Racconti sinceri con foto e link · Pubblica le tue date e viaggia insieme · Incontri nelle case che amiamo, a prezzo riservato',
    'Three new matches every time you retake your profile, your journal, the members’ circle and our gatherings at a member price.': 'Tre nuovi abbinamenti ogni volta che rifai il profilo, il tuo diario, il circolo dei membri e i nostri incontri a prezzo riservato.',
    'Begin your Soul Profile': 'Inizia il tuo Soul Profile',
    'Retake your Soul Profile': 'Rifai il tuo Soul Profile',
    'See my matches': 'Vedi i miei abbinamenti',
    '12 questions · about 4 minutes': '12 domande · circa 4 minuti',
    'Your Soul Profile': 'Il tuo Soul Profile',
    'What you need now, how you like to live, where the land should hold you.': 'Ciò di cui hai bisogno ora, come ami vivere, dove la terra dovrebbe accoglierti.',
    'Your matches': 'I tuoi abbinamenti',
    'Three stays chosen for you, with the reasons each one fits.': 'Tre luoghi scelti per te, con le ragioni per cui ciascuno ti somiglia.',
    'Your journal': 'Il tuo diario',
    'Keep the stays you love, compare them and write down what you hope for.': 'Conserva i luoghi che ami, confrontali e annota ciò che speri di trovare.',
    'Travel together': 'Viaggiare insieme',
    'Share real stays and your dates with members, and meet them there.': 'Condividi luoghi reali e le tue date con i membri, e incontrali lì.',
    'The members’ circle': 'Il circolo dei membri',
    'Real stays, shared by people who travel like you': 'Luoghi reali, condivisi da chi viaggia come te',
    'Your journal keeps the places that called you. The community is where members tell the truth about them: the room, the season, the moment it changed something. Post your dates and someone may write to join you.': 'Il tuo diario custodisce i luoghi che ti hanno chiamato. La community è dove i membri ne raccontano la verità: la stanza, la stagione, il momento in cui qualcosa è cambiato. Pubblica le tue date e qualcuno potrebbe scriverti per unirsi a te.',
    'A private journal for your stays, notes and comparisons': 'Un diario privato per i tuoi luoghi, le note e i confronti',
    'Honest stories from members, with photos and links to each stay': 'Racconti sinceri dei membri, con foto e link a ogni luogo',
    'Travel together: share your dates and meet kindred souls in real life': 'Viaggiare insieme: condividi le tue date e incontra anime affini nella vita reale',
    'Join the circle · from €24/mo': 'Entra nel circolo · da €24/mese',
    // Quiz
    '← Back': '← Indietro',
    'Intention': 'Intenzione', 'Your season': 'La tua stagione', 'Rhythm': 'Ritmo', 'Practice': 'Pratica', 'Landscape': 'Paesaggio', 'Company': 'Compagnia', 'Atmosphere': 'Atmosfera', 'Budget': 'Budget', 'Geography': 'Geografia', 'Togetherness': 'Socialità', 'Element': 'Elemento', 'Time': 'Tempo',
    'What is this journey for?': 'A cosa serve questo viaggio?',
    'Choose the one that feels truest today.': 'Scegli quella che oggi senti più vera.',
    'To rest, deeply': 'Riposare, profondamente', 'Sleep, silence, being looked after': 'Sonno, silenzio, essere accuditi',
    'To heal and reset the body': 'Curare e rigenerare il corpo', 'Ayurveda, detox, bodywork': 'Ayurveda, detox, trattamenti corporei',
    'To go inward': 'Andare dentro di sé', 'Practice, ceremony, transformation': 'Pratica, cerimonia, trasformazione',
    'To come back to joy': 'Tornare alla gioia', 'Food, sea, nature, laughter': 'Cibo, mare, natura, risate',
    'Which word is closest to where you are?': 'Quale parola è più vicina a dove ti trovi?', 'There is no wrong answer.': 'Non esiste una risposta sbagliata.',
    'I need ground under my feet': 'Ho bisogno di terra sotto i piedi', 'I am ready to let something go': 'È il momento di lasciare andare qualcosa',
    'Something new is beginning': 'Qualcosa di nuovo sta iniziando', 'I have cared for everyone but me': 'Ho curato tutti, tranne me',
    'How should the days unfold?': 'Come dovrebbero scorrere le giornate?',
    'Unscheduled': 'Senza programma', 'Nothing asked of me': 'Nessuno mi chiede nulla',
    'A gentle practice each morning': 'Una pratica dolce ogni mattina', 'Then the day is mine': 'Poi la giornata è mia',
    'A full, guided programme': 'Un programma completo e guidato', 'Held from morning to night': 'Accompagnati da mattina a sera',
    'Which practice calls you?': 'Quale pratica ti chiama?',
    'Yoga and breath': 'Yoga e respiro', 'Movement, meditation, pranayama': 'Movimento, meditazione, pranayama',
    'Spa, Ayurveda, bodywork': 'Spa, Ayurveda, trattamenti', 'Hands, heat, water': 'Mani, calore, acqua',
    'Ceremony and plant medicine': 'Cerimonia e medicina vegetale', 'Guided, held, profound': 'Guidata, accompagnata, profonda',
    'The table': 'La tavola', 'Food, wine, slow lunches': 'Cibo, vino, pranzi lenti',
    'The waves': 'Le onde', 'Surf at dawn, rest by noon': 'Surf all’alba, riposo a mezzogiorno',
    'Where should the land hold you?': 'Dove dovrebbe accoglierti la terra?',
    'By the sea': 'Al mare', 'Salt, horizon, tides': 'Sale, orizzonte, maree',
    'In the jungle': 'Nella giungla', 'Green, humid, alive': 'Verde, umida, viva',
    'Countryside and vineyards': 'Campagna e vigneti', 'Olive trees, stone, long light': 'Ulivi, pietra, luce lunga',
    'Mountains, lakes, forest': 'Montagne, laghi, foreste', 'Cool air, still water': 'Aria fresca, acqua ferma',
    'Desert and far edges': 'Deserto e confini lontani', 'Space and silence': 'Spazio e silenzio',
    'Who is coming with you?': 'Chi viene con te?',
    'I go alone': 'Viaggio in solitudine', 'With my partner': 'Con il mio partner', 'Friends or family': 'Amici o famiglia',
    'A group I lead': 'Un gruppo che guido', 'I am looking for a retreat venue': 'Cerco una location per un ritiro',
    'How should the place feel?': 'Come dovrebbe essere il luogo?',
    'Simple and barefoot': 'Semplice e a piedi nudi', 'Wood, linen, no shoes': 'Legno, lino, niente scarpe',
    'Authentic and local': 'Autentico e locale', 'Old walls, family hosts': 'Muri antichi, ospiti di famiglia',
    'Designed and considered': 'Progettato con cura', 'Architecture you remember': 'Un’architettura che ricordi',
    'Quietly luxurious': 'Lusso silenzioso', 'Every detail taken care of': 'Ogni dettaglio curato',
    'Per night, you are comfortable with…': 'A notte, ti senti a tuo agio con…', 'We use this to rank, never to hide.': 'Lo usiamo per ordinare, mai per nascondere.',
    'Under €150': 'Meno di €150', 'Beyond €700': 'Oltre €700',
    'Where in the world?': 'Dove nel mondo?',
    'The Americas': 'Le Americhe', 'Africa and Oceania': 'Africa e Oceania', 'Anywhere it calls me': 'Ovunque mi chiami',
    'How much company do you want there?': 'Quanta compagnia desideri?',
    'Solitude': 'Solitudine', 'Few rooms, few voices': 'Poche stanze, poche voci',
    'Some company': 'Un po’ di compagnia', 'Shared meals, private days': 'Pasti condivisi, giornate private',
    'Circles, classes, new friends': 'Cerchi, lezioni, nuovi amici',
    'Which element are you drawn to?': 'Quale elemento ti attrae?', 'Trust the first one you felt.': 'Fidati del primo che hai sentito.',
    'Flow, release, cleansing': 'Flusso, rilascio, purificazione', 'Ground, body, nourishment': 'Radici, corpo, nutrimento',
    'Energy, courage, change': 'Energia, coraggio, cambiamento', 'Space, breath, clarity': 'Spazio, respiro, chiarezza',
    'How long can you stay?': 'Quanto puoi restare?',
    'A long weekend': 'Un weekend lungo', 'Three or four nights': 'Tre o quattro notti', 'A week': 'Una settimana',
    'Two weeks or more': 'Due settimane o più', 'Time for real change': 'Il tempo per un vero cambiamento',
    // Archetype bodies
    'You are looking for ground: a place that holds you steady while you return to your own rhythm.': 'Cerchi radici: un luogo che ti dia stabilità mentre ritrovi il tuo ritmo.',
    'You are ready to put something down. Water, warmth and time will do most of the work.': 'È tempo di posare qualcosa. Acqua, calore e tempo faranno gran parte del lavoro.',
    'Something new is beginning. You want a place with energy, practice and a little daring.': 'Qualcosa di nuovo sta iniziando. Cerchi un luogo con energia, pratica e un po’ di audacia.',
    'You have cared for everyone else. This journey is about being looked after, completely.': 'Hai curato tutti gli altri. Questo viaggio è per lasciarti accudire, completamente.',
    // Email gate
    'Your profile is complete': 'Il tuo profilo è completo',
    'Leave your email to keep your Soul Profile and your matches. One letter a month from the editors, nothing more.': 'Lascia la tua email per conservare il Soul Profile e i tuoi abbinamenti. Una lettera al mese dagli editor, nient’altro.',
    'Your email': 'La tua email', 'Reveal my matches': 'Rivela i miei abbinamenti',
    'Please enter a valid email address.': 'Inserisci un indirizzo email valido.', 'Skip for now': 'Salta per ora',
    // Results
    'Your three matches': 'I tuoi tre abbinamenti', 'Retake profile': 'Rifai il profilo',
    'Closest to your profile': 'Il più vicino al tuo profilo', 'The same feeling, elsewhere': 'La stessa sensazione, altrove', 'A soulful surprise': 'Una sorpresa per l’anima',
    'Illustrative image': 'Immagine illustrativa', 'View →': 'Vedi →', '+ Compare': '+ Confronta', '✓ Comparing': '✓ In confronto', 'In budget': 'Nel budget',
    'Reveal your full shortlist': 'Rivela la tua selezione completa',
    'Three stays, chosen for you alone. Compare them side by side and keep notes in your journal.': 'Tre luoghi, scelti solo per te. Confrontali fianco a fianco e prendi appunti nel tuo diario.',
    'From €9 · Unlock': 'Da €9 · Sblocca', 'One more stay is yours': 'Un altro luogo ti aspetta',
    // Detail
    '← Matches': '← Abbinamenti', 'Lived by Alchimie': 'Vissuto da Alchimie', 'Why it matches you': 'Perché ti somiglia',
    'In the library': 'Nella collezione', 'Setting': 'Ambiente', 'Practices': 'Pratiche', 'Feel': 'Atmosfera', 'Ideal for': 'Ideale per', 'Season of life': 'Stagione della vita',
    'Price': 'Prezzo', 'Type': 'Tipologia', 'On request': 'Su richiesta',
    '♡ Save to journal': '♡ Salva nel diario', '♥ Saved': '♥ Salvato', '✓ In compare': '✓ In confronto',
    'Visit the house ↗': 'Visita la casa ↗', 'Plan it with Alchimie': 'Organizzalo con Alchimie',
    'Infinity pool above the rainforest': 'Piscina a sfioro sopra la foresta pluviale',
    // Compare
    'Side by side': 'Fianco a fianco', 'Compare': 'Confronta',
    'Up to three stays. The strongest fit is marked.': 'Fino a tre luoghi. Il più affine è segnalato.',
    'Add stays from your matches with “+ Compare”.': 'Aggiungi luoghi dai tuoi abbinamenti con “+ Confronta”.',
    'Go to my matches': 'Vai ai miei abbinamenti', 'Remove': 'Rimuovi',
    // Nav
    'Match': 'Match', 'Matches': 'Abbinamenti', 'Journal': 'Diario', 'Member': 'Membro', 'Unlocked': 'Sbloccato', 'Journey App': 'Journey App',
    // Journal & community
    'Your space': 'Il tuo spazio', 'My journal': 'Il mio diario', 'Community': 'Community',
    'Tap ♡ on any match to keep it here, with your own notes.': 'Tocca ♡ su un abbinamento per conservarlo qui, con le tue note.',
    'Your notes: dates, who to bring, what you hope for…': 'Le tue note: date, con chi andare, cosa speri di trovare…',
    'Share with the community': 'Condividi con la community', 'Shared · share again': 'Condiviso · condividi di nuovo', 'Close': 'Chiudi',
    'Why this stay, what you hope to find there…': 'Perché questo luogo, cosa speri di trovarci…',
    'From': 'Dal', 'To': 'Al',
    'Open to travel together. Members can write to me to join on these dates.': 'Disponibile a viaggiare insieme. I membri possono scrivermi per unirsi in queste date.',
    'Share to community': 'Condividi nella community', 'Members share · Join': 'Condividono i membri · Unisciti',
    'Members only': 'Solo per i membri', 'Stories from those who went': 'Racconti di chi c’è stato',
    'Members share honest stories from the stays in the library, with photos and links, and post their dates so kindred souls can write to travel together.': 'I membri condividono racconti sinceri dei luoghi della collezione, con foto e link, e pubblicano le loro date perché anime affini possano scrivere e viaggiare insieme.',
    'Become a Member': 'Diventa Membro', 'Share an experience': 'Condividi un’esperienza', 'Which stay?': 'Quale luogo?',
    'What did it feel like? What would you tell a friend?': 'Cosa hai provato? Cosa racconteresti a chi ami?',
    'Publish': 'Pubblica', 'No stories yet. Yours can be the first.': 'Ancora nessun racconto. Il tuo può essere il primo.',
    'All stories': 'Tutti i racconti', 'Open to join': 'Aperto a unirsi', 'Visit the stay ↗': 'Visita il luogo ↗',
    'Write to join': 'Scrivi per unirti', 'Message sent': 'Messaggio inviato', 'Dates to agree': 'Date da concordare',
    'Write to': 'Scrivi a', 'Send message': 'Invia messaggio',
    'Introduce yourself, say which days suit you and what you would love to share.': 'Presentati, indica i giorni che preferisci e cosa ti piacerebbe condividere.',
    'Going for the hot springs and early yoga by the volcano. Would love one or two kindred souls to share dinners and the morning hike.': 'Vado per le sorgenti termali e lo yoga all’alba vicino al vulcano. Mi piacerebbe trovare una o due anime affini per condividere le cene e la camminata del mattino.',
    'A week of silence, thermal water and long lunches on the terrace. Happy to share a car from Rome.': 'Una settimana di silenzio, acque termali e lunghi pranzi in terrazza. Felice di condividere l’auto da Roma.',
    // Paywall
    'Unlock your matches': 'Sblocca i tuoi abbinamenti', 'Choose how you travel with us': 'Scegli come viaggiare con noi',
    'This journey': 'Questo viaggio', 'Member, yearly': 'Membro, annuale', 'Member, monthly': 'Membro, mensile',
    'Reveal your three matches for this Soul Profile, with compare and journal. Yours to keep.': 'Rivela i tuoi tre abbinamenti per questo Soul Profile, con confronto e diario. Per sempre tuoi.',
    '€288 billed once a year': '€288 addebitati una volta l’anno',
    'Three new matches every time you retake your profile, your journal and the members’ circle.': 'Tre nuovi abbinamenti ogni volta che rifai il profilo, il tuo diario e il circolo dei membri.',
    'Billed monthly · cancel anytime': 'Addebito mensile · disdici quando vuoi',
    'The full membership and the members’ circle, month to month.': 'La membership completa e il circolo dei membri, mese per mese.',
    'Included · the members’ circle': 'Incluso · il circolo dei membri',
    'Share real stays and meet people who travel like you': 'Condividi luoghi reali e incontra chi viaggia come te',
    'Your private journal · Honest stories with photos and links · Post your dates and travel together': 'Il tuo diario privato · Racconti sinceri con foto e link · Pubblica le tue date e viaggia insieme',
    'Unlock for €9': 'Sblocca per €9', 'Join for €29/mo': 'Entra per €29/mese', 'Join for €288/yr': 'Entra per €288/anno',
    '€24/mo': '€24/mese', '€29/mo': '€29/mese', 'once': 'una volta',
    'Secure payment by Stripe. Membership renews automatically; cancel anytime from your receipt email. By continuing you agree to our': 'Pagamento sicuro con Stripe. La membership si rinnova automaticamente; puoi disdire in qualsiasi momento dall’email di ricevuta. Continuando accetti i nostri',
    'Terms': 'Termini', 'and': 'e', 'Privacy Policy': 'Informativa sulla privacy',
    'Demo mode · no payment taken': 'Modalità demo · nessun pagamento',
    // Toasts
    'Payment received. Welcome, Member.': 'Pagamento ricevuto. Benvenuta tra i Membri.',
    'Payment received. All matches unlocked.': 'Pagamento ricevuto. Tutti gli abbinamenti sbloccati.',
    'Compare holds three stays. Remove one first.': 'Il confronto contiene tre luoghi. Rimuovine uno prima.',
    'Saved to your journal': 'Salvato nel tuo diario', 'Added to compare': 'Aggiunto al confronto',
    'Request sent. We will write within two days.': 'Richiesta inviata. Ti scriveremo entro due giorni.',
    'Add your email in your profile so we can reply.': 'Aggiungi la tua email nel profilo per ricevere risposta.',
    'Welcome, Member.': 'Ti diamo il benvenuto tra i Membri.', 'All matches unlocked.': 'Tutti gli abbinamenti sbloccati.',
    'Add a few words or your dates': 'Aggiungi qualche parola o le tue date',
    'Shared. Members can now write to join you.': 'Condiviso. Ora i membri possono scriverti per unirsi a te.',
    'Shared with the community': 'Condiviso con la community', 'Write a few words first': 'Scrivi prima qualche parola',
    'Add your email in your profile so they can reply': 'Aggiungi la tua email nel profilo per ricevere risposta',
    // Account
    'Soul Profile': 'Soul Profile', 'Waiting list': 'Lista d’attesa', 'Secure · 256-bit': 'Sicuro · 256-bit',
    'The Inner Circle': 'L’Inner Circle', 'Belong to the curation.': 'Appartieni alla selezione.',
    'Member rates at every house, the private index, and a circle of like-minded souls.': 'Tariffe riservate in ogni casa, l’indice privato e un circolo di anime affini.',
    'Sign in': 'Accedi', 'Create account': 'Crea account', 'Full name': 'Nome e cognome', 'Email': 'Email', 'Password': 'Password', 'Forgot?': 'Dimenticata?', 'or': 'oppure',
    'Continue with Google': 'Continua con Google', 'Continue with Apple': 'Continua con Apple', 'By continuing you agree to the': 'Continuando accetti i',
    'Choose your membership.': 'Scegli la tua membership.', 'Annual · save 17%': 'Annuale · risparmi il 17%', 'Monthly': 'Mensile',
    'Cancel anytime from your account. Prices include VAT where applicable.': 'Disdici quando vuoi dal tuo account. I prezzi includono l’IVA ove applicabile.',
    '← Change plan': '← Cambia piano', 'Payment': 'Pagamento', 'Card number': 'Numero della carta', 'Expiry': 'Scadenza', 'CVC': 'CVC', 'Name on card': 'Titolare della carta', 'Country': 'Paese',
    'Italy': 'Italia', 'México': 'Messico', 'United States': 'Stati Uniti', 'United Kingdom': 'Regno Unito', 'France': 'Francia', 'Spain': 'Spagna', 'Germany': 'Germania', 'Switzerland': 'Svizzera',
    'Payments are processed securely by Stripe. ALCHIMIE never stores your card details. Renews automatically; cancel anytime.': 'I pagamenti sono gestiti in sicurezza da Stripe. ALCHIMIE non conserva mai i dati della tua carta. Rinnovo automatico; disdici quando vuoi.',
    'Your membership': 'La tua membership', 'Apply': 'Applica', 'Subtotal': 'Subtotale', 'Founding member · 20%': 'Membro fondatore · 20%', 'VAT': 'IVA', 'Included': 'Inclusa', 'Due today': 'Da pagare oggi',
    'Inner Circle · By invitation': 'Inner Circle · Su invito', 'Tell us about your journey.': 'Raccontaci il tuo viaggio.',
    'We review every application personally and reply within five days. You are only charged once accepted.': 'Leggiamo personalmente ogni candidatura e rispondiamo entro cinque giorni. L’addebito avviene solo dopo l’accettazione.',
    'Where do you live?': 'Dove vivi?', 'What are you seeking this year?': 'Cosa cerchi quest’anno?', 'Referred by (optional)': 'Su presentazione di (facoltativo)', 'Send application': 'Invia candidatura',
    'Go to my account': 'Vai al mio account', 'Explore the collection': 'Esplora la collezione', 'My account': 'Il mio account', 'Sign out': 'Esci',
    'Membership': 'Membership', 'Next payment': 'Prossimo pagamento', 'Card': 'Carta', 'Change plan': 'Cambia piano', 'Manage billing': 'Gestisci fatturazione',
    'Unlocked for you': 'Sbloccato per te', 'Profile': 'Profilo', 'Name': 'Nome', 'Circle letter': 'Lettera del circolo', 'Subscribed': 'Iscrizione attiva', 'Edit profile': 'Modifica profilo',
    'Privacy': 'Privacy', 'Help': 'Aiuto', 'Your name': 'Il tuo nome', 'At least 8 characters': 'Almeno 8 caratteri', 'MM / YY': 'MM / AA', 'Promo code': 'Codice promozionale',
    'City, country': 'Città, paese', 'Rest, a practice, a ceremony, a place to return to…': 'Riposo, una pratica, una cerimonia, un luogo a cui tornare…', 'A member\u2019s name': 'Il nome di un membro', "A member's name": 'Il nome di un membro',
    'Please add your name.': 'Aggiungi il tuo nome.', 'Please enter a valid email.': 'Inserisci un’email valida.', 'Password needs at least 8 characters.': 'La password deve avere almeno 8 caratteri.',
    'Please check the card number.': 'Controlla il numero della carta.', 'Expiry should look like MM / YY.': 'La scadenza deve essere nel formato MM / AA.', 'Please check the CVC.': 'Controlla il CVC.', 'Please add the name on the card.': 'Aggiungi il titolare della carta.',
    'Always open': 'Sempre aperto', 'Membership by application': 'Membership su candidatura', 'Billed monthly': 'Addebito mensile', 'Continue free': 'Continua gratis', 'Become a member': 'Diventa membro',
    'Payment received': 'Pagamento ricevuto', 'Welcome to the circle.': 'Ti diamo il benvenuto nel circolo.', 'Application received': 'Candidatura ricevuta', 'Thank you for writing.': 'Grazie per averci scritto.',
    'We read every application personally and will reply within five days.': 'Leggiamo personalmente ogni candidatura e risponderemo entro cinque giorni.',
    'Profile created': 'Profilo creato', 'Welcome, traveller.': 'Ti diamo il benvenuto.', 'The public catalogue and the Journal are yours. Upgrade whenever you feel called.': 'Il catalogo pubblico e il Journal sono tuoi. Passa a un piano superiore quando lo senti.',
    'Welcome back.': 'Felici di rivederti.', 'Begin your journey.': 'Inizia il tuo viaggio.', 'Sign in to your saved places, matches and member rates.': 'Accedi ai tuoi luoghi salvati, abbinamenti e tariffe riservate.',
    'Create your profile, then choose how you would like to belong.': 'Crea il tuo profilo, poi scegli come desideri appartenere.',
    'Founding member rate applied.': 'Tariffa membro fondatore applicata.', 'That code isn’t valid. Try FOUNDING.': 'Codice non valido. Prova FOUNDING.',
    'Application under review': 'Candidatura in revisione', 'Free profile': 'Profilo gratuito', 'Active': 'Attiva', 'Processing': 'In elaborazione',
    'Free': 'Gratuito', 'Traveller': 'Viaggiatore', 'Most chosen': 'Il più scelto', 'By invitation': 'Su invito', 'Inner Circle': 'Inner Circle',
    'The public catalogue': 'Il catalogo pubblico', 'The Journal, in full': 'Il Journal, completo', 'Monthly Circle letter': 'La lettera mensile del circolo',
    'Member rates at every house': 'Tariffe riservate in ogni casa', 'The private index': 'L’indice privato', 'Priority on gatherings': 'Priorità sugli incontri', 'Saved Soul Profile & matches': 'Soul Profile e abbinamenti salvati',
    'Everything in Member': 'Tutto ciò che include Membro', 'A private concierge': 'Un concierge privato', 'Journeys composed for you': 'Viaggi composti per te', 'Founder dinners worldwide': 'Cene con la fondatrice nel mondo',
    'Member rates': 'Tariffe riservate', 'Private concierge': 'Concierge privato', 'Journey matchmaking': 'Matchmaking di viaggio', 'Soulful places · Worldwide': 'Luoghi dell’anima · Nel mondo',
    // Legal chrome
    'Cookies': 'Cookie', 'Affiliate disclosure': 'Informativa affiliazioni', 'Questions about this page:': 'Domande su questa pagina:', 'Legal · Last updated': 'Note legali · Ultimo aggiornamento',
    // Taxonomy (reasons, rows)
    'Forest': 'Foresta', 'Countryside': 'Campagna', 'Vineyard': 'Vigneto', 'Sea': 'Mare', 'Mountain': 'Montagna', 'City': 'Città', 'Hills': 'Colline', 'Lake': 'Lago', 'Town': 'Paese', 'Village': 'Borgo', 'Garden': 'Giardino', 'Island': 'Isola', 'Jungle': 'Giungla', 'River': 'Fiume', 'Desert': 'Deserto', 'Varied': 'Vario',
    'Food & wine': 'Cibo e vino', 'Nature immersion': 'Immersione nella natura', 'Holiday': 'Vacanza', 'Forest bathing': 'Forest bathing', 'Wellness': 'Benessere', 'Beauty': 'Bellezza', 'Meditation': 'Meditazione', 'Slow living': 'Vita lenta', 'Art': 'Arte', 'Creativity': 'Creatività', 'Heritage': 'Patrimonio', 'Design': 'Design', 'Climbing': 'Arrampicata', 'Thalasso': 'Talasso', 'Sports': 'Sport', 'Rural life': 'Vita rurale', 'Workshops': 'Workshop', 'Holistic': 'Olistico', 'Weaving': 'Tessitura', 'Craft heritage': 'Artigianato', 'Architecture': 'Architettura', 'Retreat': 'Ritiro', 'Events': 'Eventi', 'Wellbeing': 'Benessere', 'Olive oil': 'Olio d’oliva', 'Art residency': 'Residenza d’artista', 'Pilgrimage': 'Pellegrinaggio', 'Diving': 'Immersioni', 'Plant medicine': 'Medicina vegetale', 'Silence': 'Silenzio', 'Movement': 'Movimento', 'Cycling': 'Ciclismo', 'Wild wellness': 'Benessere selvaggio', 'Teacher training': 'Formazione insegnanti', 'Social impact': 'Impatto sociale', 'Culture': 'Cultura', 'Massage': 'Massaggi', 'Healing': 'Guarigione', 'Ceremony': 'Cerimonia', 'Treatments': 'Trattamenti', 'Health': 'Salute', 'Excursions': 'Escursioni', 'Regenerative': 'Rigenerativo', 'Residency': 'Residenza', 'Deep retreat': 'Ritiro profondo', 'Volunteering': 'Volontariato', 'Dance': 'Danza', 'Solo retreat': 'Ritiro in solitaria', 'Ancestral practices': 'Pratiche ancestrali', 'Music': 'Musica', 'Daily activities': 'Attività quotidiane',
    'Eco': 'Eco', 'Authentic': 'Autentico', 'Luxury': 'Lusso', 'Simple': 'Semplice', 'Bohemian': 'Bohémien', 'Home-feel': 'Come a casa', 'Welcoming': 'Accogliente', 'Rural': 'Rurale', 'Upscale': 'Raffinato', 'Unique': 'Unico', 'Elegant': 'Elegante', 'Rustic': 'Rustico', 'Rooted': 'Radicato', 'Grand': 'Grandioso', 'Barefoot': 'A piedi nudi',
    'Couple': 'Coppia', 'Friends & family': 'Amici e famiglia', 'Group retreat': 'Ritiro di gruppo', 'Retreat leader': 'Guida di ritiri', 'Solo': 'In solitaria', 'Wellness seeker': 'Cercatore di benessere', 'Creative': 'Creativi', 'Digital nomad': 'Nomade digitale', 'Volunteer': 'Volontari',
    'Root': 'Radice', 'Hearth': 'Focolare', 'Dissolve': 'Dissolvere', 'Tend': 'Prendersi cura', 'Kindle': 'Accendere', 'Descend': 'Discendere',
    'Earth': 'Terra', 'Water': 'Acqua', 'Air': 'Aria', 'Fire': 'Fuoco',
    'Europe': 'Europa', 'Asia': 'Asia', 'Africa': 'Africa', 'Oceania': 'Oceania', 'Central & South America': 'America Centrale e del Sud', 'Worldwide': 'Nel mondo',
    'Greece': 'Grecia', 'Netherlands': 'Paesi Bassi', 'Portugal': 'Portogallo', 'UK': 'Regno Unito', 'Cambodia': 'Cambogia', 'Indonesia': 'Indonesia', 'Japan': 'Giappone', 'Philippines': 'Filippine', 'Thailand': 'Thailandia', 'Morocco': 'Marocco', 'Brazil': 'Brasile', 'Dominican Republic': 'Repubblica Dominicana', 'Mexico': 'Messico', 'Peru': 'Perù', 'Australia': 'Australia', 'South Africa': 'Sudafrica', 'Sardinia': 'Sardegna', 'Kenya': 'Kenya'
  };
  var MONTHS = { Jan:'gen', Feb:'feb', Mar:'mar', Apr:'apr', May:'mag', Jun:'giu', Jul:'lug', Aug:'ago', Sep:'set', Sept:'set', Oct:'ott', Nov:'nov', Dec:'dic',
    January:'gennaio', February:'febbraio', March:'marzo', April:'aprile', June:'giugno', July:'luglio', August:'agosto', September:'settembre', October:'ottobre', November:'novembre', December:'dicembre' };
  var ADJ = { Rooted:['Radicato','Radicata'], Unbound:['Libero','Libera'], Kindled:['Acceso','Accesa'], Tended:['Custodito','Custodita'] };
  var NOUN = { Tide:['La Marea',1], Soil:['La Terra',1], Flame:['La Fiamma',1], Wind:['Il Vento',0] };
  var R = [
    [/^Question (\d+) of (\d+)$/, 'Domanda $1 di $2'],
    [/^Reserved for (The .+)$/, function (m, a) { return 'Riservati a ' + (tr(a) || a).trim().replace(/^La /, 'la ').replace(/^Il /, 'il '); }],
    [/^For (The .+)$/, function (m, a) { return 'Per ' + (tr(a) || a).trim().replace(/^La /, 'la ').replace(/^Il /, 'il '); }],
    [/^(\d+) members are open to travel together$/, '$1 membri sono disponibili a viaggiare insieme'],
    [/^(\d+) members are open to travel here$/, '$1 membri sono disponibili a viaggiare qui'],
    [/^Trusted by (.+) members$/, 'Scelto da $1 membri'],
    [/^(\d+)% fit$/, 'affinità $1%'],
    [/^Strongest fit · (\d+)%$/, 'Il più affine · $1%'],
    [/^Match (\d+)$/, 'Abbinamento $1'],
    [/^Compare · (\d+)$/, 'Confronta · $1'],
    [/^Chosen from (\d+) stays, read against your profile$/, 'Scelti tra $1 luoghi, letti alla luce del tuo profilo'],
    [/^(\d+) more stays are yours$/, 'Altri $1 luoghi ti aspettano'],
    [/^(€+) per night$/, '$1 a notte'],
    [/^You already wrote to (.+)$/, 'Hai già scritto a $1'],
    [/^Message sent to (.+)$/, 'Messaggio inviato a $1'],
    [/^Billed annually · (.+)$/, 'Addebito annuale · $1'],
    [/^Pay (.+)$/, 'Paga $1'],
    [/^Your Member access is open\. A receipt is on its way to (.+)\.$/, 'Il tuo accesso da Membro è attivo. La ricevuta sta arrivando a $1.'],
    [/^Welcome, (.+)\.$/, 'Ciao, $1.'],
    [/^The (Rooted|Unbound|Kindled|Tended) (Tide|Soil|Flame|Wind)$/, function (m, a, n) { var N = NOUN[n]; return N[0] + ' ' + ADJ[a][N[1]]; }],
    [/^©\s*MMXXVI ALCHIMIE$/, '© MMXXVI ALCHIMIE']
  ];
  var norm = function (s) { return s.replace(/\s+/g, ' ').trim(); };
  var dates = function (s) { return s.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)\b/g, function (m, d, mo) { return d + ' ' + MONTHS[mo]; }); };
  function tr(raw) {
    var k = norm(raw); if (!k || !/[A-Za-z]/.test(k)) return null;
    var out = null;
    if (Object.prototype.hasOwnProperty.call(D, k)) out = D[k];
    else {
      for (var i = 0; i < R.length; i++) if (R[i][0].test(k)) { out = k.replace(R[i][0], R[i][1]); break; }
      if (out === null && k.indexOf(', ') > -1) { var parts = k.split(', '); if (parts.every(function (p) { return D[p]; })) out = parts.map(function (p) { return D[p]; }).join(', '); }
      if (out === null && k.indexOf(' · ') > -1) { var ps = k.split(' · '); var any = false; var t = ps.map(function (p) { if (D[p]) { any = true; return D[p]; } return p; }); if (any) out = t.join(' · '); }
      if (out === null && /\d{1,2} [A-Z][a-z]{2}/.test(k)) { var dd = dates(k); if (dd !== k) out = dd; }
    }
    if (out === null || out === k) return null;
    var lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    return lead + out + trail;
  }
  var ATTRS = ['placeholder', 'alt', 'aria-label', 'title'];
  function skip(el) { return el && el.closest && el.closest('script,style,textarea,[data-no-i18n]'); }
  function doText(n) { if (skip(n.parentElement)) return; var t = tr(n.nodeValue); if (t !== null) n.nodeValue = t; }
  function doEl(el) {
    if (el.closest && el.closest('script,style,[data-no-i18n]')) return;
    for (var i = 0; i < ATTRS.length; i++) { var v = el.getAttribute(ATTRS[i]); if (v) { var t = tr(v); if (t !== null) el.setAttribute(ATTRS[i], t); } }
    if (el.tagName === 'OPTION') { var o = tr(el.textContent); if (o !== null) el.textContent = o; }
  }
  function walk(root) {
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1) return;
    doEl(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), n;
    while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doEl(n);
  }
  window.ALC_T = function (s) { return lang === 'it' ? (tr(s) || s) : s; };

  function addSwitch() {
    if (document.getElementById('alc-lang')) return;
    var b = document.createElement('div');
    b.id = 'alc-lang'; b.setAttribute('data-no-i18n', '');
    b.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:9999;display:flex;background:#f7f9f9;border:1px solid #262a2c;font-family:Jost,sans-serif;font-size:10px;letter-spacing:.24em';
    ['en', 'it'].forEach(function (l) {
      var x = document.createElement('button');
      x.textContent = l.toUpperCase();
      x.style.cssText = 'border:none;cursor:pointer;padding:10px 12px;min-width:44px;font:inherit;letter-spacing:inherit;' + (l === lang ? 'background:#262a2c;color:#f7f9f9' : 'background:transparent;color:#262a2c');
      x.onclick = function () { if (l === lang) return; try { localStorage.setItem(KEY, l); } catch (e) {} var u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.toString(); };
      b.appendChild(x);
    });
    document.body.appendChild(b);
  }
  function start() {
    addSwitch();
    if (lang !== 'it') return;
    walk(document.body);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doEl(m.target);
        else m.addedNodes.forEach(walk);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

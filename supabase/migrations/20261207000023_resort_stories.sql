-- Two editorial photographs and a short film accompany each existing resort concept.
with places(id,slug,name) as (
  values
    ('2f8e9eff-9cec-523a-857f-b1cfc339e019', 'cala-di-ginepro', 'Cala di Ginepro'),
    ('893f102f-099f-52c2-ae2c-f50a65f32c99', 'casa-della-nebbia', 'Casa della Nebbia'),
    ('7f8d0894-6489-5fde-94ff-5351e4e6a8c2', 'corte-della-creta', 'Corte della Creta'),
    ('bb24b678-7595-523f-b2d8-0730b8375c29', 'padiglione-delle-piogge', 'Padiglione delle Piogge'),
    ('c1566503-c0df-5498-906b-7be11586a278', 'isola-delle-maree', 'Isola delle Maree'),
    ('44962618-9238-53a8-aa62-511ac850692f', 'radura-di-resina', 'Radura di Resina'),
    ('18d990ac-fc1e-5308-b5d2-4c335fbe7277', 'loggia-dei-limoni', 'Loggia dei Limoni'),
    ('af85535b-a6ac-533c-8e4b-77be0ab0d3c3', 'casa-del-basalto', 'Casa del Basalto'),
    ('e14cdc00-d9c1-5155-8a28-cd7844ee3270', 'tenda-della-duna', 'Tenda della Duna'),
    ('30cdaa2a-1bfb-53cd-80a8-bf475785fd68', 'terrazza-del-te', 'Terrazza del Tè'),
    ('c908777d-ed47-59ba-8698-092f6f909d15', 'casa-delle-mangrovie', 'Casa delle Mangrovie'),
    ('78ee4955-d0e9-5e8d-9de5-25db65d925ce', 'chiostro-della-fonte', 'Chiostro della Fonte')
), photographs(slug,scene,bytes,width,height) as (
  values
    ('cala-di-ginepro', 'suite', 161524, 1320, 880),
    ('cala-di-ginepro', 'practice', 272536, 880, 1100),
    ('casa-della-nebbia', 'suite', 132130, 1200, 800),
    ('casa-della-nebbia', 'practice', 185360, 960, 1200),
    ('corte-della-creta', 'suite', 209346, 1440, 960),
    ('corte-della-creta', 'practice', 102048, 900, 1125),
    ('padiglione-delle-piogge', 'suite', 176644, 1320, 880),
    ('padiglione-delle-piogge', 'practice', 189112, 880, 1100),
    ('isola-delle-maree', 'suite', 182218, 1200, 800),
    ('isola-delle-maree', 'practice', 164886, 960, 1200),
    ('radura-di-resina', 'suite', 200278, 1440, 960),
    ('radura-di-resina', 'practice', 87184, 900, 1125),
    ('loggia-dei-limoni', 'suite', 174396, 1320, 880),
    ('loggia-dei-limoni', 'practice', 285260, 880, 1100),
    ('casa-del-basalto', 'suite', 103636, 1200, 800),
    ('casa-del-basalto', 'practice', 116518, 960, 1200),
    ('tenda-della-duna', 'suite', 206376, 1440, 960),
    ('tenda-della-duna', 'practice', 76012, 900, 1125),
    ('terrazza-del-te', 'suite', 166694, 1320, 880),
    ('terrazza-del-te', 'practice', 115092, 880, 1100),
    ('casa-delle-mangrovie', 'suite', 224250, 1200, 800),
    ('casa-delle-mangrovie', 'practice', 287778, 960, 1200),
    ('chiostro-della-fonte', 'suite', 176010, 1440, 960),
    ('chiostro-della-fonte', 'practice', 200908, 900, 1125)
), passages(slug,scene,lang,heading,body,caption) as (
  values
    ('cala-di-ginepro', 'suite', 'en', 'A room above the cove', 'The granite runs from the hillside into the window seat. On a hot afternoon the stone holds its cool, while linen curtains catch the air coming off the bay. From the bed, the juniper canopy almost hides the water.', 'Pale linen and a granite window seat look out towards the bay.'),
    ('cala-di-ginepro', 'suite', 'it', 'La stanza sopra la cala', 'Il granito del pendio arriva fino alla seduta sotto la finestra. Nei pomeriggi caldi la pietra rimane fresca e le tende di lino si gonfiano con l’aria della baia. Dal letto, la chioma del ginepro nasconde quasi tutta l’acqua.', 'Lino chiaro e una seduta in granito si affacciano sulla baia.'),
    ('cala-di-ginepro', 'practice', 'en', 'Down to the water', 'The path bends around a juniper before dropping to the inlet. It is a short walk worth taking slowly. Near the last step, look through the clear water for the line where smooth pebbles give way to sand.', 'Granite steps wind through juniper towards the clear water of the cove.'),
    ('cala-di-ginepro', 'practice', 'it', 'La discesa al mare', 'Il sentiero aggira un ginepro e scende verso l’insenatura. La passeggiata è breve e invita a rallentare. Dall’ultimo gradino, sotto l’acqua limpida, si distingue il punto in cui i ciottoli lasciano posto alla sabbia.', 'Gradini di granito scendono tra i ginepri verso l’acqua limpida della cala.'),
    ('casa-della-nebbia', 'suite', 'en', 'A window into the larches', 'Larch boards line the sleeping room. On a clear morning the mountain ridge fills the window. On a misty one there is just the outline of the nearest branches, close enough to watch drops collect on the needles.', 'Wool bedding in a timber room facing the misty alpine forest.'),
    ('casa-della-nebbia', 'suite', 'it', 'Una finestra tra i larici', 'Tavole di larice rivestono la camera. Nelle mattine limpide il crinale riempie la finestra. Quando scende la nebbia resta il profilo dei rami più vicini, tanto vicini da poter seguire le gocce che si raccolgono sugli aghi.', 'Coperte di lana in una camera di legno affacciata sul bosco alpino nella nebbia.'),
    ('casa-della-nebbia', 'practice', 'en', 'Tea under the eaves', 'The most sheltered seat on the terrace is tucked against the wall. Wrap both hands around a stoneware cup and listen. Drops from the roof strike the boards at a different pitch from the rain in the trees.', 'Stoneware cups rest beneath a timber overhang at the forest edge.'),
    ('casa-della-nebbia', 'practice', 'it', 'Il tè sotto la gronda', 'Il punto più riparato della terrazza è una panca accostata alla parete. Stringi tra le mani una tazza di grès e ascolta. Le gocce che cadono dal tetto sul legno hanno un suono diverso dalla pioggia tra i rami.', 'Tazze di grès sotto la gronda di legno, al margine del bosco.'),
    ('corte-della-creta', 'suite', 'en', 'An alcove in the clay', 'The walls curve around the bed, with a woven mat between bare feet and the terracotta floor. As the sun crosses the courtyard, a narrow strip of light creeps up the plaster and reveals the small ridges left by the trowel.', 'A linen bed in an earthen alcove, with warm light on the clay walls.'),
    ('corte-della-creta', 'suite', 'it', 'Un’alcova nella terra', 'Le pareti curvano intorno al letto. Tra i piedi nudi e il pavimento in cotto c’è una stuoia intrecciata. Mentre il sole attraversa il cortile, una striscia di luce risale l’intonaco e rivela le piccole tracce della cazzuola.', 'Un letto in lino in un’alcova di terra, con luce calda sulle pareti.'),
    ('corte-della-creta', 'practice', 'en', 'Water in the shade', 'Past the bright arcade is a washroom lit from high above. A copper jug sits beside the basin. Pouring water here takes only a moment, yet the sound carries from the cool plaster walls all the way back towards the courtyard.', 'A copper ewer and a basin against rose-coloured plaster.'),
    ('corte-della-creta', 'practice', 'it', 'L’acqua all’ombra', 'Oltre il portico assolato si apre una sala d’acqua illuminata dall’alto. Una brocca di rame riposa accanto alla vasca. Versare l’acqua richiede un istante, ma il suono rimbalza sulle pareti fresche e arriva fino al cortile.', 'Una brocca di rame e un bacile accanto a una parete d’intonaco rosa.'),
    ('padiglione-delle-piogge', 'suite', 'en', 'Morning on the tatami', 'Daylight filters through paper screens into the cedar room. Slide one panel aside and the view changes from pale paper to deep green moss. A low seat by the opening brings the garden almost to eye level.', 'A low futon and paper screens beside a rain-darkened garden.'),
    ('padiglione-delle-piogge', 'suite', 'it', 'Il mattino sul tatami', 'La luce del giorno filtra attraverso i pannelli di carta nella stanza in cedro. Facendone scorrere uno, il bianco della carta lascia posto al verde intenso del muschio. Sedendosi in basso vicino all’apertura, il giardino arriva quasi all’altezza degli occhi.', 'Un futon basso e pannelli di carta accanto al giardino scurito dalla pioggia.'),
    ('padiglione-delle-piogge', 'practice', 'en', 'Listening at the basin', 'A bamboo spout feeds a rough stone basin. Between showers its thin stream is the clearest sound in the garden. Sit beneath the eaves for a moment and watch the rings reach the edge of the stone.', 'A bamboo spout pours water into a stone basin surrounded by moss.'),
    ('padiglione-delle-piogge', 'practice', 'it', 'In ascolto vicino alla vasca', 'Una canna di bambù alimenta una vasca di pietra grezza. Tra uno scroscio e l’altro, il filo d’acqua è il suono più nitido del giardino. Fermati sotto la gronda a seguire i cerchi che arrivano fino all’orlo della pietra.', 'Una canna di bambù versa acqua in una vasca di pietra circondata dal muschio.'),
    ('isola-delle-maree', 'suite', 'en', 'Sleeping above the lagoon', 'Timber shutters open on either side of the room so the breeze can cross the bed. The woven panels break up the glare at midday. Under the floorboards, reflected light from the lagoon shifts with every small wave.', 'An airy timber bedroom opens through shutters to the turquoise lagoon.'),
    ('isola-delle-maree', 'suite', 'it', 'Dormire sopra la laguna', 'Le imposte in legno si aprono ai due lati della camera e lasciano passare la brezza sopra il letto. A mezzogiorno i pannelli intrecciati schermano il riverbero. Sotto le assi del pavimento, la luce riflessa dalla laguna cambia a ogni piccola onda.', 'Una camera in legno si apre attraverso le imposte sull’acqua turchese della laguna.'),
    ('isola-delle-maree', 'practice', 'en', 'Reading the tide', 'At low tide, the bottom rung of the landing ladder hangs above the water. From here the ripples in the sand are easy to see. Come back later and the same rung is submerged and the sand appears perfectly smooth.', 'A timber ladder meets shallow water over rippled sand.'),
    ('isola-delle-maree', 'practice', 'it', 'Leggere la marea', 'Con la bassa marea, l’ultimo piolo della scaletta rimane sopra l’acqua. Dal pontile si distinguono bene le increspature della sabbia. Tornando più tardi, il piolo è sommerso e il fondale sembra del tutto liscio.', 'Una scaletta di legno scende nell’acqua bassa sopra la sabbia ondulata.'),
    ('radura-di-resina', 'suite', 'en', 'Birches at the window', 'The sleeping alcove is lined in honey-coloured pine. From the pillow, pale birch trunks divide the narrow window into strips. At dusk the lake disappears first and the trunks stand out for a few minutes longer.', 'Pine walls and a wool-covered bed frame a view of white birch trunks.'),
    ('radura-di-resina', 'suite', 'it', 'Betulle alla finestra', 'L’alcova è rivestita di pino color miele. Dal cuscino, i tronchi chiari delle betulle dividono in strisce la stretta finestra. Al crepuscolo il lago scompare per primo e le betulle rimangono visibili ancora per qualche minuto.', 'Pareti di pino e un letto coperto di lana incorniciano i tronchi bianchi delle betulle.'),
    ('radura-di-resina', 'practice', 'en', 'The sauna by evening', 'The sauna bench faces a small window over the lake. Set down the ladle and listen to the last drops hiss on the stones. The short walk along the jetty afterwards brings the smell of wet bark back into focus.', 'A wooden bucket and ladle beside warm sauna benches.'),
    ('radura-di-resina', 'practice', 'it', 'La sauna della sera', 'La panca della sauna guarda una piccola finestra sul lago. Appoggia il mestolo e ascolta le ultime gocce sfrigolare sulle pietre. Uscendo sul pontile, dopo pochi passi torna a farsi sentire il profumo della corteccia bagnata.', 'Un secchio e un mestolo di legno accanto alle panche della sauna.'),
    ('loggia-dei-limoni', 'suite', 'en', 'Behind the green shutters', 'Handmade tiles stay cool underfoot long after the sun reaches the loggia. A few have uneven blue brushstrokes. Open the shutters from the bedroom and lemon branches throw small moving shadows across the floor.', 'Green shutters and hand-painted tiles in a light coastal bedroom.'),
    ('loggia-dei-limoni', 'suite', 'it', 'Dietro le imposte verdi', 'Le piastrelle fatte a mano restano fresche sotto i piedi anche quando il sole raggiunge la loggia. Su alcune si distinguono pennellate blu irregolari. Aprendo le imposte della camera, i rami di limone disegnano piccole ombre mobili sul pavimento.', 'Imposte verdi e piastrelle dipinte a mano in una luminosa camera sul mare.'),
    ('loggia-dei-limoni', 'practice', 'en', 'Through the lemon terraces', 'The orchard is planted on narrow shelves of land held by dry-stone walls. Follow the old steps beneath the leaves. Between two terraces the view opens briefly, just wide enough to see the sea below the last row of trees.', 'Yellow lemons hang over stone steps in the terraced orchard.'),
    ('loggia-dei-limoni', 'practice', 'it', 'Tra le terrazze di limoni', 'Il limoneto occupa strette fasce di terra sorrette da muretti a secco. Gli antichi gradini passano sotto le chiome. Tra una terrazza e l’altra, uno scorcio permette di vedere il mare sotto l’ultima fila di alberi.', 'Limoni gialli pendono sopra una scalinata di pietra nel frutteto terrazzato.'),
    ('casa-del-basalto', 'suite', 'en', 'A room in the lava field', 'A low window cuts across the basalt wall at the height of the bed. In the soft daylight, the rough black rock outside picks up a faint green from the moss. Indoors, ash wood and pale wool catch what little light comes in.', 'A low bedroom window looks across moss and dark volcanic rock.'),
    ('casa-del-basalto', 'suite', 'it', 'Una stanza tra le rocce laviche', 'Una finestra bassa attraversa la parete in basalto all’altezza del letto. Nella luce diffusa, sulla roccia nera all’esterno si distingue il verde tenue del muschio. Dentro, il frassino e la lana chiara raccolgono la poca luce che entra.', 'Una finestra bassa della camera si affaccia sul muschio e sulla roccia vulcanica scura.'),
    ('casa-del-basalto', 'practice', 'en', 'Along the basalt path', 'Stay on the dark stone path as it bends between cushions of moss. Ahead, geothermal steam rises in separate plumes on still mornings. When the wind picks up, they merge and drift sideways across the lava.', 'A basalt path leads between mossy rocks towards geothermal steam.'),
    ('casa-del-basalto', 'practice', 'it', 'Il sentiero di basalto', 'Il sentiero in pietra scura serpeggia tra cuscini di muschio. Nelle mattine senza vento, più avanti si alzano distinti pennacchi di vapore geotermico. Quando arriva la brezza si uniscono e scorrono di lato sopra la lava.', 'Un sentiero di basalto passa tra rocce coperte di muschio verso il vapore geotermico.'),
    ('tenda-della-duna', 'suite', 'en', 'The canvas at first light', 'Before the flap is drawn, the canvas already glows with reflected light from the dunes. An indigo throw lies at the foot of the bed. Along the seam above it the ropes cast thin shadows that move whenever the wind changes.', 'Indigo cloth and a lantern inside a canvas room opening onto sand.'),
    ('tenda-della-duna', 'suite', 'it', 'La tela alle prime luci', 'Prima ancora di aprire la tenda, la tela si illumina di riflessi provenienti dalle dune. Ai piedi del letto c’è una coperta indaco. Lungo la cucitura, le corde gettano ombre sottili che si spostano quando gira il vento.', 'Un tessuto indaco e una lanterna in una camera di tela aperta sulla sabbia.'),
    ('tenda-della-duna', 'practice', 'en', 'On the dune ridge', 'From the first ridge you can look back and still pick out the pale canvas below. On one side of the crest the sand is tightly rippled. On the sheltered side it falls in a smooth sweep all the way to the hollow.', 'Wind-rippled sand and the sharp crest of a dune above the camp.'),
    ('tenda-della-duna', 'practice', 'it', 'Sul crinale della duna', 'Dal primo crinale, voltandosi, si distingue ancora la tela chiara in basso. Sul versante esposto la sabbia è fittamente increspata. Dal lato riparato scende in una curva liscia fino alla conca.', 'Sabbia increspata dal vento e il crinale netto di una duna sopra il campo.'),
    ('terrazza-del-te', 'suite', 'en', 'Above the tea rows', 'A simple timber ledge runs below the bedroom window. Sitting there, you can trace the planted rows around the hill until they vanish behind the next fold. The dark teak floor holds a little of the morning warmth.', 'A timber bedroom and writing ledge overlook rows of hillside tea.'),
    ('terrazza-del-te', 'suite', 'it', 'Sopra i filari di tè', 'Una semplice mensola di legno corre sotto la finestra della camera. Da seduti si seguono i filari lungo il pendio finché scompaiono dietro la piega successiva. Il pavimento scuro in teak trattiene un poco del tepore del mattino.', 'Una camera in legno e uno scrittoio si affacciano sui filari di tè in collina.'),
    ('terrazza-del-te', 'practice', 'en', 'A cup on the veranda', 'Pour a little tea into an unglazed cup and watch the leaves open in the pot. By the time the cup is cool enough to hold, the mist has usually shifted and another contour of the hill has appeared beyond the rail.', 'A clay teapot and cup on the veranda above the tea slopes.'),
    ('terrazza-del-te', 'practice', 'it', 'Una tazza in veranda', 'Versa un po’ di tè in una tazza non smaltata e osserva le foglie aprirsi nella teiera. Quando la tazza si può tenere tra le mani, spesso la nebbia si è già spostata e oltre il parapetto si distingue un altro profilo della collina.', 'Una teiera di terracotta e una tazza in veranda sopra i pendii coltivati a tè.'),
    ('casa-delle-mangrovie', 'suite', 'en', 'Between canopy and tide', 'On its timber stilts, the room sits between two levels of the forest. The upper shutters frame leaves lit from behind. Lower down, the roots and their reflections make a second, darker pattern through the screen.', 'A woven headboard and screened windows in a room above the mangroves.'),
    ('casa-delle-mangrovie', 'suite', 'it', 'Tra le chiome e la marea', 'Sui pali di legno, la camera si trova tra due livelli della foresta. Le imposte alte incorniciano foglie in controluce. Più in basso, le radici e i loro riflessi formano un secondo disegno, più scuro, oltre la rete.', 'Una testiera intrecciata e finestre schermate in una camera sopra le mangrovie.'),
    ('casa-delle-mangrovie', 'practice', 'en', 'At the lagoon’s edge', 'At the end of the boardwalk, the deck comes close to a tangle of prop roots. Pause here as the water changes direction. A floating leaf will often show the turn of the tide before the surface gives any other sign.', 'Mangrove roots arch above still tidal water beside a wooden deck.'),
    ('casa-delle-mangrovie', 'practice', 'it', 'Al margine della laguna', 'In fondo alla passerella, la piattaforma sfiora un intreccio di radici aeree. Fermati mentre l’acqua cambia direzione. Spesso è una foglia galleggiante a rivelare l’inversione della marea, prima che la superficie ne dia altri segni.', 'Radici di mangrovia si inarcano sull’acqua calma accanto a una piattaforma in legno.'),
    ('chiostro-della-fonte', 'suite', 'en', 'A room off the cloister', 'The room opens from the covered arcade. Its deep window recess holds the afternoon light while the plaster vault stays in shade. With the window ajar, the fountain is just audible from the bed.', 'A vaulted bedroom with a deep arched opening towards the cloister.'),
    ('chiostro-della-fonte', 'suite', 'it', 'Una camera sul chiostro', 'La camera si apre dal portico coperto. Nel profondo vano della finestra si raccoglie la luce del pomeriggio, mentre la volta intonacata rimane in ombra. Con la finestra socchiusa, dal letto arriva appena il suono della fontana.', 'Una camera a volta con una profonda apertura ad arco verso il chiostro.'),
    ('chiostro-della-fonte', 'practice', 'en', 'The rosemary courtyard', 'Walk one side of the arcade in the morning and return along the garden path. Sun brings out the scent of rosemary beside the basin. From this close, you can see the shallow channel the water has worn into the fountain lip.', 'Water trickles over worn limestone beside rosemary in the cloister garden.'),
    ('chiostro-della-fonte', 'practice', 'it', 'Il cortile del rosmarino', 'Al mattino percorri un lato del portico e torna lungo il sentiero del giardino. Vicino alla vasca, il sole fa risaltare il profumo del rosmarino. Da vicino si distingue il piccolo solco che l’acqua ha scavato nell’orlo della fontana.', 'L’acqua scorre sul calcare consumato accanto al rosmarino nel giardino del chiostro.')
), gallery as (
  select p.*, ph.bytes,ph.width,ph.height,places.name,
    '/assets/resort-stories/' || p.slug || '-' || p.scene || '.webp' as path
  from passages p join photographs ph using(slug,scene) join places using(slug)
), register_photographs as (
  insert into alchimie_private.site_media_assets(path,metadata,size_bytes,width_px,height_px,keywords)
  select path,jsonb_object_agg(lang,jsonb_build_object('title',name || ' · ' || heading,'alt',caption)),
    bytes,width,height,array['Wellness Atlas','Resort gallery','benessere','wellness','AI','IA',name]
  from gallery group by path,name,bytes,width,height
  on conflict(path) do nothing
), translated as (
  select slug,lang,'@alchimie/rich:2:' || (
    jsonb_build_array(jsonb_build_array('video',
      'https://alchimiejourney.com/assets/wellness-atlas/' || slug || '-reel.mp4',
      name || case lang when 'it' then ' · Filmato di 8 secondi' else ' · Eight-second film' end))
    || jsonb_agg(block.content order by case scene when 'suite' then 1 else 2 end, block.position)
  )::text as detail
  from gallery cross join lateral (values
    (1,jsonb_build_array('h2',heading)),
    (2,jsonb_build_array('p',body)),
    (3,jsonb_build_array('image','https://alchimiejourney.com' || path,caption))
  ) block(position,content)
  group by slug,lang,name
)
update alchimie_private.catalogue_items c
set detail_en=coalesce(c.detail_en,en.detail), detail_it=coalesce(c.detail_it,it.detail),
  revision=c.revision+1, updated_at=now()
from places join translated en on en.slug=places.slug and en.lang='en'
  join translated it on it.slug=places.slug and it.lang='it'
where c.id=places.id::uuid and c.entry_kind='example' and (c.detail_en is null or c.detail_it is null);

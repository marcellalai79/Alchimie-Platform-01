-- Editorial stills for paragraphs and image-and-text blocks. Library users can
-- choose them independently and change their localized titles and alternatives.
with photographs(slug,title_en,title_it,alt_en,alt_it,bytes,width,height,topics) as (
  values
    ('yoga-by-the-sea','Yoga by the sea','Yoga sul mare',
     'A woman extends her arms in Warrior II on a stone terrace overlooking the sea.',
     'Una donna allarga le braccia nella posizione del guerriero II su una terrazza in pietra affacciata sul mare.',
     173806,1440,960,array['yoga','yogi','yogy','movement','movimento','movimiento']),
    ('meditation-by-the-window','Meditation by the window','Meditazione alla finestra',
     'A man sits cross-legged with his eyes closed beside an open wooden shutter.',
     'Un uomo siede a gambe incrociate con gli occhi chiusi accanto a una persiana aperta.',
     94372,960,1200,array['meditation','meditazione','meditación','mindfulness']),
    ('breath-and-hands','A hand on the breath','Una mano sul respiro',
     'A hand rests on the lower ribs over a cream linen shirt.',
     'Una mano poggia sulle costole inferiori, sopra una camicia di lino color crema.',
     114998,1000,1000,array['breath','respiro','respiración','somatic','somatico']),
    ('raked-zen-garden','Lines in a Zen garden','Tracce nel giardino zen',
     'Curved rake lines circle moss-covered stones beneath a maple branch in a dry garden.',
     'In un giardino secco, le linee del rastrello circondano pietre coperte di muschio sotto un ramo di acero.',
     241322,1536,865,array['zen','garden','giardino','jardín','karesansui']),
    ('botanical-ritual','Preparing a herbal infusion','Preparare un infuso',
     'Hands crush fresh leaves in a terracotta mortar beside an amber cup on a wooden table.',
     'Due mani pestano foglie fresche in un mortaio di terracotta accanto a una tazza ambrata su un tavolo di legno.',
     200072,1320,880,array['herbs','erbe','hierbas','infusion','infuso','infusión']),
    ('mindful-forest-walk','A mindful forest walk','Camminare nel bosco',
     'A barefoot walker in rolled-up green trousers steps on moss along a forest path.',
     'Una persona con pantaloni verdi risvoltati cammina a piedi nudi sul muschio di un sentiero nel bosco.',
     155358,896,1120,array['walking','cammino','bosque','forest','bosco','mindfulness'])
)
insert into alchimie_private.site_media_assets(path,metadata,size_bytes,width_px,height_px,keywords)
select '/assets/quiet-practice/' || slug || '.webp',
  jsonb_build_object('en',jsonb_build_object('title',title_en,'alt',alt_en),
                     'it',jsonb_build_object('title',title_it,'alt',alt_it)),
  bytes,width,height,array['Quiet Practice','holistic','olistico','holístico','benessere','wellness','AI','IA'] || topics
from photographs on conflict(path) do nothing;

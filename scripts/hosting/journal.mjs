import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const origin = 'https://alchimiejourney.com';
const articles = {
  en: {
    path:'/journal/en/choosing-a-retreat/',
    title:'Choosing a retreat by place, practice and pace',
    description:'Three questions to help you choose the setting, practice and daily rhythm of a retreat.',
    journal:'The Journal', languages:'Language', home:'Alchimie home',
    photo:'A woman resting on the sand',
    opening:'Before reading another itinerary, picture the first morning away. Where would you like to wake up? What would you like to do with the hour before breakfast? The answers are a good place to begin when several retreats look equally inviting.',
    sections: [
      ['Where would you like to spend an ordinary hour?',
       'Imagine walking out of your room with nothing planned. Perhaps you would head for the water. Perhaps you would find a patch of shade with a book. Look at the setting with that ordinary hour in mind. Check whether the walk starts at the door, whether the sea is within reach, or whether the quiet corner you pictured is a shared space. A small practical detail can tell you more than the view from the terrace.'],
      ['Which practice would you return to tomorrow?',
       'Read the description of a single session. Notice what catches your attention. It might be time to explore a movement slowly, a yoga practice with a teacher, or simply the chance to try something unfamiliar. If the description leaves you guessing, ask the person leading it what a morning together usually looks like and whether the practice can be adapted to your experience.'],
      ['How much of the day would you like to share?',
       'Take one day of the programme and read the spaces between sessions. Picture breakfast, the walk back to your room and the stretch of time before dinner. Some people enjoy a table already set with company. Others want an afternoon they can spend alone. Ask which moments are shared, which are optional and how much time is yours.'],
    ],
    closing:'Keep your answers beside the itinerary. For an example of a retreat led by Alchimie’s founder, explore the <a href="/Alchimie%20Offerings.dc.html?lang=en#earth-to-heart">Earth to Heart retreat</a>. To discover the somatic method behind it, visit the page for <a href="/Alchimie%20Earth%20to%20Heart.dc.html?lang=en">the Earth to Heart book</a>.',
    back:'Back to the Journal',
  },
  it: {
    path:'/journal/it/scegliere-un-ritiro/',
    title:'Scegliere un ritiro tra luogo, pratica e ritmo',
    description:'Tre domande per scegliere il luogo, la pratica e il ritmo delle giornate di un ritiro.',
    journal:'Il Journal', languages:'Lingua', home:'Pagina iniziale di Alchimie',
    photo:'Una donna riposa sulla sabbia',
    opening:'Prima di leggere un altro programma, immagina la prima mattina del viaggio. Dove vorresti aprire gli occhi? Come passeresti l’ora prima di colazione? Quando più ritiri ti attirano allo stesso modo, puoi cominciare da qui.',
    sections: [
      ['Dove passeresti un’ora qualunque?',
       'Immagina di uscire dalla tua stanza senza impegni. Forse prenderesti il sentiero verso il mare. Forse cercheresti un angolo all’ombra per leggere. Guarda il luogo pensando a quell’ora libera. Il sentiero parte dalla casa? Il mare è raggiungibile a piedi? Quell’angolo tranquillo è uno spazio comune? A volte un dettaglio concreto racconta più della vista dalla terrazza.'],
      ['Quale pratica avresti voglia di ripetere domani?',
       'Leggi la descrizione di una singola sessione. Che cosa ti incuriosisce? Potrebbe essere il tempo per esplorare un movimento con calma, una pratica yoga guidata o la possibilità di provare qualcosa per la prima volta. Se hai un dubbio, chiedi a chi conduce il ritiro come si svolge una mattina insieme e se la pratica si può adattare alla tua esperienza.'],
      ['Quanto tempo vorresti passare in compagnia?',
       'Scegli una giornata del programma e guarda gli intervalli tra una sessione e l’altra. Immagina la colazione, il ritorno in camera, le ore prima di cena. C’è chi ama trovare un posto a tavola in compagnia e chi desidera un pomeriggio tutto per sé. Chiedi quali momenti si vivono insieme, a quali puoi scegliere di partecipare e quanto tempo resta libero.'],
    ],
    closing:'Tieni le tue risposte accanto al programma. Per conoscere un ritiro guidato dalla fondatrice di Alchimie, scopri <a href="/Alchimie%20Offerings.dc.html?lang=it#earth-to-heart">il ritiro Earth to Heart</a>. Per avvicinarti al metodo somatico su cui si basa, visita la pagina del <a href="/Alchimie%20Earth%20to%20Heart.dc.html?lang=it">libro Earth to Heart</a>.',
    back:'Torna al Journal',
  },
};

function articlePage(lang, article) {
  const journal = '/?section=journal&amp;lang=' + lang;
  const alternate = Object.entries(articles).map(([code, entry]) =>
    `<link rel="alternate" hreflang="${code}" href="${origin}${entry.path}">`).join('\n');
  const sections = article.sections.map(([title, body]) =>
    `<section><h2>${title}</h2><p>${body}</p></section>`).join('\n');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${article.title} · Alchimie</title>
<meta name="description" content="${article.description}">
<link rel="canonical" href="${origin}${article.path}">
${alternate}
<link rel="icon" href="/assets/icon-192.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,500&amp;family=Jost:wght@400;500&amp;family=Libre+Caslon+Text:ital@0;1&amp;display=swap">
<style>
*{box-sizing:border-box} body{margin:0;color:#342a2b;background:#f5f7f7;font:400 1rem/1.76 'Libre Caslon Text',Georgia,serif}
a{color:#75414b;text-decoration-thickness:1px;text-underline-offset:.2em}a:focus-visible{outline:2px solid #854c57;outline-offset:4px}::selection{background:#854c57;color:#fff}
header{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;background:#f5f7f7;border-bottom:1px solid #d6cece;padding:8px clamp(16px,4vw,56px);font:500 .84rem 'Jost',sans-serif}
header img{display:block;width:clamp(90px,13vw,160px);height:auto}header nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 6px}header [aria-current=page]{color:#342a2b;font-weight:600;text-decoration:none}header>a:last-child{justify-self:end}
main{max-width:1180px;margin:auto;padding:clamp(28px,5vw,68px) clamp(20px,5vw,76px) clamp(48px,7vw,100px)}
.lead{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,.65fr);align-items:center;gap:clamp(24px,5vw,64px);border-bottom:1px solid #d6cece;padding-bottom:clamp(25px,4vw,54px)}
h1,h2{font-family:'Bodoni Moda',Georgia,serif;font-weight:500;line-height:1.12;text-wrap:balance;font-variation-settings:'opsz' 15}
h1{font-size:clamp(2.6rem,5.1vw,4.6rem);letter-spacing:-.03em;margin:0 0 .45em}
.lead p{font-size:clamp(1.08rem,1.65vw,1.35rem);line-height:1.5;font-style:italic;max-width:42ch;margin:0}
.lead img{width:100%;height:auto;aspect-ratio:4/5;object-fit:cover}
.prose{max-width:64ch;margin:clamp(30px,5vw,66px) auto 0}.prose p{margin:0}.prose h2{font-size:clamp(1.65rem,3vw,2.4rem);margin:1.55em 0 .45em}
.prose footer{border-top:1px solid #d6cece;margin-top:2.4em;padding-top:1.3em}footer>a{display:inline-block;margin-top:1.5em;font-family:'Jost',sans-serif}
@media(max-width:680px){.lead{grid-template-columns:1fr}.lead img{aspect-ratio:2/1;object-position:50% 52%}}
</style>
</head>
<body>
<header>
<nav aria-label="${article.languages}"><a lang="en" aria-label="English" href="${articles.en.path}"${lang === 'en' ? ' aria-current="page"' : ''}>EN</a> / <a lang="it" aria-label="Italiano" href="${articles.it.path}"${lang === 'it' ? ' aria-current="page"' : ''}>IT</a></nav>
<a href="/?lang=${lang}" aria-label="${article.home}"><img src="/assets/alchimie-3c-wordmark-mauve.png" alt="Alchimie"></a>
<a href="${journal}">${article.journal}</a>
</header>
<main><article>
<div class="lead"><div><h1>${article.title}</h1><p>${article.description}</p></div><img src="/assets/hero-sand.jpg" alt="${article.photo}"></div>
<div class="prose"><p>${article.opening}</p>
${sections}
<footer><p>${article.closing}</p><a href="${journal}">${article.back}</a></footer>
</div></article></main>
</body></html>
`;
}

export async function buildJournal(directory) {
  for (const [lang, article] of Object.entries(articles)) {
    const target = join(directory, article.path);
    await mkdir(target, { recursive:true });
    await writeFile(join(target, 'index.html'), articlePage(lang, article));
  }
}

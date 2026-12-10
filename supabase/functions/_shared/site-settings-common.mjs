const field = (key,en,it,labelEn,labelIt) => ({key,en,it,label:{en:labelEn,it:labelIt}});
const shared = (key,type,value,en,it) => ({key,type,value,label:{en,it}});

export default [
  {id:'identity', en:'Brand and contact', it:'Identità e contatti', fields:[
    shared('brand.name','text','Alchimie','Brand name','Nome del marchio'),
    shared('brand.headerLogo','image','/assets/alchimie-monogram-black.png','Header logo','Logo della testata'),
    shared('brand.lightLogo','image','/assets/alchimie-monogram-cream.png','Home cover and footer logo','Logo della copertina e del piè di pagina della Home'),
    shared('brand.offersLogo','image','/assets/alchimie-3c-wordmark-cream.png','Offers footer logo','Logo del piè di pagina delle proposte'),
    shared('contact.email','email','info@alchimiejourney.com','Public contact email','Email di contatto sul sito'),
    shared('book.amazonUrl','amazon','','Official Amazon book link','Link ufficiale del libro su Amazon'),
  ]},
  {id:'navigation', en:'Site menu', it:'Menu del sito', fields:[
    field('nav.home','Home','Home','Home menu link','Voce Home'),
    field('nav.offers','Alchimie Offers','Alchimie Offers','Offers menu link','Voce proposte'),
    field('nav.book','The book','Il libro','Book menu link','Voce libro'),
    field('nav.journal','Journal','Journal','Journal menu link','Voce Journal'),
    field('nav.catalog','Catalogue','Catalogo','Catalogue menu link','Voce catalogo'),
    field('nav.main','Main navigation','Navigazione principale','Navigation label for screen readers','Nome del menu per i lettori di schermo'),
    field('nav.languages','Language','Lingua','Language selector label','Nome del selettore lingua'),
    field('nav.homeAccessible','Alchimie home','Alchimie, pagina iniziale','Header logo link label','Nome del collegamento del logo'),
    {...field('nav.submenu','{name} submenu','Sottomenu {name}','Submenu label ({name} is the menu item)','Nome del sottomenu ({name} è la voce del menu)'), tokens:['name']},
    field('nav.languageName','English','Italiano','Name of this language','Nome della lingua'),
    field('nav.languageCode','EN','IT','Language switch text','Testo del pulsante di cambio lingua'),
    field('nav.legal','Legal information','Informazioni legali','Legal footer label','Nome del menu legale'),
    field('nav.legalContents','On this page','In questa pagina','Legal contents menu label','Nome dell’indice della pagina legale'),
    field('nav.newTab','opens in a new tab','si apre in una nuova scheda','Privacy link opening notice','Avviso di apertura del link privacy'),
  ]},
  {id:'application', en:'Website icon and installed app', it:'Icona del sito e app installata', fields:[
    shared('brand.favicon','image','/assets/icon-192.png','Website and app icon (192 × 192)','Icona del sito e dell’app (192 × 192)'),
    shared('brand.appIcon','image','/assets/icon-512.png','Large app icon (512 × 512)','Icona grande dell’app (512 × 512)'),
    shared('app.name','text','ALCHIMIE · Journey','Installed app name','Nome dell’app installata'),
    shared('app.shortName','text','ALCHIMIE','Short app name','Nome breve dell’app'),
    field('app.maintenance','The site is temporarily under maintenance.','Il sito è temporaneamente in manutenzione.','Maintenance notice','Avviso di manutenzione'),
  ]},
];

export default [{
  id:'offers', en:'Offers and reservations', it:'Proposte e prenotazioni',
  fields:[
    {key:'offers.detailsSummary', en:'Offer details', it:'Dettagli dell’offerta'},
    {key:'offers.empty', en:'There are currently no offers available.', it:'Al momento non ci sono offerte disponibili.'},
    {key:'offers.edition', en:'Edition', it:'Edizione'},
    {key:'offers.anyEdition', en:'Any edition', it:'Qualsiasi edizione'}
  ]
}];

export function publishedBookUrl(overrides, settings, environmentUrl = '') {
  return Object.hasOwn(overrides?.shared || {}, 'book.amazonUrl') ? settings.shared['book.amazonUrl'] : environmentUrl;
}

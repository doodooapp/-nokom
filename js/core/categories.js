// Kategoriar og automatisk kategorisering.
import { compilePattern, normalizeText } from './text.js';

/**
 * kind:
 *  expense  – forbruk (tel med i "Kvar gjekk pengane")
 *  income   – inntekt
 *  saving   – pengar sette av til sparing (negativt beløp = spart)
 *  transfer – flytting mellom eigne kontoar (blir ikkje tald med nokon stad)
 */
export const DEFAULT_CATEGORIES = [
  { id: 'daglegvarer', name: 'Daglegvarer', icon: '🛒', kind: 'expense' },
  { id: 'mat-ute', name: 'Mat ute & take-away', icon: '🍔', kind: 'expense' },
  { id: 'kiosk', name: 'Kaffi & kiosk', icon: '☕', kind: 'expense' },
  { id: 'polet', name: 'Vinmonopolet & uteliv', icon: '🍷', kind: 'expense' },
  { id: 'bustad', name: 'Bustad & husleige', icon: '🏠', kind: 'expense' },
  { id: 'straum', name: 'Straum & nettleige', icon: '⚡', kind: 'expense' },
  { id: 'mobil', name: 'Mobil & internett', icon: '📱', kind: 'expense' },
  { id: 'abonnement', name: 'Abonnement & strøyming', icon: '📺', kind: 'expense' },
  { id: 'transport', name: 'Kollektiv, taxi & reise', icon: '🚌', kind: 'expense' },
  { id: 'bil', name: 'Bil, drivstoff & parkering', icon: '⛽', kind: 'expense' },
  { id: 'klede', name: 'Klede & sko', icon: '👕', kind: 'expense' },
  { id: 'heim', name: 'Heim, elektronikk & netthandel', icon: '🛋️', kind: 'expense' },
  { id: 'helse', name: 'Helse & apotek', icon: '💊', kind: 'expense' },
  { id: 'trening', name: 'Trening & sport', icon: '🏋️', kind: 'expense' },
  { id: 'spel', name: 'Spel, kino & underhaldning', icon: '🎮', kind: 'expense' },
  { id: 'kreditt', name: 'Klarna, Resurs, Walley & kreditt', icon: '💳', kind: 'expense' },
  { id: 'forsikring', name: 'Forsikring', icon: '🛡️', kind: 'expense' },
  { id: 'gebyr', name: 'Gebyr, renter & inkasso', icon: '🏦', kind: 'expense' },
  { id: 'anna', name: 'Anna forbruk', icon: '📦', kind: 'expense' },
  { id: 'ukategorisert', name: 'Ukategorisert', icon: '❓', kind: 'expense' },
  { id: 'lon', name: 'Løn', icon: '💰', kind: 'income' },
  { id: 'stonad', name: 'NAV, Lånekassen & stønad', icon: '🏛️', kind: 'income' },
  { id: 'anna-inn', name: 'Anna inntekt', icon: '💵', kind: 'income' },
  { id: 'sparing', name: 'Sparing', icon: '🐷', kind: 'saving' },
  { id: 'overforing', name: 'Overføring mellom eigne kontoar', icon: '🔁', kind: 'transfer' },
];

export const UNCATEGORIZED = 'ukategorisert';
export const OTHER_INCOME = 'anna-inn';
export const SAVING = 'sparing';
export const TRANSFER = 'overforing';
export const KINDS = ['expense', 'income', 'saving', 'transfer'];
export const KIND_LABELS = { expense: 'Utgift', income: 'Inntekt', saving: 'Sparing', transfer: 'Overføring (blir ikkje tald)' };

// Mønster per kategori. Heile ord; "*" på slutten = ordet kan halde fram.
// Ved fleire treff vinn det lengste mønsteret.
const DEFAULT_PATTERNS = {
  daglegvarer: 'REMA|REMA 1000|KIWI|COOP|EXTRA|COOP EXTRA|PRIX|COOP PRIX|COOP MEGA|OBS|COOP OBS|COOP MARKED|MENY|SPAR|EUROSPAR|JOKER|BUNNPRIS|NÆRBUTIKKEN|NAERBUTIKKEN|MATKROKEN|ODA|KOLONIAL|LIDL|RIMI|BAMA',
  'mat-ute': 'MCDONALD*|BURGER KING|MAX BURGERS|MAX HAMBURGERRESTAURANGER|PEPPES|DOLLY DIMPLES|PIZZABAKEREN|DOMINO*|FOODORA|WOLT|JUST EAT|SUBWAY|KFC|SUSHI*|KEBAB*|RESTAURANT*|RESTAURANG*|BISTRO|BURGER*|PIZZA*|TACO*|EGON|O LEARYS|OLEARYS|FRIENDS AND BURGERS|BURGERVERKET|LETT OG GODT|JAFS|GRILL*',
  kiosk: 'NARVESEN|7 ELEVEN|DELI DE LUCA|STARBUCKS|ESPRESSO HOUSE|WAYNES|KAFFEBRENNERIET|BAKE*|BAKERI*|CAFE|KAFE|KAFFE*|KAFFI*|MIX|BIG BITE|BRØD OG CIRKUS|BAKEHUSET',
  polet: 'VINMONOPOL*|POLET|BAR|PUB|NATTKLUBB*|STUDENTERSAMFUND*|SAMFUNDET|BRYGGERI*',
  bustad: 'HUSLEIE|HUSLEIGE|LEIE|FELLESKOST*|FELLESUTGIFT*|OBOS|USBL|TOBB|BOLIGBYGG*|BOLIGBYGGELAG|KOMMUNALE AVGIFTER|EIENDOMSSKATT|UTLEIE*',
  straum: 'TIBBER|FJORDKRAFT|NTE|NTE MARKED|TRØNDERENERGI*|TRONDERENERGI*|TENSIO|ELVIA|HAFSLUND|FORTUM|LYSE|ISTAD|KRAFTRIKET|MOTKRAFT|NORGESENERGI|GUDBRANDSDAL ENERGI|NEAS|MØRENETT|MORENETT|NETTLEIE|NETTLEIGE|STRØM|STRAUM|SMARTENERGI|ELEKTRISK',
  mobil: 'TELENOR|TELIA|ICE|ICE COMMUNICATION|TALKMORE|ONECALL|ONE CALL|CHILIMOBIL|CHILI MOBIL|MYCALL|PLINK|HAPPYBYTES|FJORDKRAFT MOBIL|ALTIBOX|GLOBALCONNECT|NEXTGENTEL|TELIA NORGE|BRAVA',
  abonnement: 'NETFLIX|SPOTIFY|HBO|HBO MAX|VIAPLAY|DISNEY|DISNEY PLUS|TV 2|TV 2 PLAY|APPLE COM BILL|APPLE COM|ITUNES|GOOGLE|GOOGLE PLAY|YOUTUBE*|AMAZON PRIME|PRIME VIDEO|STORYTEL|BOOKBEAT|AUDIBLE|DISCOVERY*|STRIM|ALLENTE|RIKSTV|RIKS TV|TIDAL|DEEZER|CRUNCHYROLL|PARAMOUNT*|SKYSHOWTIME|ADOBE|MICROSOFT*|OPENAI|CHATGPT|ANTHROPIC|CLAUDE AI|DROPBOX|ICLOUD|PATREON|ADRESSEAVISEN|ADRESSA|AFTENPOSTEN|VG PLUSS|AMEDIA|SCHIBSTED|DAGBLADET|SNAPCHAT|NEW YORK TIMES',
  transport: 'ATB|VY|RUTER|KOLUMBUS|SKYSS|BRAKAR|FRAM|BOLT|UBER|TAXI*|TRØNDERTAXI|TRONDERTAXI|NORGESTAXI|FLYTOGET|SAS|NORWEGIAN|NORWEGIAN AIR*|WIDERØE|WIDEROE|AVINOR|VOI|TIER|RYDE|HURTIGRUTEN|FJORD 1|NORLED|BOREAL|TORGHATTEN|FLYBUSS*|VÆRNESEKSPRESSEN|VAERNESEKSPRESSEN|ENTUR|NOR WAY|BUSSEKSPRESS*',
  bil: 'CIRCLE K|ESSO|UNO X|SHELL|YX|ST 1|AUTOPASS|FJELLINJEN|VEGAMOT|BOMPENGER|BOMRING*|FERDE|EASYPARK|APCOA|ONEPARK|EUROPARK|AIMO PARK|PARKERING*|TESLA|RECHARGE|IONITY|ELTON|MEKONOMEN|VIANOR|DEKKMANN|STATENS VEGVESEN|TRAFIKKSTASJON*|BILVASK*|BUNNPRIS DRIVSTOFF',
  klede: 'H M|ZARA|ZALANDO|CUBUS|DRESSMANN|CARLINGS|BIK BOK|LINDEX|KAPPAHL|BOOZT|NELLY|SKORINGEN|EUROSKO|VOLT|JACK JONES|VERO MODA|WEEKDAY|MONKI|ARKET|FOOTWAY|SHEIN|ASOS|UNIQLO|GANT|BJÖRN BORG|BJORN BORG|BRANDOS|SKOPUNKTEN|URBAN OUTFITTERS|NAKD',
  heim: 'IKEA|JYSK|CLAS OHLSON|BILTEMA|JERNIA|EUROPRIS|NILLE|RUSTA|OBS BYGG|MAXBO|BYGGMAKKER|MONTER|OPTIMERA|XL BYGG|BOLIA|SKEIDAR|FAGMØBLER|KID INTERIØR|KID INTERIOR|TEMU|ALIEXPRESS|WISH|AMAZON|POWER|ELKJØP|ELKJOP|KOMPLETT|PROSHOP|NETONNET|KJELL|KJELL COMPANY|DUSTIN|CDON|EPLEHUSET|APPLE STORE|NORMAL|PLANTASJEN|MESTER GRØNN|THANSEN|FINN NO|TISE|ARK|NORLI|ADLIBRIS|BOKKILDEN|SOSTRENE GRENE|SØSTRENE GRENE|TIGER|FLYING TIGER|LEKER*|BR LEKER|ANTON SPORT HEIM',
  helse: 'APOTEK*|APOTEK 1|VITUSAPOTEK|VITUS*|BOOTS|FARMASIET|LEGE|LEGESENTER*|LEGEKONTOR*|LEGEVAKT*|TANNLEGE*|TANNHELSE*|FYSIOTERAPI*|KIROPRAKTOR*|HELFO|OPTIKER*|SYNSAM|SPECSAVERS|BRILLEOPTIKK*|PSYKOLOG*|ST OLAVS|HELSE MIDT*|HELSENORGE|DR DROPIN|KRY|HJEMMELEGENE|VOLVAT|AKTIVITETSRØNNA',
  trening: 'SATS|FRESH FITNESS|EVO|EVO FITNESS|3 T|ELIXIA|STAMINA|SPENST|XXL|INTERSPORT|SPORT 1|ANTON SPORT|GYMGROSSISTEN|G MAX|KLATRESENTER*|SVØMMEHALL*|PIRBADET|SKISENTER*|SKITRAPP*|TRENINGSSENTER*|PADEL*|GOLF*',
  spel: 'STEAM*|PLAYSTATION*|SONY INTERACTIVE*|PSN|XBOX|MICROSOFT XBOX|NINTENDO|EPIC GAMES|BLIZZARD|RIOT*|ROBLOX|NORSK TIPPING|RIKSTOTO|KINO*|NORDISK FILM*|ODEON|TICKETMASTER|BILLETTSERVICE|TIKKIO|TICKETCO|EVENTIM|BOWLING*|ESCAPE*|TWITCH|DISCORD',
  kreditt: 'KLARNA|RESURS|RESURS BANK|WALLEY|COLLECTOR*|SVEA|SANTANDER|BANK NORWEGIAN|REMEMBER|RE MEMBER|KOMPLETT BANK|INSTABANK|IKANO|QLIRO|MORROW|AVIDA|BRABANK|NORDAX|TF BANK|LÅNEKASSEN|LANEKASSEN|STATENS LÅNEKASSE*|AVBETALING*|DELBETALING*|SPAREBANK 1 KREDITT|KREDITTKORT*',
  forsikring: 'GJENSIDIGE|IF SKADE*|IF FORSIKRING|TRYG|FREMTIND|STOREBRAND|FRENDE|CODAN|EIKA FORSIKRING|SPAREBANK 1 FORSIKRING|KLP|AGRIA|FORSIKRING*',
  gebyr: 'GEBYR*|OMKOSTNING*|RENTER|RENTE|KORTAVGIFT|ÅRSAVGIFT|ARSAVGIFT|TERMINGEBYR|PURREGEBYR|PURRING|INKASSO*|LINDORFF|INTRUM|KREDINOR|SERGEL|ALEKTUM|PRA GROUP|CONECTO|AXACTOR|LOWELL',
  anna: 'SKATTEETATEN|RESTSKATT|POSTEN|BRING|FRISØR*|FRISOR*|HÅRSTUDIO*|CUTTERS|BARBER*|INTERFLORA|BLOMSTER*|VETERINÆR*|DYRLEGE*|JULA',
  lon: 'LØNN*|LONN*|LØN|SALARY|FERIEPENGER|LØNNSOPPGJØR',
  stonad: 'NAV|LÅNEKASSEN|LANEKASSEN|STATENS LÅNEKASSE*|BOSTØTTE|HUSBANKEN|SKATTEETATEN|SKATTEOPPGJØR*|BARNETRYGD|DAGPENGER|SYKEPENGER|FORELDREPENGER|UFØRETRYGD|STIPEND*',
  'anna-inn': 'RENTER|RENTE|UTBYTTE|TILBAKEBETALING|REFUSJON',
  sparing: 'SPAREKONTO*|SPARING|BSU|AKSJESPAREKONTO|NORDNET|KRON|FIRI|SPAREAVTALE|FONDSSPARING|FONDSHANDEL|FONDSKONTO|HØYRENTE*|HOYRENTE*|BUFFERKONTO|BUFFER',
  overforing: 'OVERFØRING MELLOM EGNE KONTOER|MELLOM EGNE KONTOER|EGNE KONTOER|EGEN KONTO',
};

export function buildDefaultRules() {
  const rules = [];
  for (const [categoryId, list] of Object.entries(DEFAULT_PATTERNS)) {
    for (const pattern of list.split('|')) {
      const compiled = compilePattern(pattern);
      if (compiled) rules.push({ categoryId, compiled, source: 'default' });
    }
  }
  return rules;
}

const DEFAULT_RULES = buildDefaultRules();

/** Gjer om brukarreglar ({id, field, pattern, categoryId}) til matcharar. */
export function compileUserRules(rules) {
  const out = [];
  for (const r of rules || []) {
    if (r.field === 'account') {
      const acct = String(r.pattern || '').replace(/\D/g, '');
      if (acct) out.push({ ...r, account: acct, source: 'user', compiled: { length: 1000 + acct.length } });
    } else {
      const compiled = compilePattern(r.pattern);
      if (compiled) out.push({ ...r, compiled, source: 'user' });
    }
  }
  return out;
}

function kindOf(categoriesById, id) {
  return categoriesById.get(id)?.kind;
}

/** Vel beste regel: brukarreglar først, så retning, så lengste mønster. */
function pickRule(matches, amount, categoriesById) {
  const usable = matches.filter((r) => {
    const kind = kindOf(categoriesById, r.categoryId);
    if (!kind) return false;
    // Inntekt kan aldri vere ei utbetaling
    if (kind === 'income' && amount < 0) return false;
    return true;
  });
  if (!usable.length) return null;
  const score = (r) => {
    const kind = kindOf(categoriesById, r.categoryId);
    // Ved innbetalingar er inntekt/sparing meir truleg enn ein refusjon
    const directionBonus = amount > 0 && (kind === 'income' || kind === 'saving' || kind === 'transfer') ? 1 : 0;
    return directionBonus * 10000 + r.compiled.length;
  };
  return usable.reduce((best, r) => (score(r) > score(best) ? r : best));
}

/**
 * Lagar ein kategoriseringsfunksjon for gjeldande tilstand.
 * ctx: { categories, userRules, accounts }
 * accounts: [{ number, kind: 'bruk' | 'spare' }]
 */
export function createCategorizer({ categories, userRules = [], accounts = [] }) {
  const categoriesById = new Map(categories.map((c) => [c.id, c]));
  const compiledUser = compileUserRules(userRules);
  const accountsByNumber = new Map(accounts.map((a) => [a.number, a]));
  // Ein sparekonto tel som sparing frå datoen han vart markert (since); før det er det vanleg overføring
  const kindAt = (number, date) => {
    const a = number ? accountsByNumber.get(number) : undefined;
    if (!a) return undefined;
    if (a.kind === 'spare' && a.since && date < a.since) return 'bruk';
    return a.kind;
  };
  const fallbackExpense = categoriesById.has(UNCATEGORIZED) ? UNCATEGORIZED : categories[0]?.id;
  const fallbackIncome = categoriesById.has(OTHER_INCOME) ? OTHER_INCOME : fallbackExpense;

  return function categorize(tx) {
    const norm = normalizeText(tx.description);
    const amount = tx.amount;

    const ownKind = kindAt(tx.account, tx.date);
    const otherKind = kindAt(tx.counterparty, tx.date);

    // 1) Reglar brukaren har laga for eit bestemt kontonummer
    const accountPick = pickRule(compiledUser.filter((r) => r.field === 'account' && r.account === tx.counterparty), amount, categoriesById);
    if (accountPick) return accountPick.categoryId;

    // 2) Pengar til/frå ein konto brukaren har merkt som sparekonto
    if (otherKind === 'spare' && (ownKind ?? 'bruk') === 'bruk' && categoriesById.has(SAVING)) return SAVING;

    // 3) Brukaren sine tekstreglar
    const userPick = pickRule(compiledUser.filter((r) => r.field !== 'account' && r.compiled.test(norm)), amount, categoriesById);
    if (userPick) return userPick.categoryId;

    // 4) Andre overføringar mellom eigne kontoar
    if (otherKind && categoriesById.has(TRANSFER)) return TRANSFER;

    // 5) Innebygde reglar
    const defaultPick = pickRule(DEFAULT_RULES.filter((r) => r.compiled.test(norm)), amount, categoriesById);
    if (defaultPick) return defaultPick.categoryId;

    return amount > 0 ? fallbackIncome : fallbackExpense;
  };
}

/**
 * Kategoriserer alle transaksjonar som ikkje er sette manuelt av brukaren.
 * Returnerer talet på endra transaksjonar. Endrar lista på staden.
 */
export function recategorizeAll(state) {
  const categorize = createCategorizer({ categories: state.categories, userRules: state.rules, accounts: state.accounts });
  let changed = 0;
  for (const tx of state.transactions) {
    if (tx.categorySource === 'user') continue;
    const next = categorize(tx);
    if (next !== tx.categoryId) { tx.categoryId = next; changed++; }
  }
  return changed;
}

/** Finn namnet på regelen (mønsteret) som gav treff – nyttig for å vise "merkevare". */
export function brandFor(description) {
  const norm = normalizeText(description);
  let best = null;
  for (const r of DEFAULT_RULES) {
    if (r.compiled.test(norm) && (!best || r.compiled.length > best.compiled.length)) best = r;
  }
  return best ? best.compiled.norm : null;
}

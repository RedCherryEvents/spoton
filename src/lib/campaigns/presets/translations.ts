// Customer-facing wording for every SPOT ON campaign, per language.
//
// Once a customer picks a language (the welcome list), every message
// step that carries `translations` is sent in that language — the
// campaign questions, retries, confirmations, the duplicate / not-open
// replies, and the "Join the SPOT ON channel" closing. English stays the
// base text in each step; these are the other four languages.
//
// Button titles stay English on purpose: a tap arrives as the button's
// title and campaign keywords / answer checks match on it.
//
// No imports, so plain Node (the setup scripts) can load this file.
// Every translation here needs a check by a first-language speaker
// before it goes live.

export type OtherLanguage = 'af' | 'zu' | 'xh' | 'st'
export type LanguageMap = Record<OtherLanguage, string>

export const OTHER_LANGUAGES: OtherLanguage[] = ['af', 'zu', 'xh', 'st']

export const SPOT_ON_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbCkl4K3mFYD5DXE8g1r'

/** The standard closing ("Join the SPOT ON channel") in each language. */
export const CLOSING_TRANSLATIONS: LanguageMap = {
  af: `Dankie vir jou inskrywing! 🎉\nWil jy op hoogte bly van nog kompetisies, nuus en geleenthede?\nSluit aan by die SPOT ON-kanaal: ${SPOT_ON_CHANNEL_URL}`,
  zu: `Siyabonga ngokungenela! 🎉\nUfuna ukuhlala wazi ngemiqhudelwano eminye, izindaba namathuba?\nJoyina isiteshi se-SPOT ON: ${SPOT_ON_CHANNEL_URL}`,
  xh: `Enkosi ngokungenela! 🎉\nUfuna ukuhlala usazi ngokhuphiswano olungakumbi, iindaba namathuba?\nJoyina ijelo le-SPOT ON: ${SPOT_ON_CHANNEL_URL}`,
  st: `Re a leboha ka ho kena! 🎉\nO batla ho dula o tseba ka ditlhodisano tse ding, ditaba le menyetla?\nIkopanye le chanele ya SPOT ON: ${SPOT_ON_CHANNEL_URL}`,
}

/**
 * Greetings in each language. The Greeting menu fires on these as well
 * as hi / hello / hey / hallo / menu / start.
 */
export const GREETING_KEYWORDS_BY_LANGUAGE: Record<'en' | OtherLanguage, string[]> = {
  en: ['hi', 'hello', 'hey', 'howzit', 'menu', 'start'],
  af: ['hallo', 'haai', 'goeiemôre', 'goeiemore'],
  zu: ['sawubona', 'sanibonani'],
  xh: ['molo', 'molweni'],
  st: ['dumela', 'dumelang', 'lumela'],
}

const SHARE_A_COKE_ADVERT = 'https://www.youtube.com/watch?v=0Ab-F7Y3IXc'

export const SHARE_A_COKE_TRANSLATIONS: Record<
  'welcome' | 'retry' | 'confirmation' | 'duplicate' | 'closed',
  LanguageMap
> = {
  welcome: {
    af: `Welkom by Share a Coke! Jy kan R20 000 wen! Vertel ons met wie jy ’n Coke sal deel en hoekom. Stuur jou antwoord om aan die kompetisie deel te neem. Bepalings en voorwaardes geld.\n\nKyk na die advertensie: ${SHARE_A_COKE_ADVERT}`,
    zu: `Siyakwamukela ku-Share a Coke! Ungawina u-R20,000! Sitshele ukuthi ungabelana nobani i-Coke nokuthi kungani. Phendula ngempendulo yakho ukuze ungenele umqhudelwano. Kusebenza imigomo nemibandela.\n\nBuka isikhangiso: ${SHARE_A_COKE_ADVERT}`,
    xh: `Wamkelekile kwi-Share a Coke! Ungaphumelela i-R20,000! Sixelele ukuba ungabelana nabani i-Coke kwaye kutheni. Phendula ngempendulo yakho ukuze ungenele ukhuphiswano. Imigaqo nemiqathango iyasebenza.\n\nBukela intengiso: ${SHARE_A_COKE_ADVERT}`,
    st: `Rea o amohela ho Share a Coke! O ka hapa R20,000! Re bolelle hore o ka arolelana Coke le mang le hore hobaneng. Araba ka karabo ya hao ho kena tlhodisanong. Melao le dipehelo di a sebetsa.\n\nShebella papatso: ${SHARE_A_COKE_ADVERT}`,
  },
  retry: {
    af: 'Vertel ons asseblief met wie jy ’n Coke sal deel en hoekom, in ’n sin van minstens 10 karakters, om aan die kompetisie deel te neem.',
    zu: 'Sicela usitshele ukuthi ungabelana nobani i-Coke nokuthi kungani, ngomusho onezinhlamvu okungenani ezi-10, ukuze ungenele umqhudelwano.',
    xh: 'Nceda usixelele ukuba ungabelana nabani i-Coke kwaye kutheni, ngesivakalisi esinoonobumba abali-10 ubuncinane, ukuze ungenele ukhuphiswano.',
    st: 'Ka kopo re bolelle hore o ka arolelana Coke le mang le hore hobaneng, ka polelo ya ditlhaku tse 10 bonyane, ho kena tlhodisanong.',
  },
  confirmation: {
    af: 'Dankie vir jou inskrywing vir Share a Coke! Ons het jou inskrywing ontvang. Sterkte! Sien die amptelike bepalings en voorwaardes vir geskiktheid, sluitingsdatums en hoe die wenner gekies word.',
    zu: 'Siyabonga ngokungenela i-Share a Coke! Ukungenela kwakho kutholakele. Inhlanhla enhle! Sicela ubheke imigomo nemibandela esemthethweni mayelana nokufaneleka, izinsuku zokuvala nokukhethwa kowinile.',
    xh: 'Enkosi ngokungenela i-Share a Coke! Ukungenela kwakho kufunyenwe. Ithamsanqa! Nceda ujonge imigaqo nemiqathango esemthethweni malunga nokufaneleka, imihla yokuvala nokukhethwa kophumeleleyo.',
    st: 'Re a leboha ka ho kena Share a Coke! Kenelo ya hao e amohetswe. Mahlohonolo! Ka kopo sheba melao le dipehelo tsa semmuso bakeng sa ho tshwaneleha, matsatsi a ho kwala le kgetho ya mohapi.',
  },
  duplicate: {
    af: 'Jy het reeds vir Share a Coke ingeskryf. Net een inskrywing per WhatsApp-nommer word toegelaat. Sterkte! Sien die amptelike bepalings en voorwaardes vir geskiktheid, sluitingsdatums en hoe die wenner gekies word.',
    zu: 'Usuyingenele i-Share a Coke. Kuvunyelwe ukungenela okukodwa kuphela kunombolo ye-WhatsApp ngayinye. Inhlanhla enhle! Sicela ubheke imigomo nemibandela esemthethweni.',
    xh: 'Sele uyingenele i-Share a Coke. Kuvumelekile ukungenela kanye kuphela kwinombolo nganye ye-WhatsApp. Ithamsanqa! Nceda ujonge imigaqo nemiqathango esemthethweni.',
    st: 'O se o kene Share a Coke. Ho dumellwa kenelo e le nngwe feela ka nomoro ka nngwe ya WhatsApp. Mahlohonolo! Ka kopo sheba melao le dipehelo tsa semmuso.',
  },
  closed: {
    af: 'Dankie vir jou belangstelling in Share a Coke! Die kompetisie is nie nou oop vir inskrywings nie. Sien die amptelike bepalings en voorwaardes vir die kompetisiedatums.',
    zu: 'Siyabonga ngentshisekelo yakho ku-Share a Coke! Umqhudelwano awamukeli ukungenela okwamanje. Sicela ubheke imigomo nemibandela esemthethweni ukuze ubone izinsuku zomqhudelwano.',
    xh: 'Enkosi ngomdla wakho kwi-Share a Coke! Ukhuphiswano alwamkeli kungenela okwangoku. Nceda ujonge imigaqo nemiqathango esemthethweni ngemihla yokhuphiswano.',
    st: 'Re a leboha ka thahasello ya hao ho Share a Coke! Tlhodisano ha e amohele dikenelo hona jwale. Ka kopo sheba melao le dipehelo tsa semmuso bakeng sa matsatsi a tlhodisano.',
  },
}

const OUTSURANCE_NUMBER = '08 600 60 000'
const NAME = '{{vars.customer_name}}'

export const OUTSURANCE_TRANSLATIONS: Record<'welcome' | 'retry' | 'callback', LanguageMap> = {
  welcome: {
    af: 'Welkom by OUTsurance! 👋 Dankie vir jou belangstelling. Wat is jou naam?',
    zu: 'Siyakwamukela ku-OUTsurance! 👋 Siyabonga ngentshisekelo yakho. Ubani igama lakho?',
    xh: 'Wamkelekile kwi-OUTsurance! 👋 Enkosi ngomdla wakho. Ngubani igama lakho?',
    st: 'Rea o amohela ho OUTsurance! 👋 Re a leboha ka thahasello ya hao. Lebitso la hao ke mang?',
  },
  retry: {
    af: 'Antwoord asseblief met jou naam sodat OUTsurance jou kan bel.',
    zu: 'Sicela uphendule ngegama lakho ukuze i-OUTsurance ikwazi ukukushayela.',
    xh: 'Nceda uphendule ngegama lakho ukuze i-OUTsurance ikwazi ukukufowunela.',
    st: 'Ka kopo araba ka lebitso la hao e le hore OUTsurance e kgone ho o letsetsa.',
  },
  callback: {
    af: `Dankie ${NAME}! Stoor asseblief hierdie nommer: ${OUTSURANCE_NUMBER}. Dis OUTsurance, en ons sal jou bel.`,
    zu: `Siyabonga ${NAME}! Sicela ugcine le nombolo: ${OUTSURANCE_NUMBER}. Yi-OUTsurance leyo, futhi sizokushayela.`,
    xh: `Enkosi ${NAME}! Nceda ugcine le nombolo: ${OUTSURANCE_NUMBER}. Yi-OUTsurance leyo, kwaye siza kukufowunela.`,
    st: `Re a leboha ${NAME}! Ka kopo boloka nomoro ena: ${OUTSURANCE_NUMBER}. Ke OUTsurance, mme re tla o letsetsa.`,
  },
}

export const BMW_TRANSLATIONS: Record<
  'welcome' | 'retry' | 'testDriveQuestion' | 'testDriveAck' | 'infoAck' | 'contactAck',
  LanguageMap
> = {
  welcome: {
    af: 'Welkom by die BMW Test Drive Experience! Ons is opgewonde dat jy by ons aansluit. Waarin stel jy belang?',
    zu: 'Siyakwamukela ku-BMW Test Drive Experience! Sijabule ukuthi usujoyine nathi. Yini okuthakaselayo?',
    xh: 'Wamkelekile kwi-BMW Test Drive Experience! Sivuyile kukuba uzimanyene nathi. Unomdla kweyiphi into?',
    st: 'Rea o amohela ho BMW Test Drive Experience! Re thabile hore o kene le rona. O kgahleha ke eng?',
  },
  retry: {
    af: 'Tik asseblief op een van die opsies hierbo: Book a test drive, BMW information of Contact BMW team.',
    zu: 'Sicela uthephe okukodwa kokukhethwa ngenhla: Book a test drive, BMW information noma Contact BMW team.',
    xh: 'Nceda ucofe enye yezinto ezikhethwayo ngasentla: Book a test drive, BMW information okanye Contact BMW team.',
    st: 'Ka kopo tobetsa e nngwe ya dikgetho tse ka hodimo: Book a test drive, BMW information kapa Contact BMW team.',
  },
  testDriveQuestion: {
    af: 'Goeie keuse! Watter BMW-model wil jy toetsbestuur, en watter area of handelaar pas jou die beste?',
    zu: 'Ukukhetha okuhle! Iyiphi imodeli ye-BMW ongathanda ukuyishayela uyihlola, futhi iyiphi indawo noma i-dealership ekulungele kakhulu?',
    xh: 'Ukhetho oluhle! Yeyiphi imodeli ye-BMW ongathanda ukuyiqhuba uyivavanya, kwaye yeyiphi indawo okanye i-dealership ekulungele kakhulu?',
    st: 'Kgetho e ntle! Ke mofuta ofe wa BMW oo o ka ratang ho o kganna o o leka, mme ke sebaka sefe kapa dealership e o loketseng ka ho fetisisa?',
  },
  testDriveAck: {
    af: 'Dankie! ’n Lid van die BMW-span sal jou kontak om jou toetsrit te reël.',
    zu: 'Siyabonga! Ilungu leqembu le-BMW lizoxhumana nawe ukuze lihlele ukuhlolwa kwemoto yakho.',
    xh: 'Enkosi! Ilungu leqela le-BMW liza kuqhagamshelana nawe ukulungiselela uvavanyo lwakho lokuqhuba.',
    st: 'Re a leboha! Setho sa sehlopha sa BMW se tla ikopanya le wena ho hlophisa teko ya hao ya ho kganna.',
  },
  infoAck: {
    af: 'Dankie! ’n Lid van die BMW-span sal binnekort vir jou meer inligting stuur.',
    zu: 'Siyabonga! Ilungu leqembu le-BMW lizokuthumelela ulwazi olwengeziwe maduze.',
    xh: 'Enkosi! Ilungu leqela le-BMW liza kukuthumelela ulwazi olungakumbi kungekudala.',
    st: 'Re a leboha! Setho sa sehlopha sa BMW se tla o romella tlhahisoleseding e eketsehileng haufinyane.',
  },
  contactAck: {
    af: 'Dankie! ’n Lid van die BMW-span sal binnekort met jou in verbinding tree.',
    zu: 'Siyabonga! Ilungu leqembu le-BMW lizoxhumana nawe maduze.',
    xh: 'Enkosi! Ilungu leqela le-BMW liza kuqhagamshelana nawe kungekudala.',
    st: 'Re a leboha! Setho sa sehlopha sa BMW se tla ikopanya le wena haufinyane.',
  },
}

/** `{ af: { [key]: text }, zu: …, … }` for a step's `translations`. */
export function translationsFor(key: string, map: LanguageMap): Record<OtherLanguage, Record<string, string>> {
  return Object.fromEntries(OTHER_LANGUAGES.map((code) => [code, { [key]: map[code] }])) as Record<
    OtherLanguage,
    Record<string, string>
  >
}

/** The closing step every SPOT ON campaign ends with, in every language. */
export function closingStepConfig(englishText: string) {
  return { text: englishText, translations: translationsFor('text', CLOSING_TRANSLATIONS) }
}

/** campaign.settings.translations for the duplicate / not-open replies. */
export function campaignMessageTranslations(messages: {
  duplicate_message?: LanguageMap
  closed_message?: LanguageMap
}): Record<OtherLanguage, { duplicate_message?: string; closed_message?: string }> {
  return Object.fromEntries(
    OTHER_LANGUAGES.map((code) => [
      code,
      {
        ...(messages.duplicate_message ? { duplicate_message: messages.duplicate_message[code] } : {}),
        ...(messages.closed_message ? { closed_message: messages.closed_message[code] } : {}),
      },
    ]),
  ) as Record<OtherLanguage, { duplicate_message?: string; closed_message?: string }>
}

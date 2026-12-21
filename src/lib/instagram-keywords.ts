import { normalizeInstagramKeyword } from './instagram-automation-events';

// Keep the vocabulary deliberately scoped to requests. Each group contains
// interchangeable rule keywords, with a stable fallback order.
const requestGroups = [
  ['info', 'información', 'informacion', 'detalles', 'más info', 'mas info', 'más información', 'mas informacion', 'más detalles', 'mas detalles', 'information', 'details', 'more info',
    'inf', 'infs', 'infos', 'inf0', 'infor', 'inform', 'infrm', 'nfo', 'ifo', 'ino', 'infi', 'infp',
    'más inf', 'más infs', 'más infos', 'datos', 'más datos', 'detalle', 'algún detalle', 'informame',
    'saber más', 'conocer más', 'saber más detalles', 'conocer más detalles', 'recibir información', 'recibir más información', 'recibir info',
    'de qué se trata', 'cómo funciona', 'qué características tiene', 'qué incluye', 'contame más', 'me contás más', 'me cuentas más', 'learn more', 'more details'],
  ['link', 'enlace', 'url', 'enlace de compra', 'link de compra', 'purchase link', 'lnk', 'dónde comprar', 'dónde lo compro', 'dónde compro', 'dónde se compra', 'where to buy'],
  ['precio', 'costo', 'coste', 'valor', 'cuánto cuesta', 'cuanto cuesta', 'price', 'cost', 'how much', 'cuánto sale', 'cuánto vale', 'a qué precio', 'cuánto está', 'precios'],
] as const;

// Limit typo matching to established vocabulary. A custom rule still matches
// its literal text and the usual polite variants.
const spellingTerms = [
  ['info', 'informacion', 'information', 'detalle', 'detalles', 'details'],
  ['link', 'enlace'],
  ['precio', 'price'],
] as const;

const foldAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');
const collapseSpaces = (text: string) => text.replace(/\s+/gu, ' ').trim();
const collapseRepeatedLetters = (text: string) => text.replace(/(\p{L})\1+/gu, '$1');
const compact = (text: string) => collapseRepeatedLetters(foldAccents(text));

const greetings = ['buenas tardes', 'buenas noches', 'buenos dias', 'buen dia', 'buenas', 'hola', 'hi', 'hello'];
const courtesy = ['por favor', 'porfa', 'porfis', 'xfa', 'please', 'pls', 'plis', 'pf'];
const closing = [...courtesy, 'muchas gracias', 'gracias', 'thanks', 'thank you'];
const requestPrefixes = [
  'quiero', 'quisiera', 'queria', 'necesito', 'preciso', 'me gustaria', 'me interesa', 'solicito', 'i want', 'i need', 'can i have',
  'me das', 'me da', 'me pasan', 'me pasas', 'me pasa', 'me mandas', 'me mandan', 'me manden',
  'me envias', 'me envia', 'me envian', 'me envien', 'me podes pasar', 'me podrias pasar',
  'me puedes pasar', 'me pueden pasar', 'me podes enviar', 'me puedes enviar', 'me pueden enviar',
  'me podes mandar', 'me podrias mandar', 'me puedes mandar', 'me pueden mandar',
  'podes darme', 'puedes darme', 'pueden darme', 'podrias darme', 'podrian darme',
  'podes pasarme', 'puedes pasarme', 'pueden pasarme', 'podrias pasarme', 'podrian pasarme',
  'podes mandarme', 'puedes mandarme', 'pueden mandarme', 'podrias mandarme',
  'podes enviarme', 'puedes enviarme', 'pueden enviarme', 'podrias enviarme',
  'me podrian dar', 'me pueden dar', 'me podrias dar', 'me podes dar', 'me puedes dar',
  'me decis', 'me dices', 'me dicen', 'me podrias decir', 'me podes decir', 'me pueden decir',
  'pasame', 'mandame', 'enviame', 'dame', 'send me', 'give me',
];

function stripStart(text: string, phrases: string[]) {
  const words = text.split(' ');
  const normalized = compact(text);
  const match = phrases.find(phrase => normalized.startsWith(`${compact(phrase)} `));
  return match ? words.slice(match.split(' ').length).join(' ') : text;
}

function stripEnd(text: string, phrases: string[]) {
  const words = text.split(' ');
  const normalized = compact(text);
  const match = phrases.find(phrase => normalized.endsWith(` ${compact(phrase)}`));
  return match ? words.slice(0, -match.split(' ').length).join(' ') : text;
}

function stripCourtesy(text: string) {
  let request = text;
  for (let index = 0; index < 4; index++) {
    const next = stripEnd(stripStart(request, [...greetings, ...courtesy]), closing);
    if (next === request) break;
    request = next;
  }
  return request;
}

/** Match a single typo (insertion, deletion, substitution or adjacent swap). */
function matchesSpelling(input: string, term: string) {
  if (input === term) return true;
  if (Math.abs(input.length - term.length) > 1) return false;
  const first = [...input].findIndex((letter, index) => letter !== term[index]);
  const difference = first === -1 ? input.length : first;
  if (input.length === term.length && input[difference] === term[difference + 1] &&
      input[difference + 1] === term[difference] && input.slice(difference + 2) === term.slice(difference + 2)) return true;

  // Short words have too many real-word neighbors. Only permit the known
  // abbreviations and adjacent transpositions for fewer than five letters.
  if (input.length < 5 || input[0] !== term[0]) return false;
  if (input.length === term.length) return input.slice(difference + 1) === term.slice(difference + 1);
  if (input.length > term.length) return input.slice(difference + 1) === term.slice(difference);
  return input.slice(difference) === term.slice(difference + 1);
}

function matchingGroup(core: string) {
  const normalized = compact(core);
  const direct = requestGroups.find(group => group.some(alias => compact(alias) === normalized));
  if (direct) return direct;
  if (!/^\p{L}{4,32}$/u.test(normalized) || requestPrefixes.some(prefix => compact(prefix) === normalized)) return undefined;
  const matches = spellingTerms.map(terms => terms.some(term => matchesSpelling(normalized, compact(term))));
  if (matches.filter(Boolean).length !== 1) return undefined;
  return requestGroups[matches.indexOf(true)];
}

/** Ordered candidate rules: literal first, then common request variants. */
export function instagramKeywordCandidates(text: string): string[] {
  const exact = normalizeInstagramKeyword(text);
  if (!exact || exact.length > 300) return [];
  const candidates = new Set([exact]);

  // Do not interpret mentions, hashtags, URLs, or quoted counterexamples as
  // a request. Explicit literal rules can still match these inputs.
  if (/[@#"“”«»]|https?:\/\/|\bwww\./iu.test(exact)) return [...candidates];

  const words = collapseSpaces(exact.replace(/[\p{P}\p{S}\uFE0F]/gu, ' '));
  const normalized = compact(words);
  // A negative or critical sentence must not be turned into an affirmative
  // request just because it contains a keyword.
  if (/\b(?:no|nunca|jamas|sin|not|never|dont|don t|fake|falsa|falso|mala|malo|estafa)\b/u.test(normalized)) return [...candidates];

  let request = stripCourtesy(words);
  if (!request) return [...candidates];

  // Only remove a recognized, affirmative request prefix. Free-form sentences
  // such as "gracias por la info" or "la info es incorrecta" do not match.
  const withoutPrefix = stripStart(request, requestPrefixes);
  if (withoutPrefix !== request) request = withoutPrefix.replace(/^(?:el|la|los|las|un|una|some|the)\s+/u, '');
  if (!request) return [...candidates];
  candidates.add(request);

  // Product qualifiers are recognized only for the controlled dictionary.
  // An unrelated phrase containing a keyword never generates that keyword.
  const core = foldAccents(request).replace(/^(?:el|la|los|las|un|una|the|some)\s+/u, '')
    .replace(/\s+(?:del producto|de (?:este|ese|el) producto|de (?:esto|eso)|sobre (?:este|ese|el) producto|sobre (?:esto|eso)|de la publicacion|de este post|about this product|of this product)$/u, '');
  // Expressive spellings such as "infooooo" match only the known request
  // dictionary. Custom rules and unrelated sentences retain their literal text.
  const group = matchingGroup(core);
  if (group) for (const alias of group) candidates.add(alias);
  return [...candidates];
}

export function isInstagramInfoRequest(text: unknown) {
  return typeof text === 'string' && instagramKeywordCandidates(text).includes('info');
}

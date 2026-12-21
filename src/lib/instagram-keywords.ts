import { normalizeInstagramKeyword } from './instagram-automation-events';

// Keep the vocabulary deliberately scoped to requests. Each group contains
// interchangeable rule keywords, with a stable fallback order.
const requestGroups = [
  ['info', 'información', 'informacion', 'detalles', 'más info', 'mas info', 'más información', 'mas informacion', 'más detalles', 'mas detalles', 'information', 'details', 'more info'],
  ['link', 'enlace', 'url', 'enlace de compra', 'link de compra', 'purchase link'],
  ['precio', 'costo', 'coste', 'valor', 'cuánto cuesta', 'cuanto cuesta', 'price', 'cost', 'how much'],
] as const;

const foldAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');
const collapseSpaces = (text: string) => text.replace(/\s+/gu, ' ').trim();
const collapseRepeatedLetters = (text: string) => text.replace(/(\p{L})\1+/gu, '$1');

const greetings = ['buenas tardes', 'buenas noches', 'buenos dias', 'buen dia', 'buenas', 'hola', 'hi', 'hello'];
const courtesy = ['por favor', 'porfa', 'porfis', 'xfa', 'please', 'pls', 'plis', 'pf'];
const closing = [...courtesy, 'muchas gracias', 'gracias', 'thanks', 'thank you'];
const requestPrefixes = [
  'quiero', 'quisiera', 'necesito', 'me gustaria', 'me interesa', 'i want', 'i need', 'can i have',
  'me das', 'me da', 'me pasan', 'me pasas', 'me pasa', 'me mandas', 'me mandan', 'me manden',
  'me envias', 'me envia', 'me envian', 'me envien', 'me podes pasar', 'me podrias pasar',
  'me puedes pasar', 'me pueden pasar', 'me podes enviar', 'me puedes enviar', 'me pueden enviar',
  'me podes mandar', 'me podrias mandar', 'me puedes mandar', 'me pueden mandar',
  'podes darme', 'puedes darme', 'pueden darme', 'podrias darme', 'podrian darme',
  'podes pasarme', 'puedes pasarme', 'pueden pasarme', 'podrias pasarme', 'podrian pasarme',
  'podes mandarme', 'puedes mandarme', 'pueden mandarme', 'podrias mandarme',
  'podes enviarme', 'puedes enviarme', 'pueden enviarme', 'podrias enviarme',
  'pasame', 'mandame', 'enviame', 'dame', 'send me', 'give me',
];

function stripStart(text: string, phrases: string[]) {
  const folded = foldAccents(text);
  const match = phrases.find(phrase => folded.startsWith(`${phrase} `));
  return match ? text.slice(match.length + 1) : text;
}

function stripEnd(text: string, phrases: string[]) {
  const folded = foldAccents(text);
  const match = phrases.find(phrase => folded.endsWith(` ${phrase}`));
  return match ? text.slice(0, -(match.length + 1)) : text;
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

/** Ordered candidate rules: literal first, then common request variants. */
export function instagramKeywordCandidates(text: string): string[] {
  const exact = normalizeInstagramKeyword(text);
  if (!exact || exact.length > 300) return [];
  const candidates = new Set([exact]);

  // Do not interpret mentions, hashtags, URLs, or quoted counterexamples as
  // a request. Explicit literal rules can still match these inputs.
  if (/[@#"“”«»]|https?:\/\/|\bwww\./iu.test(exact)) return [...candidates];

  const words = collapseSpaces(exact.replace(/[\p{P}\p{S}\uFE0F]/gu, ' '));
  const normalized = foldAccents(words);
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
  const compactCore = collapseRepeatedLetters(core);
  for (const group of requestGroups) {
    if (group.some(alias => collapseRepeatedLetters(foldAccents(alias)) === compactCore)) {
      for (const alias of group) candidates.add(alias);
      break;
    }
  }
  return [...candidates];
}

export function isInstagramInfoRequest(text: unknown) {
  return typeof text === 'string' && instagramKeywordCandidates(text).includes('info');
}

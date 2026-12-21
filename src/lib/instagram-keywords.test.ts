import { describe, expect, it } from 'vitest';
import { instagramKeywordCandidates, isInstagramInfoRequest } from './instagram-keywords';

describe('Instagram request dictionary', () => {
  it.each([
    'INFO', 'Info por favor', '¿Info, porfa? 🙏', 'más información',
    'Hola, ¿me pasás info del producto, por favor?',
    'Buenas tardes, quisiera información sobre este producto, muchas gracias',
    'Me podes mandar detalles', 'More info please', '¿INFORMACIÓN?',
    'infooooo', 'infoooooo', 'INFFFOOO por favor', '¿informacióóón?', 'me pasás infooooo del producto, porfa'
  ])('recognizes an information request: %s', text => {
    expect(isInstagramInfoRequest(text)).toBe(true);
  });

  it.each([
    'no quiero info', 'no info por favor', 'sin información', 'info falsa',
    'gracias por la info', 'la info es incorrecta', 'tenés mala info',
    'excelente información', 'me gusta la información que subiste',
    'informática', 'informativo', 'infoextra', '#info', '@info', 'https://example.org/info',
    'precio', 'link', 'hola', 'quiero', 'compré', 'gracias', '',
    'infoooooextra', 'gracias por la infooooo', 'no quiero infooooo', 'infooooo falsa', '#infooooo', '@infooooo'
  ])('does not interpret unrelated or negative text as a request: %s', text => {
    expect(isInstagramInfoRequest(text)).toBe(false);
  });

  it('places the exact configured phrase before fallbacks', () => {
    const candidates = instagramKeywordCandidates('  INFO por favor  ');
    expect(candidates.slice(0, 2)).toEqual(['info por favor', 'info']);
    expect(candidates).toContain('información');
    expect(instagramKeywordCandidates('infooooo').slice(0, 2)).toEqual(['infooooo', 'info']);
  });

  it('allows common polite variants of custom keywords and retains accents', () => {
    expect(instagramKeywordCandidates('Hola, CAFÉ por favor')).toEqual(['hola, café por favor', 'café']);
    expect(instagramKeywordCandidates('¿Cupón?')).toEqual(['¿cupón?', 'cupón']);
  });

  it('keeps link and price dictionary groups distinct', () => {
    expect(instagramKeywordCandidates('Me pasás el enlace por favor')).toContain('link');
    expect(instagramKeywordCandidates('¿Cuánto cuesta?')).toContain('precio');
    expect(instagramKeywordCandidates('precio por favor')).not.toContain('info');
    expect(instagramKeywordCandidates('link por favor')).not.toContain('info');
    expect(instagramKeywordCandidates('preciooo')).toContain('precio');
    expect(instagramKeywordCandidates('linkkk')).toContain('link');
  });
});

const restricted = /(?:password|contrasena|token|secret|credential|creditcard|cardnumber|cvv|cvc|ssn|apikey|privatekey|accesskey)/;

export function validContactFieldKey(key: string) {
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(key)) return false;
  const normalized = key.toLowerCase().replace(/[_-]/g, '');
  return !restricted.test(normalized) && !['prototype', 'proto', 'constructor', 'pin', 'pass'].includes(normalized);
}

export function visibleContactFields(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => validContactFieldKey(key) && typeof item === 'string'));
}

/** Normalize the two built-in contact fields and validate their captured values. */
export function captureContactField(field: string, text: string) {
  if (!validContactFieldKey(field)) return null;
  const value = text.trim();
  const lower = field.toLowerCase();
  const key = lower === 'email' ? 'email' : lower === 'phone' ? 'phone' : field;
  if (!value || value.length > 1000) return null;
  if (key === 'email' && (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return null;
  if (key === 'phone' && (!/^\+?[0-9(). -]+$/.test(value) || value.length > 50 || value.replace(/\D/g, '').length < 7 || value.replace(/\D/g, '').length > 15)) return null;
  return { key, value };
}

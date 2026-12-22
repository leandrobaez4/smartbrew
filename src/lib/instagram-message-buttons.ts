export type InstagramUrlButton = { title: string; url: string };

export function validInstagramButtonTitle(title: string) {
  return title.trim() === title && title.length > 0 && title.length <= 20 && !/[\u0000-\u001f\u007f]/.test(title);
}

export function validInstagramButtonUrl(value: string) {
  if (value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/u.test(value) || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

export function validInstagramUrlButtons(buttons: readonly InstagramUrlButton[]) {
  return buttons.length >= 1 && buttons.length <= 3 && buttons.every(button => validInstagramButtonTitle(button.title) && validInstagramButtonUrl(button.url));
}

export function validInstagramButtonMessage(text: string, buttons: readonly InstagramUrlButton[]) {
  return text.trim().length > 0 && text.length <= 640 && new TextEncoder().encode(text).length <= 1000 && validInstagramUrlButtons(buttons);
}

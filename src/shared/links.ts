// One rule for every address people can click, used by the server before storing and by the client before drawing.
// The result always starts with http:, https:, mailto: or "/" (files of this app), so it can never be code.
// null = refuse: a scheme such as javascript: or data:.
export function safeLink(v: unknown): string | null {
  const s = String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim(); // browsers ignore these inside "java\nscript:"
  if (!s || s.startsWith('/') || /^(https?|mailto):/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return null;
  // "example.com/x", "localhost:3000/x". Whatever else is here ("javascript:1,x") becomes a harmless address as well.
  return (/^(localhost|\d+\.\d+\.\d+\.\d+)(?![\w.-])/i.test(s) ? 'http://' : 'https://') + s;
}

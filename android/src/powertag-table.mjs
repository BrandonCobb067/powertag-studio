export function parsePowerTagTable(text) {
  if (typeof text !== 'string' || text.length > 4 * 1024 * 1024) throw Error('PowerTag key table exceeds 4 MB.');
  const input = JSON.parse(text);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid PowerTag key table.');
  const result = Object.create(null);
  let count = 0;
  for (const [uid, values] of Object.entries(input)) {
    const normalized = uid.toUpperCase();
    if (!/^[0-9A-F]{14}$/.test(normalized) || Object.hasOwn(result, normalized) || !values || typeof values !== 'object' || Array.isArray(values)) throw Error('Invalid or duplicate PowerTag UID.');
    const row = Object.create(null);
    for (const [page, encoded] of Object.entries(values)) {
      const pageId = page.toUpperCase();
      if (++count > 200000 || !/^[0-9A-F]{4}$/.test(pageId) || Object.hasOwn(row, pageId)) throw Error('Invalid or duplicate PowerTag page key.');
      if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]{11}=$/.test(encoded)) throw Error('PowerTag entries must encode exactly 8 bytes.');
      const decoded = atob(encoded);
      if (decoded.length !== 8 || btoa(decoded) !== encoded) throw Error('Invalid PowerTag key encoding.');
      row[pageId] = encoded;
    }
    if (!Object.keys(row).length) throw Error('Empty PowerTag UID entry.');
    result[normalized] = Object.freeze(row);
  }
  if (!count) throw Error('PowerTag key table is empty.');
  return Object.freeze(result);
}

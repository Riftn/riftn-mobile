// Spreadsheet exports use doubled quotes and can contain commas or newlines inside a field.
function readRows(input: string) {
  if (input.length > 500_000) throw new Error('Use a CSV under 500 KB.');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (source[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ',' || ch === '\n') {
      row.push(field.trim());
      if (row.length > 150) throw new Error('Too many columns.');
      field = '';
      closed = false;
      if (ch === '\n') {
        if (row.some(Boolean)) rows.push(row);
        if (rows.length > 101) throw new Error('Import up to 100 products at once.');
        row = [];
      }
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed || ch === '"') throw new Error('Check the quotation marks in the CSV.');
    else field += ch;
  }
  if (quoted) throw new Error('Unclosed quotation mark.');
  return rows;
}

export function readProducts(input: string) {
  const [header, ...rows] = readRows(input);
  if (!header || !rows.length) throw new Error('Include a header and at least one product.');
  const keys = header.map(key => key.toLowerCase().replace(/[_-]/g, ' '));
  const column = (...names: string[]) => {
    const matches = keys.flatMap((key, i) => names.includes(key) ? [i] : []);
    if (matches.length > 1) throw new Error('Multiple columns match ' + names[0] + '.');
    return matches[0] ?? -1;
  };
  const name = column('title', 'name', 'product name', 'item name');
  const price = column('price', 'price usd', 'variant price', 'regular price', 'standard price');
  const description = column('description', 'product description');
  const stock = column('stock', 'quantity', 'stock quantity', 'variant inventory qty');
  const currency = column('currency', 'currency code');
  if (name < 0 || price < 0) throw new Error('Include title and price columns.');
  const seen = new Set<string>();
  return rows.map((fields, index) => {
    const title = fields[name];
    const amount = fields[price]?.replace(/^\$/, '');
    const qty = fields[stock] ?? '';
    const line = 'Product ' + (index + 1) + ' — ';
    if (fields.length !== keys.length) throw new Error(line + 'check the column count.');
    if (!title || title.length > 160) throw new Error(line + 'use a title of 1–160 characters.');
    if (seen.has(title.toLowerCase())) throw new Error(line + 'duplicate title. Give variants distinct names.');
    seen.add(title.toLowerCase());
    if (fields[currency] && fields[currency].toUpperCase() !== 'USD') throw new Error(line + 'convert prices to USD first.');
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new Error(line + 'check the USD price.');
    if (qty && (!/^\d+$/.test(qty) || Number(qty) > 2147483647 || Number(qty) < 1)) throw new Error(line + 'use positive whole stock or leave it blank.');
    return { title, price: Number(amount), description: fields[description] ?? '', stock_quantity: qty ? Number(qty) : null };
  });
}

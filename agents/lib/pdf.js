// Générateur PDF minimal (une page A4, texte Helvetica, traits) pour les
// factures : aucune dépendance. Encodage WinAnsi, donc accents français et « € ».

const WINANSI = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, '\u202f': 0x20, '\u2009': 0x20 };

function octets(texte) {
  const out = [];
  for (const ch of String(texte)) {
    const c = WINANSI[ch] ?? ch.codePointAt(0);
    const b = c <= 0xff ? c : 0x3f; // « ? » pour un caractère hors WinAnsi
    if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c);
    out.push(b);
  }
  return Buffer.from(out);
}

// Largeurs Helvetica (1/1000 em) approchées, pour aligner à droite.
const largeur = (texte, taille) => [...String(texte)].reduce((s, ch) => s + (/[il.,'’ ]/.test(ch) ? 280 : /[mwMW]/.test(ch) ? 830 : /[A-Z0-9€]/.test(ch) ? 640 : 520), 0) * taille / 1000;

export class Page {
  constructor() { this.ops = []; }
  /** Texte en (x, y) depuis le coin bas-gauche, en points. align: 'g' | 'd'. */
  texte(x, y, t, { taille = 10, gras = false, align = 'g' } = {}) {
    const px = align === 'd' ? x - largeur(t, taille) : x;
    this.ops.push(Buffer.concat([Buffer.from(`BT /${gras ? 'F2' : 'F1'} ${taille} Tf ${px.toFixed(1)} ${y.toFixed(1)} Td (`), octets(t), Buffer.from(') Tj ET\n')]));
    return this;
  }
  trait(x1, y1, x2, y2, epaisseur = 0.5) {
    this.ops.push(Buffer.from(`${epaisseur} w ${x1} ${y1} m ${x2} ${y2} l S\n`));
    return this;
  }
  fond(x, y, l, h, gris = 0.93) {
    this.ops.push(Buffer.from(`${gris} g ${x} ${y} ${l} ${h} re f 0 g\n`));
    return this;
  }
}

/** @param {Page} page @returns {Buffer} */
export function pdf(page, { titre = '' } = {}) {
  const flux = Buffer.concat(page.ops);
  const objets = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'),
    Buffer.concat([Buffer.from(`<< /Length ${flux.length} >>\nstream\n`), flux, Buffer.from('\nendstream')]),
    Buffer.concat([Buffer.from('<< /Title ('), octets(titre), Buffer.from(') /Producer (agents) >>')]),
  ];
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const positions = [];
  let pos = parts[0].length;
  objets.forEach((o, i) => {
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]);
    positions.push(pos);
    parts.push(b);
    pos += b.length;
  });
  const xref = `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info ${objets.length} 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return Buffer.concat(parts);
}

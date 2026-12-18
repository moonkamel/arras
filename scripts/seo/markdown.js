// Markdown minimal des articles → HTML sûr (tout est échappé ; seuls ## / ###,
// listes « - », **gras** et [liens](https://… ou /page.html) sont reconnus).

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function enLigne(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, texte, url) => {
      const u = url.replace(/&amp;/g, '&');
      if (/^\/[\w./?=&-]*$/.test(u)) return `<a href="${esc(u)}">${texte}</a>`;
      if (/^https:\/\/[^\s"<>]+$/.test(u)) return `<a href="${esc(u)}" rel="noopener nofollow">${texte}</a>`;
      return texte;
    });
}

export function markdownEnHtml(md, indent = '    ') {
  const blocs = String(md).replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocs.map((b) => {
    const titre = b.match(/^(#{2,3})\s+(.+)$/);
    if (titre && !b.includes('\n')) return `${indent}<h${titre[1].length}>${enLigne(titre[2])}</h${titre[1].length}>`;
    const lignes = b.split('\n');
    if (lignes.every((l) => /^\s*[-*]\s+/.test(l))) {
      return `${indent}<ul>\n${lignes.map((l) => `${indent}  <li>${enLigne(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('\n')}\n${indent}</ul>`;
    }
    return `${indent}<p>${enLigne(lignes.join(' ').replace(/^#+\s*/, ''))}</p>`;
  }).join('\n');
}

// Generuje sitemap.xml ze wszystkich indeksowalnych stron *.html (lastmod = dateModified z JSON-LD).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const SITE = 'https://licealodz.pl';
const urls = [];
for (const f of readdirSync('.').filter(f => f.endsWith('.html')).sort()) {
  const html = readFileSync(f, 'utf8');
  if (/<meta name="robots" content="[^"]*noindex/.test(html)) continue;
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  const lastmod = (html.match(/"dateModified":\s*"(\d{4}-\d{2}-\d{2})"/) || [])[1];
  if (!canonical || !canonical.startsWith(SITE + '/')) throw new Error(`Brak poprawnego canonical w ${f}`);
  if (!lastmod) throw new Error(`Brak dateModified w ${f}`);
  urls.push({ loc: canonical, lastmod, priority: canonical === SITE + '/' ? '1.0' : '0.6' });
}
urls.sort((a, b) => b.priority.localeCompare(a.priority) || a.loc.localeCompare(b.loc));
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>
`;
writeFileSync('sitemap.xml', xml);
console.log(`sitemap.xml: ${urls.length} adresów`);

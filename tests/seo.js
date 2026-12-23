// Testy statyczne SEO/GEO (bez przeglądarki): npm test uruchamia je razem z e2e.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fail = 0;
const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fail++; };
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const SITE = 'https://licealodz.pl';
const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
check(sitemap.startsWith('<?xml'), 'sitemap.xml to prawdziwy XML');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const strip = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');
const allHrefs = new Set();
for (const f of pages) {
  const h = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const noindex = /<meta name="robots" content="[^"]*noindex/.test(h);
  const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const desc = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1];
  check(title.length > 0 && title.length <= 60, `${f}: title ${title.length} zn. (maks. 60)`);
  if (!noindex) {
    check(desc && desc.length >= 120 && desc.length <= 158, `${f}: meta description ${desc ? desc.length : 0} zn. (120–158)`);
    check(desc && desc.length <= 130, `${f}: meta description mieści się w ~920 px (≤130 zn.)`);
  }
  check((strip(h).match(/<h1[\s>]/g) || []).length === 1, `${f}: jeden H1`);
  check(/<html lang="pl">/.test(h), `${f}: lang=pl`);
  const can = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  if (!noindex) {
    check(can && can.startsWith(SITE + '/') && !can.endsWith('.html'), `${f}: canonical bez .html (${can})`);
    check(locs.includes(can), `${f}: jest w sitemap.xml`);
  } else check(!locs.some(l => l.includes(f.replace('.html', ''))), `${f}: noindex i poza sitemap`);
  // JSON-LD
  const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (!noindex) {
    let ok = blocks.length > 0, types = [], ids = new Set(), refs = new Set();
    for (const b of blocks) { try { const d = JSON.parse(b); const items = d['@graph'] || [d]; items.forEach(i => { types.push(i['@type']); if (i['@id']) ids.add(i['@id']); }); (function walk(o) { if (o && typeof o === 'object') { if (Object.keys(o).length === 1 && o['@id']) refs.add(o['@id']); Object.values(o).forEach(walk); } })(d); } catch (e) { ok = false; } }
    check(ok, `${f}: JSON-LD parsuje się (${types.join(',')})`);
    check([...refs].every(r => ids.has(r)), `${f}: każdy @id w JSON-LD jest zdefiniowany`);
    check(types.includes('Organization') && types.includes('WebSite') && types.includes('WebPage'), `${f}: Organization + WebSite + WebPage`);
    check(!/aggregateRating|"review"/.test(blocks.join('')), `${f}: brak ocen i recenzji w JSON-LD`);
    if (f !== 'index.html') check(types.includes('BreadcrumbList'), `${f}: BreadcrumbList`);
    // FAQPage = widoczne FAQ
    const faqLd = [];
    for (const b of blocks) { const d = JSON.parse(b); (d['@graph'] || [d]).filter(i => i['@type'] === 'FAQPage').forEach(i => i.mainEntity.forEach(q => faqLd.push(q.name))); }
    if (faqLd.length) {
      const vis = [...h.matchAll(/<summary[^>]*>\s*<h3>([^<]*)<\/h3>/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      check(JSON.stringify(faqLd) === JSON.stringify(vis), `${f}: FAQPage = widoczne FAQ (${faqLd.length})`);
    }
    check(new RegExp(`"dateModified": "${(h.match(/"dateModified": "([\d-]+)"/) || [])[1]}"`).test(h) && h.includes(`datetime="${(h.match(/"dateModified": "([\d-]+)"/) || [])[1]}"`), `${f}: widoczna data = dateModified`);
  }
  const vis = strip(h).replace(/<[^>]+>/g, ' ');
  check(!(/\[[^\]]*(imię|adres|e-mail|uzupełnij)|TWOJA-DOMENA/i.test(vis) || /undefined|\bNaN\b/.test(vis)), `${f}: brak placeholderów`);
  check(!/Progi z ,|\(aktualizacja: \)|jest ,|kontakt: \./.test(vis.replace(/\s+/g, ' ')), `${f}: brak pustych pól typu „Progi z ,”`);
  const hrefs = [...strip(h).matchAll(/<a\s[^>]*href="([^"]*)"/g)].map(m => m[1]);
  check(hrefs.every(x => x && x !== '#'), `${f}: brak pustych href i „#”`);
  hrefs.forEach(x => allHrefs.add(x.split('#')[0]));
  check(!/aggregateRating|stripe|awin|loan|kredyt/i.test(vis), `${f}: brak ofert/afiliacji`);
  check(!/href="(tel:|sms:|https:\/\/wa\.me)/.test(h), `${f}: brak przycisków telefon/WhatsApp`);
  // kotwice
  for (const x of hrefs.filter(x => x.startsWith('#') || /^\/[^"]*#/.test(x))) {
    const [p, id] = x.startsWith('#') ? [f, x.slice(1)] : [x.split('#')[0] === '/' ? 'index.html' : x.split('#')[0].slice(1) + '.html', x.split('#')[1]];
    const t = fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p), 'utf8') : '';
    check(t.includes(`id="${id}"`), `${f}: kotwica ${x} ma cel`);
  }
}
// linki wewnętrzne prowadzą do istniejących stron
for (const x of allHrefs) {
  if (!x.startsWith('/')) continue;
  const file = x === '/' ? 'index.html' : x.slice(1) + '.html';
  const exists = fs.existsSync(path.join(ROOT, file)) || fs.existsSync(path.join(ROOT, x.slice(1)));
  check(exists, `link wewnętrzny ${x} istnieje`);
}
// robots.txt
check(/^Sitemap: https:\/\/licealodz\.pl\/sitemap\.xml$/m.test(robots), 'robots.txt: linia Sitemap');
for (const b of ['Googlebot', 'Bingbot', 'Applebot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended'])
  check(new RegExp(`User-agent: ${b}\\nAllow: /\\n`).test(robots), `robots.txt: Allow dla ${b}`);
check(!/^Disallow: ./m.test(robots), 'robots.txt: nic nie jest blokowane');
// llms.txt + _headers
const llms = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
check(llms.startsWith('# licealodz.pl') && /Stan prawny na: 2026-12-23/.test(llms), 'llms.txt: Markdown, data');
check(locs.every(l => llms.includes(l)), 'llms.txt: zawiera wszystkie adresy z sitemap');
check(/\/llms\.txt\n\s+X-Robots-Tag: noindex/.test(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8')), '_headers: noindex dla /llms.txt');
check(/Content-Security-Policy: default-src 'none'; script-src 'self'/.test(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8')), '_headers: CSP zachowane');
check(!fs.readdirSync(ROOT).some(f => /skill|audit|seomator/i.test(f)), 'brak plików skill/audit w repozytorium');
console.log(fail ? `\n${fail} TEST(Y) SEO NIEUDANE` : '\nTESTY SEO ZALICZONE');
process.exit(fail ? 1 : 0);

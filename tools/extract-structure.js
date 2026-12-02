/**
 * Cartographie la STRUCTURE de l'application (menus, pages, boutons, colonnes,
 * libellés de champs) sans jamais lire de données métier (RGPD).
 *
 *   npm run extract:structure
 *   npm run extract:structure -- --max-depth=3 --max-pages=80 --keep-titles
 *
 * Garanties :
 *  - aucun clic sur un bouton : navigation uniquement par URL (liens GET) ;
 *  - aucune ligne de tableau (tbody), aucune valeur de champ, aucune capture ;
 *  - listes déroulantes : seulement le NOMBRE d'options ;
 *  - titres/fil d'ariane des pages de détail (URL avec identifiant) masqués,
 *    sauf option --keep-titles ;
 *  - liens de suppression/déconnexion jamais suivis.
 *
 * Résultat : structure-output/app-structure.json et .md (à relire avant partage).
 */
const fs = require('fs');
const path = require('path');
const { firefox } = require('@playwright/test');
const { LoginPage } = require('../tests/common/pages/LoginPage');
const env = require('../tests/common/utils/env');

const args = Object.fromEntries(
    process.argv.slice(2).map(a => {
        const [k, v] = a.replace(/^--/, '').split('=');
        return [k, v ?? true];
    })
);
const MAX_DEPTH = Number(args['max-depth'] ?? 2);
const MAX_PAGES = Number(args['max-pages'] ?? 60);
const KEEP_TITLES = !!args['keep-titles'];
const OUT_DIR = path.join(__dirname, '..', 'structure-output');

const FORBIDDEN = /logout|logoff|deconnex|signout|delete|supprim|remove|destroy|purge/i;

/** /contrat/57/edit?x=1  ->  /contrat/{id}/edit?x */
function normalizeUrl(href, origin) {
    let u;
    try { u = new URL(href, origin); } catch { return null; }
    if (u.origin !== origin) return null;
    if (!/^https?:$/.test(u.protocol)) return null;
    const p = u.pathname
        .split('/')
        .map(s => (/^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) ? '{id}' : s))
        .join('/');
    const keys = [...u.searchParams.keys()].sort().join('&');
    return { pattern: p + (keys ? `?${keys}` : ''), href: u.href, hasId: p.includes('{id}') };
}

/** Exécuté dans le navigateur : ne lit que de la structure. */
function inspectPage() {
    const txt = el => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();
    const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const uniq = a => [...new Set(a.filter(Boolean))];

    // --- arbre de navigation (repli : imbrication ul/li si pas de data-test) ---
    const navRoots = [...document.querySelectorAll(
        'nav:not([aria-label="breadcrumb"]), aside, [role="navigation"], .sidebar, .navbar, #sidebar, #menu'
    )].filter(r => !r.closest('main'));
    const walk = ul => [...ul.children].filter(li => li.tagName === 'LI').map(li => {
        const own = li.querySelector(':scope > a, :scope > button, :scope > span, :scope > div > a');
        const sub = li.querySelector(':scope > ul, :scope > div > ul');
        return {
            label: txt(own),
            href: own?.getAttribute?.('href') || null,
            dataTest: own?.getAttribute?.('data-test') || li.getAttribute('data-test') || null,
            children: sub ? walk(sub) : [],
        };
    });
    const menu = navRoots.flatMap(r => [...r.querySelectorAll(':scope ul')]
        .filter(ul => !ul.parentElement.closest('ul'))
        .map(walk));
    const dataTestMenus = [...document.querySelectorAll('[data-test^="menu-item-"]')].map(el => ({
        dataTest: el.getAttribute('data-test'),
        label: txt(el),
        href: el.getAttribute('href'),
    }));

    // --- liens de navigation (hors lignes de tableau, hors menu) ---
    const inMenu = el => !!el.closest('nav, aside, [role="navigation"], .sidebar');
    const allLinks = [...document.querySelectorAll('a[href]')]
        .filter(a => !a.closest('tbody'))
        .map(a => ({ href: a.getAttribute('href'), inMenu: inMenu(a) }));
    // 1 lien d'exemple par motif dans les tableaux (pour atteindre les pages de détail)
    const rowLink = document.querySelector('tbody tr a[href]');
    if (rowLink) allLinks.push({ href: rowLink.getAttribute('href'), inMenu: false });
    const rowActions = uniq([...document.querySelectorAll('tbody tr:first-child a[title]')]
        .map(a => a.getAttribute('title')));

    // --- champs de formulaire : libellé + type, jamais la valeur ---
    const fields = uniq([...document.querySelectorAll('input, select, textarea')]
        .filter(el => el.type !== 'hidden')
        .map(el => {
            const label = txt(el.labels?.[0]) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
            if (!label) return null;
            const type = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : (el.type || 'text');
            const extra = el.tagName === 'SELECT' ? ` (${el.options.length} options)` : '';
            return `${label} [${type}${el.required ? ', requis' : ''}]${extra}`;
        }));

    return {
        h1: txt(document.querySelector('h1')),
        breadcrumb: [...document.querySelectorAll('nav[aria-label="breadcrumb"] .breadcrumb-item')].map(txt),
        buttons: uniq([...document.querySelectorAll('button, input[type=submit], input[type=button], .btn')]
            .filter(visible).filter(el => !el.closest('tbody'))
            .map(el => txt(el) || el.value || el.getAttribute('title'))),
        actionLinks: uniq([...document.querySelectorAll('main a.btn, .content a.btn, a.btn')]
            .filter(el => !el.closest('tbody') && !inMenu(el)).map(txt)),
        tableHeaders: uniq([...document.querySelectorAll('thead th')].map(txt)),
        rowActions,
        hasSearch: !!document.querySelector('input[placeholder*="echerche"], input[type=search]'),
        hasPagination: !!document.querySelector('.dataTables_paginate, .pagination'),
        tabs: uniq([...document.querySelectorAll('[role=tab], .nav-tabs a, .nav-tabs button')].map(txt)),
        fields,
        menu,
        dataTestMenus,
        allLinks,
    };
}

async function main() {
    const browser = await firefox.launch({ headless: true });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();

    console.log('Connexion...');
    await new LoginPage(page).login();
    await page.waitForLoadState('domcontentloaded');

    const origin = new URL(page.url()).origin;
    const start = normalizeUrl(page.url(), origin);

    const queue = [{ ...start, depth: 0, from: '(accueil)' }];
    const seen = new Set();
    const pages = [];
    const skipped = [];
    let menu = [];
    let dataTestMenus = [];

    while (queue.length && pages.length < MAX_PAGES) {
        const item = queue.shift();
        if (seen.has(item.pattern)) continue;
        seen.add(item.pattern);

        if (FORBIDDEN.test(item.href)) { skipped.push({ url: item.pattern, why: 'lien sensible' }); continue; }

        try {
            await page.goto(item.href, { waitUntil: 'domcontentloaded' });
            await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        } catch (e) {
            skipped.push({ url: item.pattern, why: `erreur de chargement : ${e.message.split('\n')[0]}` });
            continue;
        }

        const info = await page.evaluate(inspectPage);
        if (item.depth === 0) { menu = info.menu; dataTestMenus = info.dataTestMenus; }

        const mask = item.hasId && !KEEP_TITLES;
        pages.push({
            url: item.pattern,
            depth: item.depth,
            from: item.from,
            title: mask ? '[masqué : page de détail]' : info.h1,
            breadcrumb: mask ? info.breadcrumb.slice(0, -1).concat('[masqué]') : info.breadcrumb,
            buttons: info.buttons,
            actionLinks: info.actionLinks,
            tableHeaders: info.tableHeaders,
            rowActions: info.rowActions,
            search: info.hasSearch,
            pagination: info.hasPagination,
            tabs: info.tabs,
            formFields: info.fields,
        });
        console.log(`  [${pages.length}] ${item.pattern}`);

        // Menu + liens de la page : à profondeur 0 on suit le menu (depth 1),
        // ensuite uniquement les liens de contenu jusqu'à MAX_DEPTH.
        for (const l of info.allLinks) {
            const n = normalizeUrl(l.href, origin);
            if (!n || seen.has(n.pattern)) continue;
            const depth = l.inMenu ? 1 : item.depth + 1;
            if (depth > MAX_DEPTH) { skipped.push({ url: n.pattern, why: 'profondeur max' }); continue; }
            queue.push({ ...n, depth, from: item.pattern });
        }
    }
    for (const q of queue) {
        if (!seen.has(q.pattern)) skipped.push({ url: q.pattern, why: 'limite de pages atteinte' });
    }

    await browser.close();

    const result = {
        generatedAt: new Date().toISOString(),
        options: { maxDepth: MAX_DEPTH, maxPages: MAX_PAGES, keepTitles: KEEP_TITLES },
        menu, dataTestMenus, pages,
        notVisited: [...new Map(skipped.map(s => [s.url, s])).values()],
    };

    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, 'app-structure.json'), JSON.stringify(result, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'app-structure.md'), toMarkdown(result));

    console.log(`\n${pages.length} pages relevées, ${result.notVisited.length} non visitées.`);
    console.log(`Fichiers : ${OUT_DIR}`);
    console.log('À RELIRE avant partage : aucune donnée métier ne doit y figurer.');
}

function toMarkdown(r) {
    const L = [];
    const tree = (nodes, d = 0) => nodes.forEach(n => {
        L.push(`${'  '.repeat(d)}- ${n.label || '(sans libellé)'}${n.href ? ` -> \`${n.href}\`` : ''}${n.dataTest ? ` [${n.dataTest}]` : ''}`);
        tree(n.children || [], d + 1);
    });
    L.push('# Structure de l\'application', '', `Généré le ${r.generatedAt} (profondeur ${r.options.maxDepth}).`, '', '## Menus');
    r.menu.forEach(m => tree(m));
    if (r.dataTestMenus.length) {
        L.push('', '### Éléments `data-test` de menu');
        r.dataTestMenus.forEach(m => L.push(`- ${m.label} [${m.dataTest}]${m.href ? ` -> \`${m.href}\`` : ''}`));
    }
    L.push('', '## Pages');
    for (const p of r.pages) {
        L.push('', `### \`${p.url}\` (profondeur ${p.depth})`, `- Titre : ${p.title || '-'}`);
        if (p.breadcrumb.length) L.push(`- Fil d'ariane : ${p.breadcrumb.join(' > ')}`);
        if (p.buttons.length) L.push(`- Boutons : ${p.buttons.join(' | ')}`);
        if (p.actionLinks.length) L.push(`- Liens d'action : ${p.actionLinks.join(' | ')}`);
        if (p.tableHeaders.length) L.push(`- Colonnes : ${p.tableHeaders.join(' | ')}`);
        if (p.rowActions.length) L.push(`- Actions de ligne : ${p.rowActions.join(' | ')}`);
        if (p.tabs.length) L.push(`- Onglets : ${p.tabs.join(' | ')}`);
        if (p.search || p.pagination) L.push(`- Recherche : ${p.search ? 'oui' : 'non'} ; pagination : ${p.pagination ? 'oui' : 'non'}`);
        if (p.formFields.length) L.push('- Champs :', ...p.formFields.map(f => `  - ${f}`));
    }
    L.push('', '## Non visité');
    r.notVisited.forEach(s => L.push(`- \`${s.url}\` : ${s.why}`));
    return L.join('\n') + '\n';
}

main().catch(e => { console.error(e); process.exit(1); });

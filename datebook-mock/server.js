'use strict';

/**
 * Maquette DateBook : reproduit uniquement les écrans couverts par les tests E2E
 * (connexion en 2 temps, accueil, menu, liste / création / détail de contrat),
 * avec les mêmes libellés et attributs que l'application réelle.
 * Données en mémoire, réinitialisées à chaque démarrage. Aucune donnée réelle.
 */

const crypto = require('crypto');
const path = require('path');
const express = require('express');

const PORT = Number(process.env.PORT || 3000);
const USER = process.env.MOCK_USER || 'poc';
const PASSWORD = process.env.MOCK_PASSWORD;
if (!PASSWORD) throw new Error('MOCK_PASSWORD manquant : le définir dans .env (voir .env.example)');

// ---------------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------------

const OFFRES = ['Offre (Mariem)', 'Offre standard', 'Offre premium'];

const contrats = new Map();
let nextId = 1;

function addContrat(data, id = nextId) {
    const contrat = { id, ...data };
    contrats.set(id, contrat);
    nextId = Math.max(nextId, id + 1);
    return contrat;
}

function seed() {
    // Contrats de remplissage, pour que la pagination ait du sens.
    for (let i = 0; i < 11; i++) {
        addContrat({
            libelle: `Contrat démo ${i + 1}`,
            offre: OFFRES[i % OFFRES.length],
            dateDebut: '2026-01-01',
            dateFin: '2026-12-31',
            description: `Description démo ${i + 1}`,
            titreDocument: `Document démo ${i + 1}`,
            marche: `MARCHE-DEMO-${i + 1}`,
            intitule: `Intitulé démo ${i + 1}`,
            titulaire: `Titulaire démo ${i + 1}`,
        }, 46 + i);
    }
    // Contrat de référence attendu par le scénario « Consultation du détail d'un contrat ».
    addContrat({
        libelle: 'Contrat de référence test auto',
        offre: 'Offre (Mariem)',
        dateDebut: '2026-11-26',
        dateFin: '2027-11-26',
        description: 'Description test',
        titreDocument: 'Document test',
        marche: 'MARCHE001',
        intitule: 'Intitulé test',
        titulaire: 'Titulaire test',
    }, 57);
}
seed();

// ---------------------------------------------------------------------------
// Sessions (cookie + mémoire)
// ---------------------------------------------------------------------------

const sessions = new Map();

function getCookies(req) {
    const out = {};
    for (const part of (req.headers.cookie || '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
}

function getSession(req) {
    const sid = getCookies(req).sid;
    return sid ? sessions.get(sid) : undefined;
}

function requireAuth(req, res, next) {
    const session = getSession(req);
    if (!session) return res.redirect('/');
    req.session = session;
    next();
}

function takeFlash(session) {
    const flash = session.flash;
    delete session.flash;
    return flash;
}

// ---------------------------------------------------------------------------
// Rendu HTML
// ---------------------------------------------------------------------------

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function frDate(iso) {
    const [y, m, d] = String(iso).split('-');
    return `${d}/${m}/${y}`;
}

function periode(c) {
    return `Du ${frDate(c.dateDebut)} au ${frDate(c.dateFin)}`;
}

const MENU = [
    { label: 'Données commerciales', slug: 'donnees-commerciales', items: [
        { label: 'Contrat', slug: 'contrat', href: '/contrats' },
        { label: 'Offre', slug: 'offre', href: '#' },
        { label: 'Campagne', slug: 'campagne', href: '#' },
    ] },
    { label: 'Administration', slug: 'administration', items: [] },
    { label: 'Document', slug: 'document', items: [] },
];

function renderMenu() {
    return MENU.map((m) => `
      <li class="menu-group">
        <button type="button" class="menu-toggle" aria-expanded="false"
                data-test="menu-item-${m.slug}-level-0">${esc(m.label)}</button>
        <ul class="submenu" hidden>
          ${m.items.map((s) => `
            <li><a href="${s.href}" data-test="menu-item-${s.slug}-level-1">${esc(s.label)}</a></li>`).join('')}
        </ul>
      </li>`).join('');
}

function renderBreadcrumb(items) {
    if (!items || !items.length) return '';
    return `
    <nav aria-label="breadcrumb">
      <ol class="breadcrumb">
        ${items.map((i) => `<li class="breadcrumb-item">${esc(i)}</li>`).join('')}
      </ol>
    </nav>`;
}

function layout({ title, breadcrumb, flash, body, session }) {
    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>${esc(title)} - DateBook (maquette)</title>
  <link rel="stylesheet" href="/public/style.css">
</head>
<body>
  <header class="topbar">
    <span class="brand">DateBook <small>maquette POC</small></span>
    ${session ? `<span class="user">${esc(session.user)} · <a href="/logout">Déconnexion</a></span>` : ''}
  </header>
  <div class="shell">
    ${session ? `<aside class="sidebar"><ul class="menu">${renderMenu()}</ul></aside>` : ''}
    <main class="content">
      ${renderBreadcrumb(breadcrumb)}
      <h1 class="header-title">${esc(title)}</h1>
      ${flash ? `<div class="alert alert-success" role="alert">${esc(flash)}</div>` : ''}
      ${body}
    </main>
  </div>
  <script src="/public/app.js"></script>
</body>
</html>`;
}

function loginPage({ step, login = '', error }) {
    const field = step === 1
        ? `<label for="AUTHENTICATION.LOGIN">Identifiant</label>
           <input id="AUTHENTICATION.LOGIN" name="login" type="text" autocomplete="username" value="${esc(login)}">`
        : `<input type="hidden" name="login" value="${esc(login)}">
           <p>Identifiant : <strong>${esc(login)}</strong></p>
           <label for="AUTHENTICATION.PASSWORD">Mot de passe</label>
           <input id="AUTHENTICATION.PASSWORD" name="password" type="password" autocomplete="current-password">`;
    return layout({
        title: 'Connexion',
        body: `
      ${error ? `<div class="alert alert-danger" role="alert">${esc(error)}</div>` : ''}
      <form method="post" action="/login" class="card form">
        ${field}
        <button id="validateButton" type="submit" class="btn btn-primary">Valider</button>
      </form>`,
    });
}

function contratForm(values = {}, error) {
    const input = (id, label, type = 'text') => `
      <div class="field">
        <label for="${id}">${esc(label)}</label>
        <input id="${id}" name="${id}" type="${type}" value="${esc(values[id])}">
      </div>`;
    return `
      ${error ? `<div class="alert alert-danger" role="alert">${esc(error)}</div>` : ''}
      <form method="post" action="/contrats" class="card form">
        ${input('libelle', 'Libellé')}
        ${input('dateDebut', 'Date de début', 'date')}
        ${input('dateFin', 'Date de fin', 'date')}
        <div class="field">
          <label for="offre">Offre</label>
          <select id="offre" name="offre">
            <option value="">-- Choisir --</option>
            ${OFFRES.map((o) => `<option${values.offre === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="description">Description</label>
          <textarea id="description" name="description">${esc(values.description)}</textarea>
        </div>
        ${input('titreDocument', 'Titre du document')}
        ${input('marche', 'Marché n°')}
        ${input('intitule', 'Intitulé')}
        ${input('titulaire', 'Titulaire')}
        <div class="actions">
          <button type="submit" class="btn btn-primary">Sauvegarder</button>
          <a href="/contrats" class="btn">Annuler</a>
        </div>
      </form>`;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const app = express();
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false }));
app.use('/public', express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => res.json({ status: 'ok', contrats: contrats.size }));

app.get('/', (req, res) => {
    if (getSession(req)) return res.redirect('/accueil');
    res.send(loginPage({ step: 1 }));
});

app.post('/login', (req, res) => {
    const login = (req.body.login || '').trim();
    const { password } = req.body;
    if (!login) return res.send(loginPage({ step: 1, error: 'Identifiant obligatoire.' }));
    if (password === undefined) return res.send(loginPage({ step: 2, login }));
    if (login !== USER || password !== PASSWORD) {
        return res.status(401).send(loginPage({ step: 1, login, error: 'Identifiant ou mot de passe incorrect.' }));
    }
    const sid = crypto.randomUUID();
    sessions.set(sid, { user: login });
    res.setHeader('Set-Cookie', `sid=${sid}; Path=/; HttpOnly; SameSite=Lax`);
    res.redirect('/accueil');
});

app.get('/logout', (req, res) => {
    const sid = getCookies(req).sid;
    if (sid) sessions.delete(sid);
    res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
    res.redirect('/');
});

app.get('/accueil', requireAuth, (req, res) => {
    res.send(layout({
        title: 'Accueil',
        session: req.session,
        body: '<p class="card">Bienvenue sur la maquette DateBook. Utilisez le menu pour naviguer.</p>',
    }));
});

app.get('/contrats', requireAuth, (req, res) => {
    const rows = [...contrats.values()].sort((a, b) => b.id - a.id).map((c) => `
        <tr>
          <td>${c.id}</td>
          <td>${esc(c.offre)}</td>
          <td>${esc(c.libelle)}</td>
          <td>${esc(periode(c))}</td>
          <td><a href="/contrats/${c.id}" class="icon" title="Voir le détail du contrat"
                 aria-label="Voir le détail du contrat"><span aria-hidden="true">&#128065;</span></a></td>
        </tr>`).join('');

    res.send(layout({
        title: 'Liste des contrats',
        session: req.session,
        breadcrumb: ['Données commerciales', 'Contrat'],
        flash: takeFlash(req.session),
        body: `
      <div class="toolbar"><a href="/contrats/nouveau" class="btn btn-primary">Nouveau contrat</a></div>
      <div class="dataTables_wrapper card" data-table>
        <div class="dt-top">
          <div class="dataTables_length">
            <label>Afficher
              <select data-page-size><option>10</option><option>25</option><option>50</option></select>
              éléments</label>
          </div>
          <input type="search" placeholder="Rechercher..." data-search>
        </div>
        <table class="table">
          <thead><tr><th>#</th><th>Offre</th><th>Libellé</th><th>Période d'activation</th><th>Actions</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="dt-bottom">
          <div class="dataTables_info" data-info></div>
          <div class="dataTables_paginate" data-paginate></div>
        </div>
      </div>`,
    }));
});

app.get('/contrats/nouveau', requireAuth, (req, res) => {
    res.send(layout({
        title: 'Nouveau contrat',
        session: req.session,
        breadcrumb: ['Données commerciales', 'Contrat', 'Nouveau contrat'],
        body: contratForm(),
    }));
});

app.post('/contrats', requireAuth, (req, res) => {
    const fields = ['libelle', 'dateDebut', 'dateFin', 'offre', 'description',
        'titreDocument', 'marche', 'intitule', 'titulaire'];
    const values = Object.fromEntries(fields.map((f) => [f, String(req.body[f] || '').trim()]));

    let error;
    if (!values.libelle || !values.dateDebut || !values.dateFin || !values.offre) {
        error = 'Les champs Libellé, Date de début, Date de fin et Offre sont obligatoires.';
    } else if (values.dateFin < values.dateDebut) {
        error = 'La date de fin doit être postérieure à la date de début.';
    }
    if (error) {
        return res.status(422).send(layout({
            title: 'Nouveau contrat',
            session: req.session,
            breadcrumb: ['Données commerciales', 'Contrat', 'Nouveau contrat'],
            body: contratForm(values, error),
        }));
    }

    const contrat = addContrat(values);
    req.session.flash = `Le contrat "${contrat.libelle}" a été créé avec succès !`;
    res.redirect('/contrats');
});

app.get('/contrats/:id', requireAuth, (req, res) => {
    const c = contrats.get(Number(req.params.id));
    if (!c) return res.status(404).send(layout({ title: 'Contrat introuvable', session: req.session, body: '' }));

    const info = (label, value) => `
        <div class="row mb-1 mb-md-0">
          <div class="col-label">${esc(label)}</div>
          <div class="col-value">${esc(value)}</div>
        </div>`;

    res.send(layout({
        title: `Détail du contrat ${c.libelle}`,
        session: req.session,
        breadcrumb: ['Données commerciales', 'Contrat', `Contrat #${c.id}`],
        body: `
      <div class="toolbar">
        <a href="#" class="btn btn-primary">Créer une campagne</a>
        <a href="#" class="btn">Modifier le contrat</a>
      </div>
      <div class="card">
        ${info('Libellé', c.libelle)}
        ${info('Offre', c.offre)}
        ${info('Description', c.description)}
        ${info('Marché n° / Accord Cadre n°', c.marche)}
        ${info('Intitulé', c.intitule)}
        ${info('Titulaire', c.titulaire)}
        ${info('Titre du document', c.titreDocument)}
        ${info("Période d'activation", periode(c))}
      </div>`,
    }));
});

app.listen(PORT, () => {
    console.log(`Maquette DateBook sur http://localhost:${PORT} (utilisateur : ${USER})`);
});

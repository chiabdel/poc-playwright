'use strict';

// Menu latéral : un clic sur une entrée de niveau 0 déplie / replie ses sous-menus.
document.querySelectorAll('.menu-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
        const submenu = btn.nextElementSibling;
        const open = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!open));
        submenu.hidden = open;
    });
});

// Tableau façon DataTables : recherche, nombre d'éléments par page, pagination.
document.querySelectorAll('[data-table]').forEach((wrapper) => {
    const rows = [...wrapper.querySelectorAll('tbody tr')];
    const search = wrapper.querySelector('[data-search]');
    const pageSize = wrapper.querySelector('[data-page-size]');
    const info = wrapper.querySelector('[data-info]');
    const paginate = wrapper.querySelector('[data-paginate]');
    let page = 1;

    function render() {
        const term = search.value.trim().toLowerCase();
        const size = Number(pageSize.value);
        const matching = rows.filter((r) => r.textContent.toLowerCase().includes(term));
        const pages = Math.max(1, Math.ceil(matching.length / size));
        page = Math.min(page, pages);
        const start = (page - 1) * size;

        rows.forEach((r) => { r.hidden = true; });
        matching.slice(start, start + size).forEach((r) => { r.hidden = false; });

        info.textContent = matching.length
            ? `Éléments ${start + 1} à ${Math.min(start + size, matching.length)} sur ${matching.length}`
            : 'Aucun élément à afficher';

        paginate.innerHTML = '';
        const addButton = (label, target, disabled, current) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.disabled = disabled;
            if (current) b.className = 'current';
            b.addEventListener('click', () => { page = target; render(); });
            paginate.appendChild(b);
        };
        addButton('Précédent', page - 1, page === 1);
        for (let p = 1; p <= pages; p++) addButton(String(p), p, false, p === page);
        addButton('Suivant', page + 1, page === pages);
    }

    search.addEventListener('input', () => { page = 1; render(); });
    pageSize.addEventListener('change', () => { page = 1; render(); });
    render();
});

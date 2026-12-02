const { expect } = require('@playwright/test');
const { resolveToken } = require('../utils/dates');

class BasePage {

    constructor(page) {
        this.page = page;

        //Titre de la page 

        this.pageTitle =
        page.getByRole('heading', {
            level: 1
        }); 

        //Menus : 

        this.menus = {
            'Données commerciales':
                '[data-test="menu-item-donnees-commerciales-level-0"]',

            'Administration':
                '[data-test="menu-item-administration-level-0"]',

            'Document':
                '[data-test="menu-item-document-level-0"]'
        };

        //Sous-menus : 

        this.sousMenus = {
            'Contrat':
                '[data-test="menu-item-contrat-level-1"]',

            'Offre':
                '[data-test="menu-item-offre-level-1"]',

            'Campagne':
                '[data-test="menu-item-campagne-level-1"]'
        };
        

        //Fil d'ariane : 

        this.breadcrumbItems =
        page.locator(
            'nav[aria-label="breadcrumb"] .breadcrumb-item'
        );

        //Barre de recherche:

        this.searchField = page.getByPlaceholder('Rechercher...');

         // Pagination:

        this.pagination =
            page.locator('.dataTables_paginate');

        this.paginationInfo =
            page.locator('.dataTables_info');

        this.pageSizeSelector =
            page.locator('.dataTables_length');

        // Message de succès (bandeau d'alerte)
        this.successMessage = page.locator('.alert-success');
    }

    /**
     * Remplit un formulaire à partir de { libellé du champ: valeur }.
     * Gère input/textarea et select (par libellé) + jetons de date.
     */
    async fillForm(data) {
        for (const [champ, valeur] of Object.entries(data)) {
            const finalValue = resolveToken(valeur);
            const field = this.page.getByLabel(champ);

            const tagName = await field.evaluate(
                el => el.tagName.toLowerCase()
            );

            if (tagName === 'select') {
                await field.selectOption({ label: finalValue });
            } else {
                await field.fill(finalValue);
            }
        }
    }

    async verifySuccessMessage(message) {
        await expect(this.successMessage).toBeVisible();
        await expect(this.successMessage).toContainText(message);
    }

    async navigateTo(url) {
        await this.page.goto(url);
    }

    async clickButton(buttonName) {
        await this.page.getByRole('button', {
            name: buttonName
        }).click();
    }

    async clickLink(linkName) {

    const linkByName = this.page.getByRole('link', {
        name: linkName
    });

    if (await linkByName.count() > 0) {
        await linkByName.first().click();
        return;
    }
    console.log(
        'Nombre de liens trouvés :',
        await linkByName.count()
    );
    await this.page
        .locator(`a[title="${linkName}"]`)
        .click();
}

   async clickMenu(menuName) {

    const locator = this.menus[menuName];

    if (!locator) {
        throw new Error(
            `Menu non configuré : ${menuName}`
        );
    }

    await this.page
        .locator(locator)
        .click();
}

async clickSousMenu(sousMenuName) {

    const locator =
        this.sousMenus[sousMenuName];

    if (!locator) {
        throw new Error(
            `Sous-menu non configuré : ${sousMenuName}`
        );
    }

    const sousMenu =
        this.page.locator(locator);

    await expect(sousMenu)
        .toBeVisible();

    await sousMenu.click();
    }


    async fillField(locator, value) {
        await locator.fill(value);
    }

    async fillFieldByLabel(label, value) {
        await this.page
            .getByLabel(label)
            .fill(value);
    }

    async selectOption(label, value) {
        await this.page
            .getByLabel(label)
            .selectOption(value);
    }

    async checkCheckbox(label) {
        await this.page
            .getByLabel(label)
            .check();
    }

    async uncheckCheckbox(label) {
        await this.page
            .getByLabel(label)
            .uncheck();
    }

    async waitForElement(locator) {
        await locator.waitFor({
            state: 'visible'
        });
    }

    async verifyText(locator, expectedText) {
        await expect(locator)
            .toContainText(expectedText);
    }

    async verifyPageContainsText(text) {
        await expect(
            this.page.getByText(text)
        ).toBeVisible();
    }

    async verifyUrlContains(text) {
        await expect(this.page)
            .toHaveURL(new RegExp(text));
    }

    /**
 * Vérifie le titre de la page
 */
async verifyPageTitle(expectedTitle) {

    await this.pageTitle.waitFor({
        state: 'visible',
        timeout: 10000
    });

    const actualTitle =
        (await this.pageTitle.textContent())
            ?.trim();

    console.log(
        'Titre attendu :',
        expectedTitle
    );

    console.log(
        'Titre trouvé :',
        actualTitle
    );

    expect(actualTitle)
        .toContain(expectedTitle);

    console.log(
        '✅ Titre de la page conforme'
    );
}

async search(text) {
    console.log("TEXT =", text);
    console.log("TYPE =", typeof text);

    await this.searchField.clear();
    await this.searchField.fill(String(text));

    await expect(this.searchField).toHaveValue(String(text));
}

/**
 * Vérifie le contenu du fil d'ariane
 */
async verifyBreadcrumb(expectedItems) {

    const actualItems =
        await this.breadcrumbItems
            .allTextContents();

    const cleanedItems =
        actualItems.map(
            item => item.trim()
        );

    console.log(
        'Fil d\'ariane attendu :',
        expectedItems
    );

    console.log(
        'Fil d\'ariane trouvé :',
        cleanedItems
    );

    expect(cleanedItems)
        .toEqual(expectedItems);

    console.log(
        '✅ Fil d\'ariane conforme'
    );
}

async verifyInformation(label, value) {

    const row = this.page
        .locator('.row.mb-1.mb-md-0')
        .filter({
            has: this.page.getByText(
                label,
                { exact: true }
            )
        });

    await expect(row)
        .toContainText(value);
}

async verifyInformations(rows) {

    for (const row of rows) {

        await this.verifyInformation(
            row.Champ,
            row.Valeur
        );
    }
}
async verifyButtons(buttons) {
    for (const buttonName of buttons) {

        const locator = this.page
            .getByRole('button', {
                name: buttonName,
                exact: true
            })
            .or(
                this.page.getByRole('link', {
                    name: buttonName,
                    exact: true
                })
            );

        await expect(locator).toBeVisible();
    }
}

async verifyTexts(values) {

    for (const value of values) {

        await expect(
            this.page.getByText(
                value,
                { exact: false }
            )
        ).toBeVisible();
    }
}

/**
 * Vérifie la présence du champ de recherche
 */
async verifySearchFieldDisplayed() {

    console.log(
        'Attente du chargement du tableau...'
    );

    await expect(
        this.page.locator('table')
    ).toBeVisible({
        timeout: 10000
    });

    console.log(
        'Attente du champ de recherche...'
    );

    await expect(
        this.searchField
    ).toBeVisible({
        timeout: 10000
    });

    console.log(
        '✅ Champ de recherche affiché'
    );
}


    /**
     * Vérifie les entêtes de tableau
     */
    async verifyTableHeaders(expectedHeaders) {

        for (const header of expectedHeaders) {

            console.log(
                `Colonne attendue : ${header}`
            );

            await expect(
                this.page.locator('thead th')
                    .filter({ hasText: header })
            ).toBeVisible();

            console.log(
                `✅ Colonne trouvée : ${header}`
            );
        }
    }

        /**
         * Vérifie l'affichage de la barre de pagination
         *
         * Eléments vérifiés :
         * - Informations de pagination
         *   Exemple : "Éléments 1 à 10 sur 34"
         *
         * - Navigation de pagination
         *   Exemple :
         *      Précédent | 1 | 2 | 3 | 4 | Suivant
         *
         * - Sélecteur du nombre d'éléments
         *   Exemple :
         *      Afficher 10 éléments
         */
       async verifyPaginationDisplayed() {

       await expect(
                this.paginationInfo
            ).toBeVisible();

         await expect(
                this.pagination
            ).toBeVisible();

        await expect(
                this.pageSizeSelector
            ).toBeVisible();

        const paginationText =
        await this.paginationInfo.textContent();

      console.log(
    'Pagination trouvée :',
    paginationText
);

        }
}

module.exports = { BasePage };
const { BasePage } = require('./BasePage');
const { expect } = require('@playwright/test');
const env = require('../utils/env');

class LoginPage extends BasePage {

    constructor(page) {
        super(page);

        this.usernameField = page.locator('#AUTHENTICATION\\.LOGIN');
        this.passwordField = page.locator('#AUTHENTICATION\\.PASSWORD');
        this.validateButton = page.locator('#validateButton');
        this.pageTitle = page.locator('h1.header-title');
    }

    async open() {
        await this.navigateTo(env.appUrl);
    }

    /**
     * Connexion en 2 temps (identifiant puis mot de passe).
     * Sans argument : utilise les identifiants du .env.
     */
    async login(username = env.user, password = env.password) {
        await this.open();

        await this.fillField(this.usernameField, username);
        await this.validateButton.click();

        await this.fillField(this.passwordField, password);
        await this.validateButton.click();

        await this.handleSecurityPromptIfPresent();
    }

    async handleSecurityPromptIfPresent() {
        const notNowButton = this.page.getByRole('link', { name: /not now/i });

        try {
            await notNowButton.waitFor({ state: 'visible', timeout: 3000 });
            await notNowButton.click();
        } catch {
            // page de sécurité absente
        }
    }

    async verifyPageTitle(expectedTitle) {
        await expect(this.pageTitle).toContainText(expectedTitle);
    }
}

module.exports = { LoginPage };

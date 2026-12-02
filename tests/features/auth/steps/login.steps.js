const { Given, When } = require('../../../common/fixtures');

Given('je suis sur la page de connexion', async ({ loginPage }) => {
    await loginPage.open();
});

When("je me connecte à l'application", async ({ loginPage }) => {
    await loginPage.login();
});

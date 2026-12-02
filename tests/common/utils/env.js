require('dotenv').config();

/**
 * Lit une variable d'environnement obligatoire.
 * Échoue avec un message clair si elle est absente (.env non renseigné).
 */
function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(
            `Variable d'environnement manquante : ${name} (voir .env.example)`
        );
    }
    return value;
}

module.exports = {
    requireEnv,
    get appUrl() { return requireEnv('DATEBOOK_URL'); },
    get user() { return requireEnv('DATEBOOK_USER'); },
    get password() { return requireEnv('DATEBOOK_PASSWORD'); },
};

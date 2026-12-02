function toIsoDate(date) {
    return date.toISOString().split('T')[0];
}

/**
 * Résout les jetons dynamiques utilisables dans les features :
 *   ${today}            -> date du jour (YYYY-MM-DD)
 *   ${todayPlusOneYear} -> date du jour + 1 an
 * Toute autre valeur est retournée telle quelle.
 */
function resolveToken(value) {
    if (value === '${today}') {
        return toIsoDate(new Date());
    }
    if (value === '${todayPlusOneYear}') {
        const d = new Date();
        d.setFullYear(d.getFullYear() + 1);
        return toIsoDate(d);
    }
    return value;
}

module.exports = { resolveToken, toIsoDate };

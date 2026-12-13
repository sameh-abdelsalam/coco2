/** The platform's own site (the intro site), from the dashboard address (dashboard.<BASE_DOMAIN>). */
export const platformSite = () => location.hostname.replace(/^dashboard\./, '');

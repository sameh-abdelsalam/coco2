/** The platform's own site (the intro site), from the dashboard address (dashboard.<BASE_DOMAIN>). */
export const platformSite = () => location.hostname.replace(/^dashboard\./, '');

/** The platform's own WhatsApp number, the same as on the intro site (`apps/landing-site/src/content.ts`). */
export const PLATFORM_WHATSAPP = '01035036657';

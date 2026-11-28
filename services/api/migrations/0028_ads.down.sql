ALTER TABLE storefront_carts DROP COLUMN IF EXISTS user_agent;
ALTER TABLE storefront_carts DROP COLUMN IF EXISTS client_ip;
DROP TABLE IF EXISTS ad_spend;
DROP TABLE IF EXISTS ad_links;
DROP TABLE IF EXISTS ad_link_codes;
DROP TABLE IF EXISTS ad_signals;
DROP TABLE IF EXISTS ad_events;

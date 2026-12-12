-- A child row could name another store's parent. Row security checks the child's own
-- tenant_id, but a foreign key check is not subject to it: a ledger line of store A could
-- point at store B's order (its id known from a leaked link), and deleting B's order would
-- cascade into A's rows. Every tenant-owned reference now also carries the tenant, so the
-- parent must belong to the same store. NOT VALID: new and changed rows are checked at
-- once, rows already there are not scanned, so this cannot fail on old data; validate each
-- constraint once an audit shows no cross-store reference exists. The plain references stay
-- (they carry the delete behaviour the code was built on; these mirror it).
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_tenant_id ON products (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_tenant_id ON customers (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_tenant_id ON orders (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_return_cases_tenant_id ON return_cases (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variants_tenant_id ON product_variants (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_tenant_id ON users (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_webhook_endpoints_tenant_id ON webhook_endpoints (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_carrier_shipments_tenant_id ON carrier_shipments (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_channels_tenant_id ON meta_channels (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_conversations_tenant_id ON conversations (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_tenant_id ON messages (tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_meta_channel_routes_tenant_id ON meta_channel_routes (tenant_id, external_id);

ALTER TABLE product_variants ADD CONSTRAINT fk_product_variants_product_id_tenant
    FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE orders ADD CONSTRAINT fk_orders_customer_id_tenant
    FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id) NOT VALID;
ALTER TABLE order_items ADD CONSTRAINT fk_order_items_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE order_items ADD CONSTRAINT fk_order_items_variant_id_tenant
    FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants (tenant_id, id) ON DELETE SET NULL (variant_id) NOT VALID;
ALTER TABLE order_money_ledger ADD CONSTRAINT fk_order_money_ledger_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE order_history ADD CONSTRAINT fk_order_history_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE incoming_transfers ADD CONSTRAINT fk_incoming_transfers_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (order_id) NOT VALID;
ALTER TABLE collections ADD CONSTRAINT fk_collections_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (order_id) NOT VALID;
ALTER TABLE return_cases ADD CONSTRAINT fk_return_cases_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (order_id) NOT VALID;
ALTER TABLE return_cases ADD CONSTRAINT fk_return_cases_exchange_order_id_tenant
    FOREIGN KEY (tenant_id, exchange_order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (exchange_order_id) NOT VALID;
ALTER TABLE return_items ADD CONSTRAINT fk_return_items_return_case_id_tenant
    FOREIGN KEY (tenant_id, return_case_id) REFERENCES return_cases (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE damaged_items ADD CONSTRAINT fk_damaged_items_return_id_tenant
    FOREIGN KEY (tenant_id, return_id) REFERENCES return_cases (tenant_id, id) ON DELETE SET NULL (return_id) NOT VALID;
ALTER TABLE whatsapp_outbox ADD CONSTRAINT fk_whatsapp_outbox_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE SET NULL (order_id) NOT VALID;
ALTER TABLE manager_totp ADD CONSTRAINT fk_manager_totp_user_id_tenant
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE pay_devices ADD CONSTRAINT fk_pay_devices_user_id_tenant
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE pay_links ADD CONSTRAINT fk_pay_links_order_id_tenant
    FOREIGN KEY (tenant_id, order_id) REFERENCES orders (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE team_activity ADD CONSTRAINT fk_team_activity_user_id_tenant
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE SET NULL (user_id) NOT VALID;
ALTER TABLE webhook_deliveries ADD CONSTRAINT fk_webhook_deliveries_endpoint_id_tenant
    FOREIGN KEY (tenant_id, endpoint_id) REFERENCES webhook_endpoints (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE cod_receivables ADD CONSTRAINT fk_cod_receivables_shipment_id_tenant
    FOREIGN KEY (tenant_id, shipment_id) REFERENCES carrier_shipments (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE conversations ADD CONSTRAINT fk_conversations_channel_id_tenant
    FOREIGN KEY (tenant_id, channel_id) REFERENCES meta_channels (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE messages ADD CONSTRAINT fk_messages_conversation_id_tenant
    FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE messages ADD CONSTRAINT fk_messages_channel_id_tenant
    FOREIGN KEY (tenant_id, channel_id) REFERENCES meta_channels (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE meta_outbox ADD CONSTRAINT fk_meta_outbox_message_id_tenant
    FOREIGN KEY (tenant_id, message_id) REFERENCES messages (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE meta_comment_answers ADD CONSTRAINT fk_meta_comment_answers_channel_id_tenant
    FOREIGN KEY (tenant_id, channel_id) REFERENCES meta_channels (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE meta_comment_post_rules ADD CONSTRAINT fk_meta_comment_post_rules_channel_id_tenant
    FOREIGN KEY (tenant_id, channel_id) REFERENCES meta_channels (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE wa_contacts ADD CONSTRAINT fk_wa_contacts_channel_id_tenant
    FOREIGN KEY (tenant_id, channel_id) REFERENCES meta_channels (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE meta_channels ADD CONSTRAINT fk_meta_channels_external_id_tenant
    FOREIGN KEY (tenant_id, external_id) REFERENCES meta_channel_routes (tenant_id, external_id)
    ON DELETE CASCADE NOT VALID;

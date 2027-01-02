package metachannels

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
)

// saveAppData files the coexistence webhooks that are not messages (docs/15): names saved on the
// merchant's WhatsApp Business app, and a number that left CoCo.
func saveAppData(ctx context.Context, pool *pgxpool.Pool, body []byte) error {
	contacts, removed, err := parseAppData(body)
	if err != nil {
		return err
	}
	var errs []error
	for _, c := range contacts {
		errs = append(errs, saveAppContact(ctx, pool, c))
	}
	for _, waba := range removed {
		errs = append(errs, markWabaRemoved(ctx, pool, waba))
	}
	return errors.Join(errs...)
}

// saveAppContact keeps the name for chats created later and renames the chat that already exists.
func saveAppContact(ctx context.Context, pool *pgxpool.Pool, c appContact) error {
	var tid uuid.UUID
	err := pool.QueryRow(ctx, `SELECT tenant_id FROM meta_channel_routes WHERE external_id = $1`, c.channelExternalID).Scan(&tid)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		var channelID uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT id FROM meta_channels WHERE external_id = $1`, c.channelExternalID).Scan(&channelID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		if c.remove || c.name == "" {
			_, err := tx.Exec(ctx, `DELETE FROM wa_contacts WHERE channel_id = $1 AND phone = $2`, channelID, c.phone)
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO wa_contacts (tenant_id, channel_id, phone, name) VALUES ($1, $2, $3, $4)
			ON CONFLICT (channel_id, phone) DO UPDATE SET name = EXCLUDED.name`, tid, channelID, c.phone, c.name); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE conversations SET contact_name = $3 WHERE channel_id = $1 AND contact_external_id = $2`, channelID, c.phone, c.name)
		return err
	})
}

// markWabaRemoved: the merchant disconnected the number from the app, or Meta did (the phone was
// off about 14 days). Its numbers wait for a reconnect and the store is told once.
func markWabaRemoved(ctx context.Context, pool *pgxpool.Pool, waba string) error {
	rows, err := pool.Query(ctx, `SELECT DISTINCT tenant_id FROM meta_channel_routes WHERE waba_id = $1`, waba)
	if err != nil {
		return err
	}
	tids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	for _, tid := range tids {
		err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			tag, err := tx.Exec(ctx, `UPDATE meta_channels SET status = 'needs_reconnect' WHERE tenant_id = $2 AND kind = 'whatsapp' AND waba_id = $1 AND waba_id <> '' AND status <> 'needs_reconnect'`, waba, tid)
			if err != nil || tag.RowsAffected() == 0 {
				return err
			}
			if err := events.Notify(ctx, tx, tid, "meta.changed", nil); err != nil {
				return err
			}
			return notify.AddInTx(ctx, tx, tid, notify.KindChannel, "انفصل رقم واتساب عن المنصة",
				"فُصل الرقم من تطبيق واتساب للأعمال أو توقّف الهاتف عن الاتصال مدة طويلة؛ أعد ربطه من «رقم واتساب» لتعود الرسائل.", "/settings/whatsapp", "")
		})
		if err != nil {
			return err
		}
	}
	return nil
}

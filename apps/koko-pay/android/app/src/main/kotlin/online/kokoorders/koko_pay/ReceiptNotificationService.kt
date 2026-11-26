package online.kokoorders.koko_pay

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Lets the merchant give koko Pay "notification access" (Settings > notification access), so receipts
 * that arrive as app notifications (InstaPay, bank apps) or SMS notifications can be read.
 * Reading and sending them to the API is the next phase (P4 in
 * plans/handoffs/PLAN_koko_pay_app_2026-11-26.md); until then nothing is read or kept.
 */
class ReceiptNotificationService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        // P4: read title and text of notifications from the chosen apps only.
    }
}

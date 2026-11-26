package online.kokoorders.koko_pay

import android.app.Notification
import android.content.Context
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reads receipts that arrive as app notifications (InstaPay, bank apps), with the merchant's
 * "notification access". Only the apps the merchant chose are read: their title and text go to the
 * same queue as SMS (Inbox), and the reader treats them like a message from that app. For every other
 * app only its name is remembered (never the text), so the merchant can pick it in the app list.
 * The SMS app is skipped: its messages are already read by SmsReceiver.
 */
class ReceiptNotificationService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val n = sbn ?: return
        val pkg = n.packageName ?: return
        if (pkg == packageName || n.isOngoing) return
        if (pkg == Telephony.Sms.getDefaultSmsPackage(this)) return
        val label = appLabel(this, pkg)
        NotificationApps.seen(this, pkg, label)
        if (!NotificationApps.isChosen(this, pkg)) return
        val extras = n.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
        if (text.isBlank() || text.none { it.isDigit() }) return // a receipt always carries numbers
        Inbox.add(this, label, if (title.isBlank()) text else "$title $text", n.postTime, -1, "notification")
        KokoService.drain(this)
    }

    private fun appLabel(context: Context, pkg: String): String = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        pkg
    }
}

/** The apps seen posting notifications (names only) and the ones the merchant chose to read. */
object NotificationApps {
    private const val PREFS = "koko_notification_apps"

    @Synchronized
    fun seen(context: Context, pkg: String, label: String) {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = JSONArray(p.getString("seen", "[]"))
        val keep = JSONArray().put(JSONObject().put("package", pkg).put("label", label).put("at", System.currentTimeMillis()))
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            if (o.optString("package") != pkg && keep.length() < 60) keep.put(o)
        }
        p.edit().putString("seen", keep.toString()).apply()
    }

    fun seenList(context: Context): List<Map<String, Any?>> {
        val arr = JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("seen", "[]"))
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            mapOf("package" to o.optString("package"), "label" to o.optString("label"), "chosen" to isChosen(context, o.optString("package")))
        }
    }

    fun isChosen(context: Context, pkg: String) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("chosen", emptySet())!!.contains(pkg)

    fun choose(context: Context, packages: List<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("chosen", packages.toSet()).apply()
    }
}

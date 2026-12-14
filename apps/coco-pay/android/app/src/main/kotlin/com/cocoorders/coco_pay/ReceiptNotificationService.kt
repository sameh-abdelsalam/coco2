package com.cocoorders.coco_pay

import android.app.Notification
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import java.io.ByteArrayOutputStream

/**
 * Reads receipts that arrive as app notifications (InstaPay, bank apps), with the merchant's
 * "notification access". Only the apps the merchant chose are read: their title and text go to the
 * same queue as SMS (Inbox), and the reader treats them like a message from that app. Nothing is
 * kept from any other app.
 * The SMS app is skipped: its messages are already read by SmsReceiver.
 */
class ReceiptNotificationService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val n = sbn ?: return
        val pkg = n.packageName ?: return
        if (pkg == packageName || n.isOngoing) return
        if (pkg == Telephony.Sms.getDefaultSmsPackage(this)) return
        if (!NotificationApps.isChosen(this, pkg) || !CocoService.wanted(this)) return
        val label = appLabel(this, pkg)
        val extras = n.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        // Some bank apps put the receipt in the inbox lines, not in the big text.
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.joinToString(" ") { it.toString() } ?: ""
        val text = ((extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: "")
            .ifBlank { lines }
        if (text.isBlank() || text.none { it.isDigit() }) return // a receipt always carries numbers
        Inbox.add(this, label, if (title.isBlank()) text else "$title $text", n.postTime, -1, "notification")
        CocoService.drain(this)
    }

    private fun appLabel(context: Context, pkg: String): String = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        pkg
    }
}

/** The apps on the phone and the ones the merchant chose to read. */
object NotificationApps {
    private const val PREFS = "coco_notification_apps"

    /**
     * Every app the merchant can open on this phone (owner, 2026-12-04), with its icon, the chosen
     * ones first. This app and the SMS app are left out (SMS is read by SmsReceiver).
     */
    fun installedList(context: Context): List<Map<String, Any?>> {
        val pm = context.packageManager
        val sms = Telephony.Sms.getDefaultSmsPackage(context)
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return pm.queryIntentActivities(launcher, 0)
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .filter { it.packageName != context.packageName && it.packageName != sms }
            .map { info -> Triple(info.packageName, pm.getApplicationLabel(info).toString(), info) }
            .sortedWith(compareBy({ !isChosen(context, it.first) }, { it.second }))
            .map { (pkg, label, info) -> mapOf("package" to pkg, "label" to label, "chosen" to isChosen(context, pkg), "icon" to iconPng(pm.getApplicationIcon(info))) }
    }

    /** An app icon as a small PNG (96 px) for the list. */
    private fun iconPng(d: Drawable): ByteArray {
        val size = 96
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        d.setBounds(0, 0, size, size)
        d.draw(Canvas(bmp))
        return ByteArrayOutputStream().also { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    /** The names of the chosen apps (the names their notifications are read under), no icons. */
    fun chosenLabels(context: Context): List<String> {
        val pm = context.packageManager
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("chosen", emptySet())!!.mapNotNull { pkg ->
            try { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() } catch (_: Exception) { null }
        }
    }

    fun isChosen(context: Context, pkg: String) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("chosen", emptySet())!!.contains(pkg)

    fun choose(context: Context, packages: List<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("chosen", packages.toSet()).apply()
    }
}

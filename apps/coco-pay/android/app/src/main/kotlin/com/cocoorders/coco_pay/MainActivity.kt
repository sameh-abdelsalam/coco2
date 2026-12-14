package com.cocoorders.coco_pay

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * The phone side of CoCo Pay (channel "coco/device"): the SIM cards of the phone and the senders in
 * the SMS inbox. Permissions are asked from Dart (permission_handler) before these are called; a
 * missing permission answers an empty list.
 */
class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "coco/device").setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "sims" -> result.success(sims())
                    "smsSenders" -> result.success(smsSenders())
                    "smsFrom" -> result.success(smsFrom(call.argument<List<String>>("senders") ?: emptyList(), call.argument<Int>("limit") ?: 30))
                    "notificationAccess" -> result.success(notificationAccess())
                    "startService" -> { CocoService.start(this); result.success(null) }
                    "kick" -> { CocoService.drain(this); result.success(null) }
                    "notificationApps" -> result.success(NotificationApps.installedList(this))
                    "chosenAppLabels" -> result.success(NotificationApps.chosenLabels(this))
                    "chooseNotificationApps" -> { NotificationApps.choose(this, call.argument<List<String>>("packages") ?: emptyList()); result.success(null) }
                    "setSenders" -> { SmsSenders.choose(this, call.argument<List<String>>("senders") ?: emptyList()); result.success(null) }
                    "stopService" -> { CocoService.stop(this); result.success(null) }
                    "deviceName" -> result.success("${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}")
                    "openNotificationAccess" -> { startActivity(android.content.Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); result.success(null) }
                    else -> result.notImplemented()
                }
            } catch (e: Exception) {
                result.error("device", e.message, null)
            }
        }
    }

    private fun granted(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    /** Active SIM cards: slot, carrier and the number when the SIM stores it (often empty in Egypt). */
    private fun sims(): List<Map<String, Any?>> {
        if (!granted(Manifest.permission.READ_PHONE_STATE)) return emptyList()
        val sm = getSystemService(SubscriptionManager::class.java) ?: return emptyList()
        val list = sm.activeSubscriptionInfoList ?: return emptyList()
        return list.map { info ->
            val number = try {
                if (Build.VERSION.SDK_INT >= 33 && granted(Manifest.permission.READ_PHONE_NUMBERS)) sm.getPhoneNumber(info.subscriptionId)
                else @Suppress("DEPRECATION") info.number
            } catch (_: SecurityException) {
                null
            }
            mapOf(
                "subId" to info.subscriptionId,
                "slot" to info.simSlotIndex + 1,
                "carrier" to (info.carrierName?.toString() ?: ""),
                "name" to (info.displayName?.toString() ?: ""),
                "number" to (number ?: ""),
            )
        }
    }

    /** Who sends SMS to this phone, newest first, with their last message (to recognise the wallet). */
    private fun smsSenders(): List<Map<String, Any?>> {
        if (!granted(Manifest.permission.READ_SMS)) return emptyList()
        val senders = LinkedHashMap<String, MutableMap<String, Any?>>()
        contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.SERVICE_CENTER),
            null, null, "${Telephony.Sms.DATE} DESC LIMIT 3000",
        )?.use { c ->
            while (c.moveToNext()) {
                val address = c.getString(0) ?: continue
                val s = senders.getOrPut(address) {
                    mutableMapOf("address" to address, "lastBody" to (c.getString(1) ?: ""), "lastDate" to c.getLong(2), "count" to 0)
                }
                s["count"] = (s["count"] as Int) + 1
            }
        }
        return senders.values.toList()
    }

    /** The newest messages from the chosen senders only (to mark a template on a real receipt). */
    private fun smsFrom(senders: List<String>, limit: Int): List<Map<String, Any?>> {
        if (!granted(Manifest.permission.READ_SMS) || senders.isEmpty()) return emptyList()
        val marks = senders.joinToString(",") { "?" }
        val out = mutableListOf<Map<String, Any?>>()
        contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.SERVICE_CENTER),
            "${Telephony.Sms.ADDRESS} IN ($marks)", senders.toTypedArray(), "${Telephony.Sms.DATE} DESC LIMIT ${limit.coerceIn(1, 200)}",
        )?.use { c ->
            while (c.moveToNext()) out.add(mapOf("address" to c.getString(0), "body" to (c.getString(1) ?: ""), "date" to c.getLong(2), "center" to (c.getString(3) ?: "")))
        }
        return out
    }

    /** Whether the merchant allowed this app to read notifications (Settings > notification access). */
    private fun notificationAccess(): Boolean =
        androidx.core.app.NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)
}

package com.cocoorders.coco_pay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject

/**
 * Catches every new SMS and puts it in a small queue on the phone (Inbox), then wakes the service,
 * whose background Dart reader keeps only the chosen senders, reads them with the templates and
 * sends them to the API. Nothing leaves the phone from here.
 */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        // Signed out, nothing is queued: the phone's other messages are never kept, and a
        // later sign-in (maybe to another store) never reads them.
        if (!CocoService.wanted(context)) return
        val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        val subId = intent.getIntExtra("subscription", intent.getIntExtra("android.telephony.extra.SUBSCRIPTION_INDEX", -1))
        // A long message arrives in parts: join them per sender.
        parts.groupBy { it.originatingAddress ?: "" }.forEach { (address, list) ->
            // Only the chosen senders are ever queued: the phone's other messages are not
            // kept on it at all, not even until the reader drops them.
            if (address.isNotEmpty() && SmsSenders.isChosen(context, address)) {
                Inbox.add(context, address, list.joinToString("") { it.messageBody ?: "" }, list.first().timestampMillis, subId, "sms", list.first().serviceCenterAddress ?: "")
            }
        }
        CocoService.drain(context)
    }
}

/** The queue of messages waiting for the Dart reader (survives the app being closed). */
object Inbox {
    private const val PREFS = "coco_inbox"
    private const val KEY = "items"

    @Synchronized
    fun add(context: Context, address: String, body: String, date: Long, subId: Int, source: String, center: String = "") {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = JSONArray(p.getString(KEY, "[]"))
        arr.put(JSONObject().put("address", address).put("body", body.take(4000)).put("date", date).put("subId", subId).put("source", source).put("center", center))
        // Keep at most 500 waiting messages.
        val keep = JSONArray()
        for (i in maxOf(0, arr.length() - 500) until arr.length()) keep.put(arr.get(i))
        // commit, not apply: the process may be killed right after a message arrives, and a
        // receipt still only in memory would be lost.
        p.edit().putString(KEY, keep.toString()).commit()
    }

    /** Empties the queue without reading it (sign-out). */
    @Synchronized
    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, "[]").commit()
    }

    /** Returns the waiting messages and empties the queue. */
    @Synchronized
    fun take(context: Context): List<Map<String, Any?>> {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = JSONArray(p.getString(KEY, "[]"))
        p.edit().putString(KEY, "[]").commit()
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            mapOf("address" to o.optString("address"), "body" to o.optString("body"), "date" to o.optLong("date"),
                "subId" to o.optInt("subId", -1), "source" to o.optString("source", "sms"), "center" to o.optString("center"))
        }
    }
}

/** The SMS senders the merchant chose (kept by the app through MainActivity), so the receiver
 * queues nothing else. Before the app ever saved a choice the queue keeps everything and the
 * Dart reader filters, as it did before; once a choice exists it is enforced here. */
object SmsSenders {
    private const val PREFS = "coco_sms_senders"

    fun isChosen(context: Context, address: String): Boolean {
        val chosen = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("chosen", null)
        return chosen == null || chosen.contains(address)
    }

    fun choose(context: Context, senders: List<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("chosen", senders.toSet()).apply()
    }
}

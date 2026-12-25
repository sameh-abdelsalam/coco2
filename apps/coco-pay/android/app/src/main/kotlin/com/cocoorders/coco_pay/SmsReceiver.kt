package com.cocoorders.coco_pay

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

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
        arr.put(JSONObject().put("id", UUID.randomUUID().toString()).put("address", address).put("body", body.take(4000)).put("date", date).put("subId", subId).put("source", source).put("center", center))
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

    /** Removes the messages the reader saved in its own log; one that arrived meanwhile stays. */
    @Synchronized
    fun drop(context: Context, ids: List<String>) {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = JSONArray(p.getString(KEY, "[]"))
        val keep = JSONArray()
        for (i in 0 until arr.length()) if (arr.getJSONObject(i).optString("id") !in ids) keep.put(arr.get(i))
        p.edit().putString(KEY, keep.toString()).commit()
    }

    /** The waiting messages. They stay in the queue until [drop], so a reader stopped halfway loses none. */
    @Synchronized
    fun read(context: Context): List<Map<String, Any?>> {
        val arr = JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            mapOf("id" to o.optString("id"), "address" to o.optString("address"), "body" to o.optString("body"), "date" to o.optLong("date"),
                "subId" to o.optInt("subId", -1), "source" to o.optString("source", "sms"), "center" to o.optString("center"))
        }
    }
}

/** The phone's own SMS inbox, read for what arrived while the phone had stopped the app. */
object SmsInbox {
    /** Messages of the chosen senders received after [since], oldest first; null when they cannot be read. */
    fun since(context: Context, senders: List<String>, since: Long): List<Map<String, Any?>>? = try {
        read(context, senders, since)
    } catch (_: Exception) {
        null // a phone maker's own inbox: new messages are still read as they arrive
    }

    private fun read(context: Context, senders: List<String>, since: Long): List<Map<String, Any?>>? {
        if (context.checkSelfPermission(android.Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) return null
        if (senders.isEmpty()) return emptyList()
        val out = mutableListOf<Map<String, Any?>>()
        context.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI,
            arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.SERVICE_CENTER, Telephony.Sms.SUBSCRIPTION_ID, Telephony.Sms.DATE_SENT),
            "${Telephony.Sms.ADDRESS} IN (${senders.joinToString(",") { "?" }}) AND ${Telephony.Sms.DATE} > ?",
            (senders + since.toString()).toTypedArray(), "${Telephony.Sms.DATE} ASC LIMIT 200",
        )?.use { c ->
            while (c.moveToNext()) out.add(
                // "date" is when the network sent it, as for a live message: the API refuses money older
                // than the order. "seen" is when this phone got it, to go on from there.
                mapOf("address" to c.getString(0), "body" to (c.getString(1) ?: ""), "date" to (c.getLong(5).takeIf { it > 0 } ?: c.getLong(2)),
                    "seen" to c.getLong(2), "center" to (c.getString(3) ?: ""), "subId" to (if (c.isNull(4)) -1 else c.getInt(4)), "source" to "sms"),
            )
        }
        return out
    }
}

/** The SMS senders the merchant chose (kept by the app through MainActivity), so the receiver
 * queues nothing else, and nothing at all before a choice is saved. */
object SmsSenders {
    private const val PREFS = "coco_sms_senders"

    fun isChosen(context: Context, address: String) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet("chosen", emptySet())!!.contains(address)

    fun choose(context: Context, senders: List<String>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("chosen", senders.toSet()).apply()
    }
}

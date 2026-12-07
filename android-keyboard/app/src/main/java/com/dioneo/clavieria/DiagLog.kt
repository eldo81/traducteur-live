package com.dioneo.clavieria

import android.os.SystemClock

/**
 * Journal de diagnostic de la frappe (désactivé par défaut) : garde les 200 derniers
 * événements (appui, relâché, annulation, espace…) pour comprendre un appui manqué.
 * Ne contient aucune lettre tapée hors touches de contrôle : les lettres sont notées « lettre ».
 */
object DiagLog {
    @Volatile var enabled = false
    private val lines = ArrayDeque<String>()
    private var t0 = 0L

    @Synchronized
    fun log(msg: String) {
        if (!enabled) return
        val now = SystemClock.uptimeMillis()
        if (t0 == 0L) t0 = now
        lines.addLast("${now - t0} ms · $msg")
        while (lines.size > 200) lines.removeFirst()
    }

    @Synchronized
    fun dump(): String = lines.joinToString("\n")

    @Synchronized
    fun clear() { lines.clear(); t0 = 0L }
}

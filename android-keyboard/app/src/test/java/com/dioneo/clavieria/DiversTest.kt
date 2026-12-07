package com.dioneo.clavieria

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DiversTest {
    @Test fun chaqueRangeeFaitToujoursDixUnites() {
        val toutes = listOf("fr", "en").flatMap { l ->
            listOf(Layouts.alpha(l), Layouts.sym(l), Layouts.sym2(l), Layouts.num(l, false), Layouts.num(l, true))
        }
        for (rows in toutes) for (r in rows) {
            val w = r.indent * 2 + r.keys.sumOf { it.width.toDouble() }
            assertEquals("Rangée mal dimensionnée : ${r.keys.map { it.label.ifEmpty { it.type.name } }}", 10.0, w, 0.001)
        }
    }

    @Test fun nettoyageDesReponsesIA() {
        assertEquals("Bonjour", Prompts.clean("\"Bonjour\"", "bonjour"))
        assertEquals("Bonjour", Prompts.clean("<<<\nBonjour\n>>>"))
        assertEquals("\"cité\"", Prompts.clean("\"cité\"", "\"cité\""))
    }

    @Test fun pressePapiersSansCodes() {
        val p = Prefs(RuntimeEnvironment.getApplication())
        p.saveClips(emptyList())
        p.addClip("123456")
        p.addClip("Adresse : Plateau, Dakar")
        p.addClip("Adresse : Plateau, Dakar")
        assertEquals(listOf("Adresse : Plateau, Dakar"), p.clips())
    }

    @Test fun ancienFormatDuPressePapiersToleré() {
        val p = Prefs(RuntimeEnvironment.getApplication())
        p.sp.edit().putString("clips", "[\"ancien texte\"]").commit()
        assertTrue(p.clips().contains("ancien texte"))
    }
}

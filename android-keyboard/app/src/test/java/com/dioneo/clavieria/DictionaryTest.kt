package com.dioneo.clavieria

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** Correction automatique, suggestions et apprentissage sur les vrais dictionnaires. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DictionaryTest {
    private lateinit var d: Dictionary

    @Before
    fun setUp() {
        val ctx = RuntimeEnvironment.getApplication()
        d = Dictionary(ctx, Prefs(ctx))
        d.preload()
    }

    @Test fun corrigeLesFautesCourantes() {
        val cas = mapOf(
            "bonjoir" to "bonjour", "deja" to "déjà", "etait" to "était", "qeu" to "que",
            "bonjur" to "bonjour", "factrue" to "facture", "fournisseru" to "fournisseur",
            "reunoin" to "réunion", "livraisno" to "livraison", "pqrle" to "parle",
            "tres" to "très", "apres" to "après", "Bonjoir" to "Bonjour",
        )
        val ko = cas.filter { (faute, bon) -> d.correction(faute, "fr") != bon }
            .map { (faute, bon) -> "$faute → ${d.correction(faute, "fr")} (attendu $bon)" }
        assertTrue("Corrections ratées : $ko", ko.isEmpty())
    }

    @Test fun neTouchePasAuxMotsJustes() {
        val justes = listOf(
            "sommes", "chats", "bonjour", "merci", "devis", "facture", "transitaire", "dédouanement",
            "Sall", "Ndiaye", "Diop", "Mamadou", "Touba", "Kaolack", "waaw", "jërëjëf", "teranga",
            "Wave", "BCEAO", "the", "meeting", "invoice", "a", "à", "ou", "où",
        )
        val touches = justes.filter { d.correction(it, "fr") != null }.map { "$it → ${d.correction(it, "fr")}" }
        assertTrue("Mots justes modifiés à tort : $touches", touches.isEmpty())
    }

    @Test fun suggestions() {
        assertTrue(d.suggest("fournis", "fr").any { it.startsWith("fourniss") })
        assertTrue(d.suggest("bonj", "fr").contains("bonjour"))
        assertTrue(d.suggest("deja", "fr").contains("déjà"))
    }

    @Test fun prefixes() {
        assertTrue(d.hasPrefix("bonj", "fr"))
        assertTrue(!d.hasPrefix("bqxz", "fr"))
    }

    @Test fun unMotRefuseNestPlusCorrige() {
        assertEquals("bonjour", d.correction("bonjoir", "fr"))
        d.learn("bonjoir", null)
        assertNull(d.correction("bonjoir", "fr"))
    }

    @Test fun predictionDuMotSuivant() {
        repeat(3) { d.learn("matin", "demain") }
        assertEquals("matin", d.next("demain").firstOrNull())
    }
}

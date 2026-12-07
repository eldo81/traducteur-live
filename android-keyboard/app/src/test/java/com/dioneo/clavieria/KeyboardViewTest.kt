package com.dioneo.clavieria

import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration

/** Simule de vrais doigts sur le clavier et vérifie ce qui est écrit. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w411dp-h891dp-xxhdpi")
class KeyboardViewTest {

    class Rec : KeyboardView.Listener {
        val ev = mutableListOf<String>()
        var likely: (String) -> Boolean? = { null }
        override fun onKeyDown(type: KType) {}
        override fun onTick() {}
        override fun onText(text: String) { ev += "T:$text" }
        override fun onBackspace(repeat: Int) { ev += "BK" }
        override fun onEnter() { ev += "ENTER" }
        override fun onSpace() { ev += "SPACE" }
        override fun onShiftTapped(state: Shift) {}
        override fun onEmoji() { ev += "EMOJI" }
        override fun onEmojiLongPress() { ev += "LANG" }
        override fun onCursorMove(steps: Int) { ev += "CUR" }
        override fun onModeChanged(mode: KMode) {}
        override fun isLikely(letter: String) = likely(letter)
    }

    private lateinit var kb: KeyboardView
    private lateinit var rec: Rec
    private val fingers = LinkedHashMap<Int, Pair<Float, Float>>()
    private val dp get() = RuntimeEnvironment.getApplication().resources.displayMetrics.density

    @Before
    fun setUp() {
        rec = Rec()
        kb = KeyboardView(RuntimeEnvironment.getApplication(), rec)
        val w = (411 * dp).toInt()
        kb.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
        kb.layout(0, 0, w, kb.measuredHeight)
        fingers.clear()
    }

    // ---------- doigts simulés ----------
    private fun send(action: Int) {
        val ids = fingers.keys.toList()
        val props = Array(ids.size) { MotionEvent.PointerProperties().apply { id = ids[it]; toolType = MotionEvent.TOOL_TYPE_FINGER } }
        val coords = Array(ids.size) { MotionEvent.PointerCoords().apply { x = fingers[ids[it]]!!.first; y = fingers[ids[it]]!!.second; pressure = 1f; size = 1f } }
        val t = SystemClock.uptimeMillis()
        val e = MotionEvent.obtain(t, t, action, ids.size, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0)
        kb.onTouchEvent(e)
        e.recycle()
    }
    private fun idx(id: Int) = fingers.keys.indexOf(id)
    private fun down(id: Int, p: Pair<Float, Float>) {
        fingers[id] = p
        val a = if (fingers.size == 1) MotionEvent.ACTION_DOWN else MotionEvent.ACTION_POINTER_DOWN or (idx(id) shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)
        send(a)
    }
    private fun move(id: Int, p: Pair<Float, Float>) { fingers[id] = p; send(MotionEvent.ACTION_MOVE) }
    private fun up(id: Int) {
        val a = if (fingers.size == 1) MotionEvent.ACTION_UP else MotionEvent.ACTION_POINTER_UP or (idx(id) shl MotionEvent.ACTION_POINTER_INDEX_SHIFT)
        send(a)
        fingers.remove(id)
    }
    private fun cancel() { send(MotionEvent.ACTION_CANCEL); fingers.clear() }
    private fun pause(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
    private fun tap(p: Pair<Float, Float>) { down(0, p); pause(60); up(0); pause(60) }

    private fun key(label: String) = kb.keyFor { it.isChar && it.label == label }!!.let { it.rect.centerX() to it.rect.centerY() }
    private fun type(t: KType) = kb.keyFor { it.type == t }!!.let { it.rect.centerX() to it.rect.centerY() }
    private fun rectOf(label: String) = kb.keyFor { it.isChar && it.label == label }!!.rect
    private fun spaceRect() = kb.keyFor { it.type == KType.SPACE }!!.rect

    // ---------- frappe de base ----------
    @Test fun lettre() { tap(key("a")); assertEquals(listOf("T:a"), rec.ev) }

    @Test fun espace() { tap(type(KType.SPACE)); assertEquals(listOf("SPACE"), rec.ev) }

    @Test fun entree() { tap(type(KType.ENTER)); assertEquals(listOf("ENTER"), rec.ev) }

    @Test fun frappeRapideDeuxPouces() {
        // « le » + espace en chevauchant les doigts
        down(0, key("l")); pause(40)
        down(1, key("e")); pause(30)
        up(0); pause(20)
        down(2, type(KType.SPACE)); pause(30)
        up(1); pause(40)
        up(2)
        assertEquals(listOf("T:l", "T:e", "SPACE"), rec.ev)
    }

    @Test fun espacePuisLettreAvantDeRelacher() {
        down(0, type(KType.SPACE)); pause(50)
        down(1, key("a")); pause(30)
        up(0); pause(20); up(1)
        assertEquals(listOf("SPACE", "T:a"), rec.ev)
    }

    @Test fun espaceMaintenuLongtemps() {
        down(0, type(KType.SPACE)); pause(1200); up(0)
        assertEquals(listOf("SPACE"), rec.ev)
    }

    @Test fun espaceAvecLegerGlissement() {
        val s = type(KType.SPACE)
        down(0, s); pause(30)
        move(0, s.first + 15 * dp to s.second + 4 * dp); pause(30)
        up(0)
        assertEquals(listOf("SPACE"), rec.ev)
    }

    @Test fun espaceGlisseSansDeplacerLeCurseur() {
        val s = type(KType.SPACE)
        down(0, s); pause(30)
        move(0, s.first + 32 * dp to s.second); pause(30)
        up(0)
        assertEquals(listOf("SPACE"), rec.ev)
    }

    @Test fun glisserSurEspaceDeplaceLeCurseur() {
        val s = type(KType.SPACE)
        down(0, s); pause(30)
        for (i in 1..8) { move(0, s.first + i * 12 * dp to s.second); pause(16) }
        up(0)
        assertTrue(rec.ev.contains("CUR"))
        assertFalse(rec.ev.contains("SPACE"))
    }

    @Test fun interstitialAuDessusDeLespace() {
        val above = rectOf("v")
        val sp = spaceRect()
        down(0, sp.centerX() to above.bottom + 1.5f * dp); pause(40); up(0)
        assertEquals(listOf("SPACE"), rec.ev)
    }

    @Test fun basDeLaBarreDespace() {
        val sp = spaceRect()
        down(0, sp.centerX() to sp.bottom - 2 * dp); pause(40); up(0)
        assertEquals(listOf("SPACE"), rec.ev)
    }

    // ---------- appuis annulés par le système ----------
    @Test fun annulationPendantEspace() {
        down(0, type(KType.SPACE)); pause(90); cancel()
        assertEquals(listOf("SPACE"), rec.ev)
    }

    @Test fun annulationPendantLettre() {
        down(0, key("x")); pause(90); cancel()
        assertEquals(listOf("T:x"), rec.ev)
    }

    @Test fun annulationApresAppuiLongNonRecupere() {
        down(0, key("x")); pause(900); cancel()
        assertEquals(emptyList<String>(), rec.ev)
    }

    @Test fun relacheePerdueAucuneLettreFantome() {
        down(0, key("a")); pause(50)
        // le « relâché » n'arrive jamais ; le geste suivant commence
        fingers.clear()
        tap(key("b"))
        assertEquals(listOf("T:b"), rec.ev)
    }

    // ---------- glisser, accents, majuscules ----------
    @Test fun glisserVersLaBonneLettre() {
        down(0, key("a")); pause(30)
        move(0, key("z")); pause(30)
        up(0)
        assertEquals(listOf("T:z"), rec.ev)
    }

    @Test fun accentParAppuiLong() {
        val e = key("e")
        down(0, e); pause(500)
        move(0, e.first + rectOf("e").width() to e.second); pause(30)
        up(0)
        assertEquals(listOf("T:é"), rec.ev)
    }

    @Test fun appuiLongRelacheSurLaLettre() {
        down(0, key("e")); pause(500); up(0)
        assertEquals(listOf("T:e"), rec.ev)
    }

    @Test fun majusculeSimple() {
        tap(type(KType.SHIFT)); pause(500)
        tap(key("a")); tap(key("b"))
        assertEquals(listOf("T:A", "T:b"), rec.ev)
    }

    @Test fun doubleShiftVerrouille() {
        tap(type(KType.SHIFT)); tap(type(KType.SHIFT)); pause(400)
        assertEquals(Shift.LOCK, kb.shift)
        tap(key("a")); tap(key("b"))
        assertEquals(listOf("T:A", "T:B"), rec.ev)
    }

    // ---------- effacement ----------
    @Test fun effacementContinu() {
        down(0, type(KType.BACKSPACE)); pause(1200); up(0)
        assertTrue(rec.ev.count { it == "BK" } >= 6)
    }

    @Test fun effacementSarreteQuandOnTapeAutreChose() {
        down(0, type(KType.BACKSPACE)); pause(600)
        down(1, key("a")); pause(30); up(1)
        val n = rec.ev.count { it == "BK" }
        pause(800)
        assertEquals(n, rec.ev.count { it == "BK" })
        up(0)
        assertTrue(rec.ev.contains("T:a"))
    }

    // ---------- zone intelligente ----------
    @Test fun zoneIntelligenteAuBordSeulement() {
        rec.likely = { it == "a" }
        val z = rectOf("z")
        // tout au bord gauche de « z » (zone de 15 %) : la lettre probable « a » l'emporte
        tap(z.left + 0.05f * z.width() to z.centerY())
        // au milieu de « z » : « z » reste
        tap(z.centerX() to z.centerY())
        assertEquals(listOf("T:a", "T:z"), rec.ev)
    }

    // ---------- modes ----------
    @Test fun passageChiffresEtRetour() {
        tap(type(KType.TO_SYM)); assertEquals(KMode.SYM, kb.mode)
        tap(key("1")); tap(type(KType.TO_ALPHA)); assertEquals(KMode.ALPHA, kb.mode)
        assertEquals(listOf("T:1"), rec.ev)
    }

    @Test fun champNumeriqueRevientAuPave() {
        kb.numberField = true
        kb.setMode(KMode.NUM)
        tap(key("7")); tap(type(KType.TO_ALPHA)); tap(type(KType.TO_SYM))
        assertEquals(KMode.NUM, kb.mode)
        assertEquals(listOf("T:7"), rec.ev)
    }

    @Test fun appuiLongEmojiChangeDeLangue() {
        down(0, type(KType.EMOJI)); pause(600); up(0)
        assertEquals(listOf("LANG"), rec.ev)
    }

    @Test fun emoji() { tap(type(KType.EMOJI)); assertEquals(listOf("EMOJI"), rec.ev) }
}

import yacht.engine.*
import java.io.*
// protocol: "T s0..s11 o0..o11" (-1 empty) plans a turn; "K rollsDone d*5" -> held faces; "C d*5" -> category index; "EV" -> start EV
fun main(a: Array<String>) {
    val rules = RuleSet.NINTENDO.copy(fullHouseAcceptsYacht = a[0] == "nintendo")
    val b = TableBuilder(rules).build(true)
    val tables = Tables(rules, b.evTable(), b.distTable(), bonus = b.bonusTable())
    val budget = a[1].toDouble().toLong(); val tie = a[2].toDouble(); val duel = a[3].toDouble().toLong()
    require(duel == 0L)
    val adv = Advisor(tables)
    // same call as AdvisorPlayer.startTurn (no table, no fixed depth); finished plans are memoised by full position
    val cache = object : LinkedHashMap<String, PlannedTurn>(4096, 0.75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, PlannedTurn>?) = size > 2500 }
    lateinit var p: PlannedTurn
    val out = PrintWriter(BufferedWriter(OutputStreamWriter(System.out)))
    out.println("READY ev=" + tables.ev[0, 0]); out.flush()
    val inp = BufferedReader(InputStreamReader(System.`in`))
    while (true) {
        val t = (inp.readLine() ?: break).split(" ")
        when (t[0]) {
            "T" -> { val v = t.drop(1).map { it.toInt().takeIf { x -> x >= 0 } }
                val me = Board.of(rules, v.subList(0, 12)); val op = Board.of(rules, v.subList(12, 24))
                p = cache.getOrPut("${me.mask},${me.u},${me.total},${op.mask},${op.u},${op.total}") { adv.planTurn(me, op, Mode.WIN, budget, depth = null, table = null, tieValue = tie) }; out.println("OK") }
            "K" -> { val r = Dice.rollIndex(t.drop(2).map { it.toInt() }); val k = p.bestKeep(t[1].toInt(), r)
                out.println("H " + Dice.keepFaces(k).joinToString(" ")) }
            "C" -> out.println("C " + p.bestCategory(Dice.rollIndex(t.drop(1).map { it.toInt() })).ordinal)
        }
        out.flush()
    }
}

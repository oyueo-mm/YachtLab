/**
 * English static pages (E4 of docs/i18n/LANGUAGE-ROLLOUT.md). Same rules and numbers as the Korean pages
 * (scripts/seo/rules-content.mjs); category names follow the in-game English names (docs/i18n/GLOSSARY.md).
 * Published (indexable, in the sitemap, hreflang-linked) only when scripts/seo/en-public.json has enabled=true,
 * which the multilingual thread announces once the English game is public.
 */
const play = `<p class="cta"><a class="button" href="../../?lang=en#quick">Play free in your browser</a></p>`;

const CATS = [
  ["Aces", "Sum of all dice showing 1", "1-1-1-4-6 → 3"],
  ["Twos", "Sum of all dice showing 2", "2-2-3-5-6 → 4"],
  ["Threes", "Sum of all dice showing 3", "3-3-3-4-6 → 9"],
  ["Fours", "Sum of all dice showing 4", "4-4-1-2-6 → 8"],
  ["Fives", "Sum of all dice showing 5", "5-5-5-5-2 → 20"],
  ["Sixes", "Sum of all dice showing 6", "6-6-6-1-2 → 18"],
  ["Choice", "Sum of all five dice, any roll", "6-5-5-4-3 → 23"],
  ["Four of a Kind", "Four or more dice with the same value: sum of all five dice", "5-5-5-5-3 → 23"],
  ["Full House", "Three of one value and two of another: sum of all five dice", "2-2-4-4-4 → 16"],
  ["Small Straight", "Four consecutive values: 15 points", "1-2-3-4-6 → 15"],
  ["Large Straight", "Five consecutive values: 30 points", "2-3-4-5-6 → 30"],
  ["Yacht", "Five dice with the same value: 50 points", "4-4-4-4-4 → 50"],
];
const catTable = `<table>
          <caption>The 12 categories</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Condition and score</th><th scope="col">Example</th></tr></thead>
          <tbody>
          ${CATS.map(([n, d, e]) => `<tr><th scope="row">${n}</th><td>${d}</td><td>${e}</td></tr>`).join("\n          ")}
          </tbody>
        </table>`;

const FAQ = [
  ["Is Yacht Dice the same as Yahtzee?", "They are close relatives. Both use five dice, up to three rolls per turn and a score sheet where every category is used once. The version on YachtDiceLab is the 12-category Yacht Dice (the “Yacht” rules popular in Korea), not the 13-category American Yahtzee®. Differences: no Three of a Kind category, Full House scores the sum of the dice, Small Straight is 15, Large Straight is 30, and there is no extra Yacht bonus or Joker rule. YachtDiceLab is independent of Hasbro and its Yahtzee product."],
  ["How many categories and turns are there?", "There are 12 categories, so a game lasts 12 turns. Each turn you roll up to three times and then must write one score, which can be 0."],
  ["What is the upper bonus?", "If Aces through Sixes add up to 63 or more, you get 35 bonus points. Three of each value gives exactly 63."],
  ["Can I score a zero?", "Yes. If a roll does not fit a category you can still record 0 in any open category. Sacrificing Yacht or Aces for a zero is a common choice."],
  ["What happens if I roll a second Yacht?", "The Yacht category can be used only once per game and there is no extra bonus. Record the roll in another open category, for example Four of a Kind, Choice or the matching upper category."],
  ["Is five of a kind a Full House?", "No. A Full House needs three dice of one value and two of a different value. Five of a kind fits Yacht, Four of a Kind, Choice or an upper category."],
  ["Is it free? Do I need an account?", "It is free and runs in your browser on phones and desktops, with no install. You can play against the AI or on one device without signing in. Online friend matches use a room code."],
  ["How strong is the AI?", "There are five levels. The expected-score optimal player (DP Expert) averages about 191.8 points in a solo 12-category game, computed exactly. See the research report for the method."],
];

export const EN_PAGES = [
  {
    path: "en/guide/",
    lang: "en",
    crumb: "Yacht Dice rules",
    title: "Yacht Dice Rules: 12 Categories, Scoring and the 63-Point Bonus | YachtDiceLab",
    description: "How to play Yacht Dice with 12 categories: five dice, three rolls per turn, every category scoring and the 35-point bonus at 63. Free to play in your browser.",
    jsonld: [{ "@type": "Article", headline: "Yacht Dice rules: 12 categories, scoring and the 63-point bonus", inLanguage: "en", about: { "@type": "Game", name: "Yacht Dice" } }],
    body: `
    <article>
      <h1>Yacht Dice rules: 12 categories and scoring</h1>
      <p class="lead">Roll five dice up to three times, keep the ones you want, then write the result into one of 12 categories. Each category is used once, so a game is 12 turns and the highest total wins.</p>
      <section id="turn">
        <h2>How a turn works</h2>
        <ol>
          <li>Roll all five dice.</li>
          <li>Keep any dice you like and re-roll the rest. You may do this up to two more times (three rolls in total) and can stop early.</li>
          <li>Write the final dice into one open category. If nothing fits, write 0 in a category you can afford to lose.</li>
        </ol>
      </section>
      <section id="scores">
        <h2>The 12 categories</h2>
        ${catTable}
        <p>A roll goes into one category only. When it fits several, think about which categories you still have left.</p>
      </section>
      <section id="bonus">
        <h2>The 63-point upper bonus</h2>
        <p>If Aces to Sixes add up to <b>63 or more</b>, add <b>35</b> points. Three of each value is exactly 63; four Sixes (24) gives 6 points of slack for other upper categories.</p>
      </section>
      <section id="total">
        <h2>Total score</h2>
        <p>Total = upper sum + bonus (if earned) + lower sum. Example: upper 72 (bonus +35) and lower Choice 23, Four of a Kind 22, Full House 21, Small Straight 15, Large Straight 30, Yacht 50 = 161 gives 72 + 35 + 161 = <b>268</b>.</p>
      </section>
      <section id="odds">
        <h2>Chances on a single roll of five dice</h2>
        <p>Counted over all 7,776 outcomes. A Large Straight also counts as a Small Straight and a Yacht also counts as Four of a Kind.</p>
        <table>
          <caption>One roll</caption>
          <thead><tr><th scope="col">Category</th><th scope="col">Outcomes</th><th scope="col">Probability</th></tr></thead>
          <tbody>
            <tr><th scope="row">Four of a Kind</th><td>156</td><td>2.006%</td></tr>
            <tr><th scope="row">Full House</th><td>300</td><td>3.858%</td></tr>
            <tr><th scope="row">Small Straight</th><td>1,200</td><td>15.432%</td></tr>
            <tr><th scope="row">Large Straight</th><td>240</td><td>3.086%</td></tr>
            <tr><th scope="row">Yacht</th><td>6</td><td>0.077%</td></tr>
          </tbody>
        </table>
      </section>
      <section id="beginner">
        <h2>Beginner tips</h2>
        <ul>
          <li>Keep Fours, Fives and Sixes when you have several, and watch your progress towards 63.</li>
          <li>Keeping 2-3-4-5 gives a Large Straight with a 1 or a 6; with one re-roll left that is 2 chances in 6.</li>
          <li>If the roll you wanted does not come, use Choice or a low upper category, or take a zero on Yacht or Aces.</li>
        </ul>
      </section>
      <section id="yahtzee">
        <h2>How this differs from Yahtzee®</h2>
        <p>Yacht Dice here has 12 categories (no Three of a Kind), Full House equals the dice total, Small Straight is 15 and Large Straight is 30, and there is no extra-Yacht bonus or Joker. See the <a href="../faq/">FAQ</a> for the full list.</p>
      </section>
      ${play}
    </article>`,
  },
  {
    path: "en/faq/",
    lang: "en",
    crumb: "Yacht Dice FAQ",
    title: "Yacht Dice FAQ: Yahtzee Differences, Scoring and Free Play | YachtDiceLab",
    description: "Answers about Yacht Dice: how it differs from Yahtzee, scoring a zero, a second Yacht, Full House, the 63-point bonus, free play and AI strength.",
    jsonld: [{ "@type": "FAQPage", inLanguage: "en", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
    body: `
    <article>
      <h1>Yacht Dice FAQ</h1>
      <p class="lead">Quick answers for new players. For the full rules see the <a href="../guide/">Yacht Dice rules</a>.</p>
      ${FAQ.map(([q, a]) => `<details class="qa" open><summary>${q}</summary><div><p>${a}</p></div></details>`).join("\n      ")}
      <h2>Yacht Dice vs Yahtzee®</h2>
      <table>
        <caption>Scoring comparison</caption>
        <thead><tr><th scope="col">Item</th><th scope="col">YachtDiceLab (Yacht Dice)</th><th scope="col">American Yahtzee®</th></tr></thead>
        <tbody>
          <tr><th scope="row">Categories</th><td>12</td><td>13 (includes Three of a Kind)</td></tr>
          <tr><th scope="row">Upper bonus</th><td>+35 at 63 or more</td><td>+35 at 63 or more</td></tr>
          <tr><th scope="row">Four of a Kind</th><td>Sum of all five dice</td><td>Sum of all five dice</td></tr>
          <tr><th scope="row">Full House</th><td>Sum of all five dice</td><td>25</td></tr>
          <tr><th scope="row">Small / Large Straight</th><td>15 / 30</td><td>30 / 40</td></tr>
          <tr><th scope="row">Yacht / Yahtzee</th><td>50, no extra bonus</td><td>50, extra Yahtzees score 100 and a Joker rule</td></tr>
        </tbody>
      </table>
      <p>The American column follows the official <a href="https://www.hasbro.com/common/instruct/yahtzee.pdf">Hasbro rules</a>. YachtDiceLab is not affiliated with Hasbro.</p>
      ${play}
    </article>`,
  },
];

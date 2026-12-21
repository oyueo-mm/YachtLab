import { helpEntries } from "../CategoryHelp";
import { comboDiceIds } from "../combo";
import { DieIcon } from "../Dice";
import { bonus, categories, score, upper, type Card, type Category } from "../engine";
import { tr } from "../i18n/tm";

const upperCategories = categories.slice(0, 6);
const bonusCard: Card = Object.fromEntries(upperCategories.map((category, index) => {
  const face = index + 1;
  return [category, score([face, face, face, face % 6 + 1, face % 6 + 1], category)];
}));

function Example({ category }: { category: Category }) {
  const { title, text, example } = helpEntries[category];
  const dice = example!.map((value, id) => ({ value, id }));
  const selected = comboDiceIds(dice, category);
  return <li>
    <div><strong>{title}</strong><p>{text}</p></div>
    <span className="tutorial-example-dice" aria-label={tr("예시 눈 {p0}", { p0: example!.join(", ") })}>
      {dice.map(({ value, id }) => <DieIcon key={id} value={value} className={selected.includes(id) ? "matched" : ""} aria-hidden="true" />)}
    </span>
    <strong className="tutorial-example-score">{score(example!, category)}{tr("점")}</strong>
  </li>;
}

/** The 63-point example: three of each face in the upper section exactly reaches the bonus. */
export function BonusExample() {
  return <div className="tutorial-bonus-example" aria-label={tr("상단 보너스 예시")}>
    {upperCategories.map((category) => <span key={category}>{helpEntries[category].title} <b>{bonusCard[category]}</b></span>)}
    <strong>{upper(bonusCard)}{tr("점 · 보너스 +")}{bonus(bonusCard)}{tr("점")}</strong>
  </div>;
}

/** `open`: both lists start expanded (the rules lesson); the first-game tutorial keeps them folded. */
export function TutorialRules({ open = false }: { open?: boolean }) {
  return <section className="tutorial-rules" aria-labelledby="tutorial-rules-title">
    <h2 id="tutorial-rules-title">{tr("족보와 점수")}</h2>
    <details open={open || undefined}>
      <summary>{tr("상단 6칸 · 63점 보너스")}</summary>
      <ul>{upperCategories.map((category) => <Example key={category} category={category} />)}</ul>
      <p>{helpEntries.bonus.text}</p>
      <BonusExample />
    </details>
    <details open={open || undefined}>
      <summary>{tr("하단 6칸 · 초이스부터 요트까지")}</summary>
      <ul>{categories.slice(6).map((category) => <Example key={category} category={category} />)}</ul>
    </details>
  </section>;
}

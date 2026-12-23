import { LAB_GROUPS, LAB_ITEMS, type LabItemId } from "./lab-items";
import "./lab-nav.css";

/** The lab's menu: a list beside the content on a wide screen, one picker above it on a phone. */
export function LabNav({ item, onPick }: { item: LabItemId; onPick: (id: LabItemId) => void }) {
  return (
    <nav className="cosm-nav" aria-label="꾸미기 미리보기 메뉴">
      <div className="cosm-nav-list">
        {LAB_GROUPS.map((g) => (
          <div key={g.id} role="group" aria-label={g.name} data-group={g.id}>
            <strong>{g.name}</strong>
            {LAB_ITEMS.filter((i) => i.group === g.id).map((i) => (
              <button key={i.id} type="button" data-item={i.id} aria-current={i.id === item ? "page" : undefined} onClick={() => onPick(i.id)}>{i.name}</button>
            ))}
          </div>
        ))}
      </div>
      <label className="cosm-nav-pick">
        <span>볼 항목</span>
        <select value={item} data-testid="lab-item-select" onChange={(e) => onPick(e.target.value as LabItemId)}>
          {LAB_GROUPS.map((g) => (
            <optgroup key={g.id} label={g.name}>
              {LAB_ITEMS.filter((i) => i.group === g.id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
    </nav>
  );
}

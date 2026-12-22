import { researchToolsEnabled } from "../routes";
import { useId, type ReactNode } from "react";
import { ArrowLeft, Minus, Play, Plus } from "lucide-react";
import { ModelPicker } from "./ModelPicker";
import { gameDifficulties } from "../GameDifficulty";
import { rulesets } from "../rulesets";
import {
  MAX_LOCAL_PLAYERS,
  DEFAULT_HUMAN_NAME,
  defaultLocalName,
  duplicateNames,
  updateAiSetup,
  updateLocalSetup,
  useAiSetup,
  useLocalSetup,
  type AiSpeed,
  type FirstPlayer,
  type LocalOrder,
} from "../setup";
import { rule13Enabled, teamModeEnabled } from "../rules/team-flag";
import { tr } from "../i18n/tm";

/* -------------------------------------------------------------- primitives -------------------------------------------------------------- */

function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset className="setup-field">
      <legend>{label}</legend>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label key={String(o.value)} className={value === o.value ? "checked" : ""}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function RulesField({ local }: { local?: { value: string; max: number } } = {}) {
  const name = useId();
  const setup13 = !!local && rule13Enabled();
  const selected = local && setup13 ? local.value : "yacht-12";
  return (
    <fieldset className="setup-field">
      <legend>{tr("게임 규칙")}</legend>
      <div className="rule-options">
        {/* UX-AUDIT-1 (F-09): a rule that cannot be chosen yet is not listed (the registry keeps it). */}
        {rulesets.filter((r) => r.available || (setup13 && r.id === "yahtzee-13")).map((r) => (
          <label key={r.id} className={"rule-option" + (r.id === selected ? " checked" : "")}>
            <input type="radio" name={name} checked={r.id === selected} disabled={!r.available && !setup13} readOnly={!setup13} onChange={() => setup13 && updateLocalSetup({ rule13: r.id === "yahtzee-13", ...(r.id === "yahtzee-13" ? { team: false } : {}) })} />
            <span>
              <strong>{r.name}</strong>
              <small>{setup13 && r.id === "yahtzee-13" ? tr("주사위 5개 · 3번 굴림 · 상단 63점 이상 +35 · 야추 보너스·조커 · 1~4명") : r.summary}</small>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SetupLayout({ title, onBack, onStart, children }: { title: string; onBack: () => void; onStart: () => void; children: ReactNode }) {
  return (
    <form
      className="setup"
      aria-labelledby="setup-title"
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <div className="setup-head">
        <button type="button" className="setup-back" onClick={onBack}>
          <ArrowLeft size={17} /> {tr("뒤로")}
        </button>
        <h1 id="setup-title">{title}</h1>
      </div>
      <div className="setup-body">{children}</div>
      <div className="setup-footer">
        <button type="submit" className="primary setup-start">
          <Play size={17} /> {tr("게임 시작")}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- AI setup ---------------------------------------------------------------- */

export function AiSetupScreen({ onBack, onStart }: { onBack: () => void; onStart: () => void }) {
  const setup = useAiSetup();
  const levelName = useId();
  const showResearch = researchToolsEnabled();
  const research = showResearch && setup.research;
  return (
    <SetupLayout title={tr("사람 vs AI")} onBack={onBack} onStart={onStart}>
      <fieldset className="setup-field" disabled={research}>
        <legend>{tr("AI 난이도")}</legend>
        <div className="level-options" role="radiogroup" aria-label={tr("AI 난이도")}>
          {gameDifficulties.map((level) => (
            <label key={level.algorithm} className={"level-option" + (!research && setup.difficulty === level.algorithm ? " checked" : "")}>
              <input type="radio" name={levelName} value={level.algorithm} checked={setup.difficulty === level.algorithm} onChange={() => updateAiSetup({ difficulty: level.algorithm })} />
              <strong>{level.name}</strong>
              <small>{level.hint}</small>
            </label>
          ))}
        </div>
        {research && <p className="setup-note">{tr("고급 설정의 연구용 알고리즘을 사용 중이에요.")}</p>}
      </fieldset>
      <label className="setup-field setup-text">
        <span className="setup-label">{tr("내 이름")}</span>
        <input aria-label={tr("내 이름")} value={setup.name} placeholder={DEFAULT_HUMAN_NAME} maxLength={24} autoComplete="nickname" onChange={(e) => updateAiSetup({ name: e.target.value })} />
      </label>
      <Segmented<FirstPlayer>
        label={tr("선공")}
        value={setup.first}
        options={[
          { value: "random", label: tr("무작위") },
          { value: "me", label: tr("내가 먼저") },
          { value: "ai", label: tr("AI 먼저") },
        ]}
        onChange={(first) => updateAiSetup({ first })}
      />
      <RulesField />
      <details className="setup-advanced">
        <summary>{tr("고급 설정")}</summary>
        <Segmented<AiSpeed>
          label={tr("AI 행동 속도")}
          value={setup.speed}
          options={[
            { value: "slow", label: tr("느리게") },
            { value: "normal", label: tr("보통") },
            { value: "fast", label: tr("빠르게") },
          ]}
          onChange={(speed) => updateAiSetup({ speed })}
        />
        {showResearch && <div className="setup-field">
          <label className="setup-check">
            <input type="checkbox" checked={setup.research} onChange={(e) => updateAiSetup({ research: e.target.checked })} />
            <span>
              <strong>{tr("연구용 알고리즘 직접 선택")}</strong>
              <small>{tr("난이도 대신 지금까지 개발한 AI·연구 모델 중 하나를 상대로 지정해요. 끄면 위의 5단계 난이도로 돌아가요.")}</small>
            </span>
          </label>
          {setup.research && <ModelPicker value={setup.researchAlgorithm} onChange={(researchAlgorithm) => updateAiSetup({ researchAlgorithm })} />}
        </div>}
      </details>
    </SetupLayout>
  );
}

/* -------------------------------------------------------------- local setup -------------------------------------------------------------- */

function NameInputs({ from, to }: { from: number; to: number }) {
  const setup = useLocalSetup();
  return (
    <div className="name-grid">
      {Array.from({ length: to - from }, (_, k) => from + k).map((i) => (
        <label key={i}>
          <span>P{i + 1}</span>
          <input
            aria-label={tr("플레이어 {p0} 이름", { p0: i + 1 })}
            value={setup.names[i]}
            placeholder={defaultLocalName(i)}
            maxLength={24}
            onChange={(e) => {
              const names = [...setup.names];
              names[i] = e.target.value;
              updateLocalSetup({ names });
            }}
          />
        </label>
      ))}
    </div>
  );
}

export function LocalSetupScreen({ onBack, onStart }: { onBack: () => void; onStart: () => void }) {
  const setup = useLocalSetup();
  const many = setup.count > 4;
  const teamOn = teamModeEnabled();
  const teamPicked = teamOn && setup.team && setup.count === 4;
  const setCount = (n: number) => updateLocalSetup({ count: Math.min(MAX_LOCAL_PLAYERS, Math.max(2, Math.trunc(n) || 2)) });
  return (
    <SetupLayout title={tr("사람 vs 사람")} onBack={onBack} onStart={onStart}>
      <Segmented<number>
        label={tr("참가 인원")}
        value={many ? null : setup.count}
        options={[2, 3, 4].map((n) => ({ value: n, label: tr("{n}명", { n }) }))}
        onChange={setCount}
      />
      {teamOn && setup.count === 4 && (
        <Segmented<string>
          label={tr("경기 방식")}
          value={setup.team ? "team" : "solo"}
          options={[{ value: "solo", label: tr("개인전") }, { value: "team", label: tr("2:2 팀전") }]}
          onChange={(v) => updateLocalSetup({ team: v === "team" })}
        />
      )}
      {teamPicked && <p className="setup-note">{tr("1·3번째 이름이 A팀, 2·4번째 이름이 B팀이에요. 순서는 A1→B1→A2→B2로 입력한 대로 진행해요.")}</p>}
      {many && <p className="setup-note">{tr("고급 설정에서")} {setup.count}{tr("명으로 설정했어요.")}</p>}
      {!many && (
        <fieldset className="setup-field">
          <legend>{tr("플레이어 이름")}</legend>
          <NameInputs from={0} to={setup.count} />
        </fieldset>
      )}
      {duplicateNames(setup.names, setup.count) && <p className="setup-note">{tr("같은 이름은 “이름 (2)”처럼 구분해서 표시해요.")}</p>}
      {!teamPicked && <Segmented<LocalOrder>
        label={tr("시작 순서")}
        value={setup.order}
        options={[
          { value: "input", label: tr("입력한 순서") },
          { value: "random", label: tr("무작위") },
        ]}
        onChange={(order) => updateLocalSetup({ order })}
      />}
      <RulesField local={{ value: setup.rule13 ? "yahtzee-13" : "yacht-12", max: 4 }} />
      <details className="setup-advanced" open={many || undefined}>
        <summary>{tr("고급 설정 · 5~50명")}</summary>
        <div className="setup-field">
          <span className="setup-label" id="count-label">
            {tr("참가 인원 (2~")}{MAX_LOCAL_PLAYERS}{tr("명)")}
          </span>
          <div className="count-stepper">
            <button type="button" className="icon-button" aria-label={tr("인원 줄이기")} disabled={setup.count <= 2} onClick={() => setCount(setup.count - 1)}>
              <Minus size={16} />
            </button>
            <input
              type="number"
              aria-label={tr("참가 인원 직접 입력")}
              min={2}
              max={MAX_LOCAL_PLAYERS}
              value={setup.count}
              onChange={(e) => {
                if (e.target.value !== "") setCount(Number(e.target.value));
              }}
            />
            <button type="button" className="icon-button" aria-label={tr("인원 늘리기")} disabled={setup.count >= MAX_LOCAL_PLAYERS} onClick={() => setCount(setup.count + 1)}>
              <Plus size={16} />
            </button>
          </div>
        </div>
        {many && (
          <div className="setup-field">
            <div className="setup-row">
              <span className="setup-label">{tr("플레이어 이름")}</span>
              <button type="button" className="text-button" onClick={() => updateLocalSetup({ names: setup.names.map(() => "") })}>
                {tr("모두 기본 이름으로")}
              </button>
            </div>
            <div className="name-scroll">
              <NameInputs from={0} to={setup.count} />
            </div>
          </div>
        )}
        <p className="setup-note">{tr("인원을 줄였다가 다시 늘려도 입력한 이름은 유지돼요.")}</p>
      </details>
    </SetupLayout>
  );
}

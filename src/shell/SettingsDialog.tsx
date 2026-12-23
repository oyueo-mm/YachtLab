import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { CircleHelp, Dices, Globe, ImageIcon, ShieldCheck, Volume2 } from "lucide-react";
import { clearAttribution } from "../analytics/attribution";
import { statsSwitchOn, writeConsent } from "../analytics/consent";
import { resumePlayStats, setServerEnabled } from "../analytics/play-stats";
import { readAdConsent, subscribeAdConsent, writeAdConsent } from "../ads/consent";
import { adManager } from "../ads/runtime";
import { FullscreenToggle } from "./Chrome";
import { t } from "../i18n";
import { LOCALE_NAMES, SELECTABLE_LOCALES, chooseLocale, getLocale } from "../i18n/locale";
import { LegalNav } from "../legal/LegalNav";
import { useInstallOffer } from "../pwa/InstallGuide";
import { requestInstall } from "../pwa/install";
import { OPEN_SERVICE_INTRO_EVENT } from "../play/service-intro-event";
import { updateSettings, useSettings, webglAvailable, type DiceQuality, type FxQuality, type Settings } from "../settings";
import { playSfx, unlockAudio } from "../sound";
import { resetAllSplits } from "../ui/board-split";
import { requestGuide } from "../ui/Coach";
import { HELP_GUIDES } from "../ui/help-guides";
import { Segmented, Sheet, Slider, Switch } from "../ui/kit";
import { openShortcutHelp } from "../ui/shortcuts";

const percent = (v: number) => `${Math.round(v)}%`;

/** One setting: its name, a line only when the name alone does not tell what it does, and the control. */
function Item({ name, note, wide, children }: { name: string; note?: string; wide?: boolean; children: ReactNode }) {
  return <div className={wide ? "st-item wide" : "st-item"}><span><strong>{name}</strong>{note && <small>{note}</small>}</span>{children}</div>;
}

/** A volume and its switch are one line: the name turns the sound on or off, the bar sets how loud it is. */
function Volume({ name, on, value, onSwitch, onValue, disabled }: { name: string; on: boolean; value: number; onSwitch: (v: boolean) => void; onValue: (v: number) => void; disabled: boolean }) {
  return (
    <div className="st-volume" data-on={on && !disabled}>
      <strong>{name}</strong>
      <Slider label={name} value={Math.round(value * 100)} step={5} format={percent} disabled={disabled || !on} onChange={(v) => onValue(v / 100)} />
      <Switch label={name} checked={on} disabled={disabled} onChange={onSwitch} />
    </div>
  );
}

/**
 * Settings (DESIGN-REVIEW-1 final B, OWNER 12-22): one group on the screen at a time instead of one long list. The groups follow what a
 * player looks for: sound, game, screen, language, privacy, help. A list at the side on a wide screen, tabs on a phone (settings.css).
 * Changes save at once (this browser only).
 */
export function SettingsDialog({ open, onClose, inGame = false }: { open: boolean; onClose: () => void; inGame?: boolean }) {
  const s = useSettings();
  const ads = useSyncExternalStore(subscribeAdConsent, () => readAdConsent() === "granted", () => false);
  const install = useInstallOffer();
  const [tab, setTab] = useState("sound");
  const [reset, setReset] = useState(false);
  const touch = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
  const draws3d = !open || webglAvailable();
  const sound = (patch: Partial<Settings>) => { updateSettings(patch); unlockAudio(); };
  const leave = (then: () => void) => () => { onClose(); then(); };
  const dice: [DiceQuality, string][] = [["auto", t("shell.opt.auto")], ["3d-high", t("shell.quality.high")], ["3d", t("shell.quality.perf")], ["2.5d", t("shell.quality.simple")]];
  const fx: [FxQuality, string][] = [["auto", t("shell.opt.auto")], ["high", t("shell.fx.high")], ["low", t("shell.fx.low")]];

  const groups: { id: string; name: string; icon: ReactNode; body: () => ReactNode }[] = [
    { id: "sound", name: t("shell.sound"), icon: <Volume2 />, body: () => <>
      <Item name={t("shell.mute")}><Switch label={t("shell.mute")} checked={s.muted} onChange={(muted) => sound({ muted })} /></Item>
      <Volume name={t("shell.sfx")} on={s.sfx} value={s.volume} disabled={s.muted} onSwitch={(on) => { sound({ sfx: on }); if (on) playSfx("impact"); }} onValue={(volume) => { sound({ volume }); playSfx("impact"); }} />
      <Volume name={t("shell.bgm")} on={s.bgm} value={s.bgmVolume} disabled={s.muted} onSwitch={(bgm) => sound({ bgm })} onValue={(bgmVolume) => sound({ bgmVolume })} />
    </> },
    { id: "game", name: t("shell.nav.game"), icon: <Dices />, body: () => <>
      <Item name={t("shell.portrait")} wide>
        <Segmented label={t("shell.portrait")} value={s.portraitLayout} onChange={(portraitLayout) => updateSettings({ portraitLayout })} options={[{ value: "sheet", label: t("shell.portrait.sheet") }, { value: "dice", label: t("shell.portrait.dice") }]} />
      </Item>
      <Item name={t("settings.aiReactions.title")} wide>
        <Segmented label={t("settings.aiReactions.title")} value={s.aiReactions} onChange={(aiReactions) => updateSettings({ aiReactions })} options={[{ value: "off", label: t("settings.aiReactions.off") }, { value: "few", label: t("settings.aiReactions.few") }, { value: "normal", label: t("settings.aiReactions.normal") }]} />
      </Item>
      <Item name={t("shell.opponentFx")} note={t("shell.opponentFx.note")}><Switch label={t("shell.opponentFx")} checked={s.opponentFx} onChange={(opponentFx) => updateSettings({ opponentFx })} /></Item>
      {!touch && <Item name={t("shell.shortcuts")} note={t("shell.shortcuts.note")}><Switch label={t("shell.shortcuts")} checked={s.shortcuts} onChange={(shortcuts) => updateSettings({ shortcuts })} /></Item>}
    </> },
    { id: "screen", name: t("shell.screen"), icon: <ImageIcon />, body: () => <>
      <Item name={t("shell.dice.quality")} note={draws3d ? undefined : t("shell.dice.no3d")} wide>
        <Segmented label={t("shell.dice.quality")} value={s.diceQuality} onChange={(diceQuality) => updateSettings({ diceQuality })} options={dice.map(([value, label]) => ({ value, label, disabled: value.startsWith("3d") && !draws3d }))} />
      </Item>
      <Item name={t("shell.fx.quality")} wide><Segmented label={t("shell.fx.quality")} value={s.fxQuality} onChange={(fxQuality) => updateSettings({ fxQuality })} options={fx.map(([value, label]) => ({ value, label }))} /></Item>
      <Item name={t("shell.motion")}><Switch label={t("shell.motion")} checked={s.reducedEffects} onChange={(reducedEffects) => updateSettings({ reducedEffects })} /></Item>
      {!touch && <Item name={t("split.reset.title")}><button type="button" className="st-act" onClick={() => { resetAllSplits(); setReset(true); }}>{reset ? t("split.reset.done") : t("split.reset.button")}</button></Item>}
      {inGame && document.fullscreenEnabled && <Item name={t("shell.fullscreen")}><FullscreenToggle /></Item>}
    </> },
    { id: "language", name: t("settings.language.title"), icon: <Globe />, body: () => (
      <div className="st-languages" role="radiogroup" aria-label={t("settings.language.title")}>
        {SELECTABLE_LOCALES.map((l) => <button key={l} type="button" role="radio" lang={l} aria-checked={l === getLocale()} onClick={() => void chooseLocale(l)}>{LOCALE_NAMES[l]}</button>)}
      </div>) },
    // consent: what is sent, the age limit and what switching off deletes stay in full
    { id: "privacy", name: t("shell.privacy"), icon: <ShieldCheck />, body: () => <>
      <Item name={t("shell.stats")} note={t("shell.stats.note")}>
        <Switch label={t("shell.stats")} checked={statsSwitchOn(s.usageStats)} onChange={(v) => { writeConsent(v ? "granted" : "declined"); updateSettings({ usageStats: v }); if (v) void resumePlayStats(); else { setServerEnabled(false); clearAttribution(); } }} />
      </Item>
      {adManager.configured && <Item name={t("ads.settings.title")} note={t("ads.settings.note")}><Switch label={t("ads.settings.title")} checked={ads} onChange={(v) => writeAdConsent(v ? "granted" : "declined")} /></Item>}
      <LegalNav className="settings-legal" onNavigate={onClose} />
    </> },
    { id: "help", name: t("shell.help"), icon: <CircleHelp />, body: () => (
      <div className="st-links">
        <button type="button" onClick={leave(() => { location.hash = "learn"; })}>{t("help.learn")}</button>
        <button type="button" onClick={leave(() => window.dispatchEvent(new Event(OPEN_SERVICE_INTRO_EVENT)))}>{t("help.intro")}</button>
        {!touch && <button type="button" onClick={leave(openShortcutHelp)}>{t("shell.shortcuts.all")}</button>}
        {install && <button type="button" onClick={leave(requestInstall)}>{t("shell.app.install")}</button>}
        {!inGame && <><h3>{t("help.pages")}</h3>{HELP_GUIDES.map((g) => <button key={g.id} type="button" onClick={leave(() => { requestGuide(g.id); location.hash = g.route; })}>{t(g.title)}</button>)}</>}
      </div>) },
  ];
  return (
    <Sheet open={open} onClose={onClose} title={t("shell.settings")} className="settings-next">
      <div className="st-groups">
        {groups.map((g) => (
          <Fragment key={g.id}>
            <button type="button" className="st-tab" aria-expanded={g.id === tab} aria-controls={`st-${g.id}`} onClick={() => setTab(g.id)}>{g.icon}<span>{g.name}</span></button>
            {g.id === tab && <section className="st-panel" id={`st-${g.id}`} aria-label={g.name}>{g.body()}</section>}
          </Fragment>
        ))}
      </div>
    </Sheet>
  );
}

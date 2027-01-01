// Bundled Offline Vietnamese AAA Typography
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/chakra-petch/700-italic.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/700.css";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/jetbrains-mono/700.css";

import { SilverfangGame, type HudSnapshot } from "./game";
import { isMuted, setMuted } from "./audio";

const glCanvas = document.getElementById("gl-canvas") as HTMLCanvasElement;
const gameCanvas = document.getElementById("game-canvas") as HTMLCanvasElement;

const elTitleScreen = document.getElementById("title-screen") as HTMLDivElement;
const elHud = document.getElementById("hud") as HTMLDivElement;

const elHpFill = document.getElementById("hp-fill") as HTMLDivElement;
const elHpTrail = document.getElementById("hp-trail") as HTMLDivElement;
const elHpText = document.getElementById("hp-text") as HTMLSpanElement;
const elSoulWrap = document.querySelector(".soul-wrap") as HTMLDivElement;
const elSoulFill = document.getElementById("soul-fill") as HTMLDivElement;
const elSoulText = document.getElementById("soul-text") as HTMLSpanElement;
const elRelicStrip = document.getElementById("relic-strip") as HTMLDivElement;
const elWave = document.getElementById("wave-badge") as HTMLSpanElement;
const elScore = document.getElementById("score-val") as HTMLSpanElement;
const elKo = document.getElementById("ko-val") as HTMLSpanElement;

const elComboPanel = document.getElementById("combo-panel") as HTMLDivElement;
const elComboRank = document.getElementById("combo-rank") as HTMLDivElement;
const elComboCount = document.getElementById("combo-count") as HTMLDivElement;
const elComboLabel = document.getElementById("combo-label") as HTMLDivElement;

const elCallout = document.getElementById("callout-badge") as HTMLDivElement;
const elCalloutTitle = document.getElementById("callout-title") as HTMLDivElement;
const elCalloutSub = document.getElementById("callout-sub") as HTMLDivElement;

const elBossPanel = document.getElementById("boss-panel") as HTMLDivElement;
const elBossName = document.getElementById("boss-name") as HTMLSpanElement;
const elBossHpNum = document.getElementById("boss-hp-num") as HTMLSpanElement;
const elBossHpFill = document.getElementById("boss-hp-fill") as HTMLDivElement;

const elWaveBanner = document.getElementById("wave-banner") as HTMLDivElement;
const elWaveBannerSub = document.getElementById("wave-banner-sub") as HTMLDivElement;
const elWaveBannerTitle = document.getElementById("wave-banner-title") as HTMLDivElement;

const elSlotPunch = document.getElementById("slot-punch") as HTMLButtonElement;
const elSlotRush = document.getElementById("slot-rush") as HTMLButtonElement;
const elSlotParry = document.getElementById("slot-parry") as HTMLButtonElement;
const elSlotDash = document.getElementById("slot-dash") as HTMLButtonElement;
const elCdRush = document.getElementById("cd-rush") as HTMLDivElement;
const elCdParry = document.getElementById("cd-parry") as HTMLDivElement;
const elCdDash = document.getElementById("cd-dash") as HTMLDivElement;

const elSummonBtn = document.getElementById("btn-summon") as HTMLButtonElement;
const elSummonSub = document.getElementById("summon-sub") as HTMLElement;
const elUltBanner = document.getElementById("ultimate-banner") as HTMLDivElement;

const elRelicOverlay = document.getElementById("relic-overlay") as HTMLDivElement;
const elRelicMight = document.getElementById("relic-might") as HTMLButtonElement;
const elRelicHaste = document.getElementById("relic-haste") as HTMLButtonElement;
const elRelicDragon = document.getElementById("relic-dragon") as HTMLButtonElement;

const elPauseOverlay = document.getElementById("pause-overlay") as HTMLDivElement;
const elOverlay = document.getElementById("overlay") as HTMLDivElement;
const elOverlayStats = document.getElementById("overlay-stats") as HTMLParagraphElement;

const elBtnStart = document.getElementById("btn-start-game") as HTMLButtonElement;
const elBtnMoves = document.getElementById("btn-moves") as HTMLButtonElement;
const elBtnSound = document.getElementById("btn-sound") as HTMLButtonElement;
const elBtnFullscreen = document.getElementById("btn-fullscreen") as HTMLButtonElement;
const elBtnRestart = document.getElementById("btn-restart") as HTMLButtonElement;
const elBtnResume = document.getElementById("btn-resume") as HTMLButtonElement;
const elBtnPauseRestart = document.getElementById("btn-pause-restart") as HTMLButtonElement;
const elBtnPlayAgain = document.getElementById("btn-play-again") as HTMLButtonElement;

let prevCombo = 0;
let prevCalloutText = "";

function comboRankFor(c: number): string {
  if (c >= 35) return "SSS";
  if (c >= 24) return "SS";
  if (c >= 16) return "S";
  if (c >= 10) return "A";
  if (c >= 6) return "B";
  if (c >= 3) return "C";
  return "D";
}

function updateHud(s: HudSnapshot) {
  const isTitle = s.mode === "title";
  elTitleScreen.classList.toggle("hidden", !isTitle);
  elHud.classList.toggle("hidden", isTitle);

  if (isTitle) {
    elWaveBanner.classList.add("hidden");
    elUltBanner.classList.add("hidden");
    elRelicOverlay.classList.add("hidden");
    elPauseOverlay.classList.add("hidden");
    elOverlay.classList.add("hidden");
    return;
  }

  const hpPct = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100)).toFixed(1)}%`;
  elHpFill.style.width = hpPct;
  elHpTrail.style.width = hpPct;
  elHpText.textContent = `${s.hp} / ${s.maxHp}`;

  const soulPct = s.dragonActive
    ? `${Math.max(0, Math.min(100, (s.dragonTimeLeft / 12.6) * 100)).toFixed(1)}%`
    : `${s.soul}%`;
  elSoulFill.style.width = soulPct;
  const ready = !s.dragonActive && s.soul >= 100;
  elSoulWrap.classList.toggle("ready", ready);
  elSoulText.textContent = s.dragonActive
    ? `NGÂN LONG HỘ VỆ · ${s.dragonTimeLeft.toFixed(1)}s`
    : ready
      ? "LONG HỒN 100% · SẴN SÀNG [R]"
      : `LONG HỒN ${s.soul}%`;

  // Active Relic Pills
  const pills: string[] = [];
  if (s.relics.might > 0) pills.push(`<span class="relic-pill">CUỒNG BẠO ×${s.relics.might}</span>`);
  if (s.relics.haste > 0) pills.push(`<span class="relic-pill">THẦN TỐC ×${s.relics.haste}</span>`);
  if (s.relics.dragon > 0) pills.push(`<span class="relic-pill">LONG HỒN ×${s.relics.dragon}</span>`);
  if (pills.length > 0) {
    elRelicStrip.classList.remove("hidden");
    elRelicStrip.innerHTML = pills.join("");
  } else {
    elRelicStrip.classList.add("hidden");
  }

  elWave.textContent = `ĐỢT ${s.wave}`;
  elScore.textContent = s.score.toLocaleString("vi-VN");
  elKo.textContent = `${s.kills} · ${s.maxCombo} HIT`;

  elCdRush.style.height = `${Math.round(s.rushCooldownFrac * 100)}%`;
  elSlotRush.classList.toggle("cooling", s.rushCooldownFrac > 0.02);
  elCdParry.style.height = `${Math.round(s.parryCooldownFrac * 100)}%`;
  elSlotParry.classList.toggle("cooling", s.parryCooldownFrac > 0.02);
  elCdDash.style.height = `${Math.round(s.dashCooldownFrac * 100)}%`;
  elSlotDash.classList.toggle("cooling", s.dashCooldownFrac > 0.02);

  if (s.combo >= 2) {
    elComboPanel.classList.remove("hidden");
    const rank = comboRankFor(s.combo);
    elComboRank.textContent = rank;
    elComboRank.classList.toggle("rank-sss", rank === "SS" || rank === "SSS");
    elComboCount.textContent = `${s.combo} HIT`;
    elComboLabel.textContent = s.comboMoveName;
    if (s.combo !== prevCombo) {
      elComboPanel.classList.remove("pop");
      void elComboPanel.offsetWidth;
      elComboPanel.classList.add("pop");
      setTimeout(() => elComboPanel.classList.remove("pop"), 90);
    }
  } else {
    elComboPanel.classList.add("hidden");
  }
  prevCombo = s.combo;

  if (s.callout) {
    elCallout.classList.remove("hidden");
    elCallout.classList.toggle("tone-crimson", s.callout.tone === "crimson");
    if (s.callout.text !== prevCalloutText) {
      elCalloutTitle.textContent = s.callout.text;
      elCalloutSub.textContent = s.callout.sub;
      prevCalloutText = s.callout.text;
    }
  } else {
    elCallout.classList.add("hidden");
    prevCalloutText = "";
  }

  if (s.waveBanner && !s.ultBannerVisible && s.mode === "playing") {
    elWaveBanner.classList.remove("hidden");
    elWaveBanner.classList.toggle("boss-wave", s.waveBanner.isBoss);
    elWaveBannerSub.textContent = s.waveBanner.sub;
    elWaveBannerTitle.textContent = s.waveBanner.title;
  } else {
    elWaveBanner.classList.add("hidden");
  }

  if (s.boss) {
    elBossPanel.classList.remove("hidden");
    elBossPanel.classList.toggle("enraged", s.boss.enraged);
    elBossName.textContent = s.boss.enraged ? `${s.boss.name} · CUỒNG NỘ` : s.boss.name;
    elBossHpNum.textContent = `${s.boss.hp} / ${s.boss.maxHp}`;
    elBossHpFill.style.width = `${Math.max(0, (s.boss.hp / s.boss.maxHp) * 100).toFixed(1)}%`;
  } else {
    elBossPanel.classList.add("hidden");
  }

  elSummonBtn.classList.toggle("ready", ready);
  elSummonBtn.disabled = !ready;
  elSummonSub.textContent = s.dragonActive
    ? `Ngân Long đang chiến đấu (${s.dragonTimeLeft.toFixed(1)}s)`
    : ready
      ? "Bấm R hoặc click để gọi Rồng Bạc!"
      : `Đánh combo / Phản đòn tích Long Hồn (${s.soul}%)`;

  elUltBanner.classList.toggle("hidden", !s.ultBannerVisible);
  elRelicOverlay.classList.toggle("hidden", s.mode !== "relic");
  elPauseOverlay.classList.toggle("hidden", !s.paused || s.mode !== "playing");

  if (s.mode === "gameover") {
    elOverlay.classList.remove("hidden");
    elOverlayStats.textContent = `Đạt Đợt ${s.wave} · ${s.kills} Hạ gục · ${s.score.toLocaleString("vi-VN")} điểm · Max Combo ${s.maxCombo} Hit`;
  } else {
    elOverlay.classList.add("hidden");
  }
}

const game = new SilverfangGame(glCanvas, gameCanvas, updateHud);
game.start();

function bindHudClick(btn: HTMLButtonElement, fn: () => void) {
  btn.addEventListener("click", () => {
    btn.blur();
    fn();
  });
}

bindHudClick(elBtnStart, () => game.startNewGame());
bindHudClick(elSlotPunch, () => game.triggerPunchCombo());
bindHudClick(elSlotRush, () => game.triggerLunarRush());
bindHudClick(elSlotParry, () => game.triggerParry());
bindHudClick(elSlotDash, () => game.triggerDash());
bindHudClick(elSummonBtn, () => game.triggerDragonSummon());

bindHudClick(elRelicMight, () => game.selectRelic("might"));
bindHudClick(elRelicHaste, () => game.selectRelic("haste"));
bindHudClick(elRelicDragon, () => game.selectRelic("dragon"));

bindHudClick(elBtnMoves, () => game.togglePause());
bindHudClick(elBtnResume, () => game.togglePause());
bindHudClick(elBtnPauseRestart, () => game.startNewGame());
bindHudClick(elBtnFullscreen, () => game.toggleFullscreen());
bindHudClick(elBtnRestart, () => game.startNewGame());
bindHudClick(elBtnPlayAgain, () => game.startNewGame());
bindHudClick(elBtnSound, () => {
  const next = !isMuted();
  setMuted(next);
  elBtnSound.textContent = next ? "Âm: TẮT" : "Âm: BẬT";
});

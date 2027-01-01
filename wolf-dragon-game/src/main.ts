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

const elP1Rounds = document.getElementById("p1-rounds") as HTMLSpanElement;
const elP1Orb1 = document.getElementById("p1-orb-1") as HTMLElement;
const elP1Orb2 = document.getElementById("p1-orb-2") as HTMLElement;
const elBossRounds = document.getElementById("boss-rounds") as HTMLSpanElement;
const elBossOrb1 = document.getElementById("boss-orb-1") as HTMLElement;
const elBossOrb2 = document.getElementById("boss-orb-2") as HTMLElement;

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
const elBossPostureLabel = document.getElementById("boss-posture-label") as HTMLSpanElement;
const elBossPostureFill = document.getElementById("boss-posture-fill") as HTMLDivElement;

const elWaveBanner = document.getElementById("wave-banner") as HTMLDivElement;
const elWaveBannerSub = document.getElementById("wave-banner-sub") as HTMLDivElement;
const elWaveBannerTitle = document.getElementById("wave-banner-title") as HTMLDivElement;

const elSlotPunch = document.getElementById("slot-punch") as HTMLButtonElement;
const elSlotRush = document.getElementById("slot-rush") as HTMLButtonElement;
const elSlotParry = document.getElementById("slot-parry") as HTMLButtonElement;
const elSlotDash = document.getElementById("slot-dash") as HTMLButtonElement;
const elSlotEx = document.getElementById("slot-ex") as HTMLButtonElement;
const elCdRush = document.getElementById("cd-rush") as HTMLDivElement;
const elCdParry = document.getElementById("cd-parry") as HTMLDivElement;
const elCdDash = document.getElementById("cd-dash") as HTMLDivElement;

const elSummonBtn = document.getElementById("btn-summon") as HTMLButtonElement;
const elSummonTitle = document.getElementById("summon-title") as HTMLElement;
const elSummonSub = document.getElementById("summon-sub") as HTMLElement;
const elUltBanner = document.getElementById("ultimate-banner") as HTMLDivElement;
const elUltSub = document.getElementById("ult-sub") as HTMLDivElement;
const elUltTitle = document.getElementById("ult-title") as HTMLDivElement;

const elRelicOverlay = document.getElementById("relic-overlay") as HTMLDivElement;
const elRelicMight = document.getElementById("relic-might") as HTMLButtonElement;
const elRelicHaste = document.getElementById("relic-haste") as HTMLButtonElement;
const elRelicDragon = document.getElementById("relic-dragon") as HTMLButtonElement;

const elPauseOverlay = document.getElementById("pause-overlay") as HTMLDivElement;
const elOverlay = document.getElementById("overlay") as HTMLDivElement;
const elOverlayKicker = document.getElementById("overlay-kicker") as HTMLDivElement;
const elOverlayTitle = document.getElementById("overlay-title") as HTMLHeadingElement;
const elOverlayStats = document.getElementById("overlay-stats") as HTMLParagraphElement;

const elBtnStartDuel = document.getElementById("btn-start-duel") as HTMLButtonElement;
const elBtnStartSurvival = document.getElementById("btn-start-survival") as HTMLButtonElement;
const elBtnMoves = document.getElementById("btn-moves") as HTMLButtonElement;
const elBtnSound = document.getElementById("btn-sound") as HTMLButtonElement;
const elBtnFullscreen = document.getElementById("btn-fullscreen") as HTMLButtonElement;
const elBtnRestart = document.getElementById("btn-restart") as HTMLButtonElement;
const elBtnResume = document.getElementById("btn-resume") as HTMLButtonElement;
const elBtnSwitchDuel = document.getElementById("btn-switch-duel") as HTMLButtonElement;
const elBtnSwitchSurv = document.getElementById("btn-switch-surv") as HTMLButtonElement;
const elBtnPlayAgain = document.getElementById("btn-play-again") as HTMLButtonElement;
const elBtnOtherMode = document.getElementById("btn-other-mode") as HTMLButtonElement;

let prevCombo = 0;
let prevCalloutText = "";
let lastVariant: "duel" | "survival" = "duel";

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
  lastVariant = s.variant;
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

  // 3-Bar Fighting-Game EX/Super Meter (0..300%)
  const soulPct = s.dragonActive
    ? `${Math.max(0, Math.min(100, (s.dragonTimeLeft / 13.6) * 100)).toFixed(1)}%`
    : `${Math.min(100, (s.soul / 300) * 100).toFixed(1)}%`;
  elSoulFill.style.width = soulPct;
  const ready = !s.dragonActive && s.soul >= 100;
  const overdrive = !s.dragonActive && s.soul >= 200;
  elSoulWrap.classList.toggle("ready", ready);
  elSoulWrap.classList.toggle("overdrive", overdrive);
  elSoulText.textContent = s.dragonActive
    ? `${s.dragonSkillName} · ${s.dragonTimeLeft.toFixed(1)}s`
    : overdrive
      ? `LONG HỒN ${s.soul}% · OVERDRIVE [R]`
      : ready
        ? `LONG HỒN ${s.soul}% · EX [U] · LONG KỸ [R]`
        : `LONG HỒN ${s.soul}% / 300%`;

  // Duel Round Orbs vs Wave Badge
  const isDuel = s.variant === "duel";
  elP1Rounds.classList.toggle("hidden", !isDuel);
  elBossRounds.classList.toggle("hidden", !isDuel);
  elP1Orb1.classList.toggle("won", s.playerWins >= 1);
  elP1Orb2.classList.toggle("won", s.playerWins >= 2);
  elBossOrb1.classList.toggle("won", s.bossWins >= 1);
  elBossOrb2.classList.toggle("won", s.bossWins >= 2);
  elWave.textContent = isDuel ? `HIỆP ${s.duelRound} · BO3` : `ĐỢT ${s.wave}`;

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

  elScore.textContent = s.score.toLocaleString("vi-VN");
  elKo.textContent = `${s.kills} · ${s.maxCombo} HIT`;

  elCdRush.style.height = `${Math.round(s.rushCooldownFrac * 100)}%`;
  elSlotRush.classList.toggle("cooling", s.rushCooldownFrac > 0.02);
  elCdParry.style.height = `${Math.round(s.parryCooldownFrac * 100)}%`;
  elSlotParry.classList.toggle("cooling", s.parryCooldownFrac > 0.02);
  elCdDash.style.height = `${Math.round(s.dashCooldownFrac * 100)}%`;
  elSlotDash.classList.toggle("cooling", s.dashCooldownFrac > 0.02);

  const exReady = s.soul >= 35;
  elSlotEx.classList.toggle("ex-ready", exReady);
  elSlotEx.classList.toggle("cooling", !exReady);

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
    elCallout.classList.toggle("tone-gold", s.callout.tone === "gold");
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
    elBossPanel.classList.toggle("broken", s.boss.guardBroken);
    elBossName.textContent = s.boss.guardBroken
      ? `${s.boss.name} · PHÁ THẾ!`
      : s.boss.enraged
        ? `${s.boss.name} · CUỒNG NỘ`
        : s.boss.name;
    elBossHpNum.textContent = `${s.boss.hp} / ${s.boss.maxHp}`;
    elBossHpFill.style.width = `${Math.max(0, (s.boss.hp / s.boss.maxHp) * 100).toFixed(1)}%`;
    elBossPostureLabel.textContent = s.boss.guardBroken ? "PHÁ THẾ · CHÍ MẠNG 1.75×!" : `PHÁ THẾ ${s.boss.posture}%`;
    elBossPostureFill.style.width = `${s.boss.guardBroken ? 100 : s.boss.posture}%`;
  } else {
    elBossPanel.classList.add("hidden");
  }

  elSummonBtn.classList.toggle("ready", ready);
  elSummonBtn.classList.toggle("overdrive", overdrive);
  elSummonBtn.disabled = !ready;
  elSummonTitle.textContent = overdrive ? "OVERDRIVE NGÂN LONG" : "TRIỆU HỒI NGÂN LONG";
  elSummonSub.textContent = s.dragonActive
    ? `${s.dragonSkillName} (${s.dragonTimeLeft.toFixed(1)}s)`
    : overdrive
      ? "200% · Bấm R bung Đại Diệt Song Lốc + Thiên Thạch!"
      : ready
        ? "100% Sẵn sàng · Bấm R gọi Rồng Bạc!"
        : `Tích 100% Long Hồn (${s.soul}%)`;

  elUltBanner.classList.toggle("hidden", !s.ultBannerVisible);
  elUltSub.textContent = s.ultBannerSub;
  elUltTitle.textContent = s.ultBannerTitle;
  elRelicOverlay.classList.toggle("hidden", s.mode !== "relic");
  elPauseOverlay.classList.toggle("hidden", !s.paused || s.mode !== "playing");

  if (s.mode === "gameover" || s.mode === "victory") {
    elOverlay.classList.remove("hidden");
    const win = s.mode === "victory";
    elOverlayKicker.textContent = win ? "VÔ ĐỊCH NGUYỆT QUANG THÁNH ĐIỆN" : "TRẬN CHIẾN KẾT THÚC";
    elOverlayTitle.textContent = win ? "SILVERFANG ĐĂNG QUANG!" : "SILVERFANG GỤC NGÃ";
    elOverlayStats.textContent = isDuel
      ? `Đối kháng 1v1 (${s.playerWins} – ${s.bossWins}) · ${s.score.toLocaleString("vi-VN")} điểm · Max Combo ${s.maxCombo} Hit`
      : `Đạt Đợt ${s.wave} · ${s.kills} Hạ gục · ${s.score.toLocaleString("vi-VN")} điểm · Max Combo ${s.maxCombo} Hit`;
    elBtnOtherMode.textContent = isDuel ? "CHƠI ĐẤU TRƯỜNG ĐỢT" : "CHƠI ĐỐI KHÁNG 1v1";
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

bindHudClick(elBtnStartDuel, () => game.startNewGame("duel"));
bindHudClick(elBtnStartSurvival, () => game.startNewGame("survival"));
bindHudClick(elSlotPunch, () => game.triggerPunchCombo());
bindHudClick(elSlotRush, () => game.triggerLunarRush());
bindHudClick(elSlotParry, () => game.triggerParry());
bindHudClick(elSlotDash, () => game.triggerDash());
bindHudClick(elSlotEx, () => game.triggerExAssist());
bindHudClick(elSummonBtn, () => game.triggerDragonSummon());

bindHudClick(elRelicMight, () => game.selectRelic("might"));
bindHudClick(elRelicHaste, () => game.selectRelic("haste"));
bindHudClick(elRelicDragon, () => game.selectRelic("dragon"));

bindHudClick(elBtnMoves, () => game.togglePause());
bindHudClick(elBtnResume, () => game.togglePause());
bindHudClick(elBtnSwitchDuel, () => game.startNewGame("duel"));
bindHudClick(elBtnSwitchSurv, () => game.startNewGame("survival"));
bindHudClick(elBtnFullscreen, () => game.toggleFullscreen());
bindHudClick(elBtnRestart, () => game.startNewGame(lastVariant));
bindHudClick(elBtnPlayAgain, () => game.startNewGame(lastVariant));
bindHudClick(elBtnOtherMode, () => game.startNewGame(lastVariant === "duel" ? "survival" : "duel"));
bindHudClick(elBtnSound, () => {
  const next = !isMuted();
  setMuted(next);
  elBtnSound.textContent = next ? "Âm: TẮT" : "Âm: BẬT";
});

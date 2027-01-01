import { SilverfangGame, type HudSnapshot } from "./game";
import { isMuted, setMuted } from "./audio";

const glCanvas = document.getElementById("gl-canvas") as HTMLCanvasElement;
const gameCanvas = document.getElementById("game-canvas") as HTMLCanvasElement;

const elHpFill = document.getElementById("hp-fill") as HTMLDivElement;
const elHpTrail = document.getElementById("hp-trail") as HTMLDivElement;
const elHpText = document.getElementById("hp-text") as HTMLSpanElement;
const elSoulWrap = document.querySelector(".soul-wrap") as HTMLDivElement;
const elSoulFill = document.getElementById("soul-fill") as HTMLDivElement;
const elSoulText = document.getElementById("soul-text") as HTMLSpanElement;
const elWave = document.getElementById("wave-badge") as HTMLSpanElement;
const elScore = document.getElementById("score-val") as HTMLSpanElement;
const elKo = document.getElementById("ko-val") as HTMLSpanElement;

const elComboPanel = document.getElementById("combo-panel") as HTMLDivElement;
const elComboRank = document.getElementById("combo-rank") as HTMLDivElement;
const elComboCount = document.getElementById("combo-count") as HTMLDivElement;
const elComboLabel = document.getElementById("combo-label") as HTMLDivElement;

const elBossPanel = document.getElementById("boss-panel") as HTMLDivElement;
const elBossName = document.getElementById("boss-name") as HTMLSpanElement;
const elBossHpNum = document.getElementById("boss-hp-num") as HTMLSpanElement;
const elBossHpFill = document.getElementById("boss-hp-fill") as HTMLDivElement;

const elSummonBtn = document.getElementById("btn-summon") as HTMLButtonElement;
const elSummonSub = document.getElementById("summon-sub") as HTMLElement;
const elUltBanner = document.getElementById("ultimate-banner") as HTMLDivElement;

const elOverlay = document.getElementById("overlay") as HTMLDivElement;
const elOverlayStats = document.getElementById("overlay-stats") as HTMLParagraphElement;
const elBtnSound = document.getElementById("btn-sound") as HTMLButtonElement;
const elBtnFullscreen = document.getElementById("btn-fullscreen") as HTMLButtonElement;
const elBtnRestart = document.getElementById("btn-restart") as HTMLButtonElement;
const elBtnPlayAgain = document.getElementById("btn-play-again") as HTMLButtonElement;

let prevCombo = 0;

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
  const hpPct = `${Math.max(0, Math.min(100, (s.hp / s.maxHp) * 100)).toFixed(1)}%`;
  elHpFill.style.width = hpPct;
  elHpTrail.style.width = hpPct;
  elHpText.textContent = `${s.hp} / ${s.maxHp}`;

  const soulPct = s.dragonActive ? `${Math.max(0, Math.min(100, (s.dragonTimeLeft / 11.4) * 100)).toFixed(1)}%` : `${s.soul}%`;
  elSoulFill.style.width = soulPct;
  const ready = !s.dragonActive && s.soul >= 100;
  elSoulWrap.classList.toggle("ready", ready);
  elSoulText.textContent = s.dragonActive
    ? `NGÂN LONG HỘ VỆ · ${s.dragonTimeLeft.toFixed(1)}s`
    : ready
      ? "LONG HỒN 100% · SẴN SÀNG [R]"
      : `LONG HỒN ${s.soul}%`;

  elWave.textContent = `ĐỢT ${s.wave}`;
  elScore.textContent = s.score.toLocaleString("vi-VN");
  elKo.textContent = String(s.kills);

  // Combo Rank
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
      setTimeout(() => elComboPanel.classList.remove("pop"), 95);
    }
  } else {
    elComboPanel.classList.add("hidden");
  }
  prevCombo = s.combo;

  // Boss HUD
  if (s.boss) {
    elBossPanel.classList.remove("hidden");
    elBossName.textContent = s.boss.name;
    elBossHpNum.textContent = `${s.boss.hp} / ${s.boss.maxHp}`;
    elBossHpFill.style.width = `${Math.max(0, (s.boss.hp / s.boss.maxHp) * 100).toFixed(1)}%`;
  } else {
    elBossPanel.classList.add("hidden");
  }

  // Ultimate Summon button
  elSummonBtn.classList.toggle("ready", ready);
  elSummonBtn.disabled = !ready;
  elSummonSub.textContent = s.dragonActive
    ? `Ngân Long đang chiến đấu (${s.dragonTimeLeft.toFixed(1)}s)`
    : ready
      ? "Bấm R hoặc click để gọi Rồng Bạc!"
      : `Đánh combo tích Long Hồn (${s.soul}%)`;

  elUltBanner.classList.toggle("hidden", !s.ultBannerVisible);

  // Game Over
  if (s.gameOver) {
    elOverlay.classList.remove("hidden");
    elOverlayStats.textContent = `Đạt Đợt ${s.wave} · ${s.kills} Hạ gục · ${s.score.toLocaleString("vi-VN")} điểm · Max Combo ${s.maxCombo} Hit`;
  } else {
    elOverlay.classList.add("hidden");
  }
}

const game = new SilverfangGame(glCanvas, gameCanvas, updateHud);
game.start();

elSummonBtn.addEventListener("click", () => game.triggerDragonSummon());
elBtnFullscreen.addEventListener("click", () => game.toggleFullscreen());
elBtnRestart.addEventListener("click", () => game.reset());
elBtnPlayAgain.addEventListener("click", () => game.reset());
elBtnSound.addEventListener("click", () => {
  const next = !isMuted();
  setMuted(next);
  elBtnSound.textContent = next ? "Âm thanh: TẮT" : "Âm thanh: BẬT";
});

import { shiftDateISO, todayISO, toLocalISO } from "@/lib/format";
import type { Subject } from "@/types/axiom";

export interface ParsedTaskDraft {
  title: string;
  subjectId: string | null;
  subjectName: string | null;
  subjectColor: string | null;
  priority: number | null;
  estimatedMinutes: number | null;
  scheduledDate: string | null;
  recurrence: string | null;
}

function foldVi(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

function nextWeekdayISO(targetDow: number): string {
  // targetDow: 0=Sun, 1=Mon..6=Sat
  const now = new Date();
  let diff = (targetDow - now.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return toLocalISO(dt);
}

/**
 * Natural-language Vietnamese & universal smart task parser:
 *  - `#Toán` / `#maytinh` -> matches Subject
 *  - `!khẩn` / `!cao` / `!thấp` / `!4` / `!!!` -> Priority 1..4
 *  - `~90p` / `~1.5g` / `~1g30p` / `~2h` -> Estimated minutes
 *  - `@hômnay` / `@mai` / `@t2..t7` / `@cn` / `@dd/mm` -> Scheduled date
 *  - `+hằngngày` / `+t2-t6` / `+hằngtuần` / `+hằngtháng` -> Recurrence
 */
export function parseSmartTaskInput(raw: string, subjects: Subject[]): ParsedTaskDraft {
  const activeSubjects = subjects.filter((s) => !s.archived);
  let subjectId: string | null = null;
  let subjectName: string | null = null;
  let subjectColor: string | null = null;
  let priority: number | null = null;
  let estimatedMinutes: number | null = null;
  let scheduledDate: string | null = null;
  let recurrence: string | null = null;

  const tokens = raw.split(/\s+/);
  const kept: string[] = [];

  for (const tok of tokens) {
    if (!tok) continue;
    const folded = foldVi(tok);

    // 1. Subject tag (#...)
    if (tok.startsWith("#") && tok.length > 1) {
      const needle = foldVi(tok.slice(1));
      if (needle) {
        const match =
          activeSubjects.find((s) => foldVi(s.name).startsWith(needle)) ??
          activeSubjects.find((s) => foldVi(s.name).includes(needle));
        if (match) {
          subjectId = match.id;
          subjectName = match.name;
          subjectColor = match.color;
          continue;
        }
      }
    }

    // 2. Priority (!...)
    if (tok === "!!!" || tok === "!4" || (tok.startsWith("!") && (folded === "khan" || folded === "khancap" || folded === "urgent"))) {
      priority = 4;
      continue;
    }
    if (tok === "!!" || tok === "!3" || (tok.startsWith("!") && (folded === "cao" || folded === "high"))) {
      priority = 3;
      continue;
    }
    if (tok === "!2" || (tok.startsWith("!") && (folded === "tb" || folded === "trungbinh" || folded === "med"))) {
      priority = 2;
      continue;
    }
    if (tok === "!1" || (tok.startsWith("!") && (folded === "thap" || folded === "low"))) {
      priority = 1;
      continue;
    }

    // 3. Duration (~90p, ~1.5g, ~1g30p, ~2h)
    if (tok.startsWith("~") && tok.length > 1) {
      const body = tok.slice(1).toLowerCase();
      const hm = body.match(/^(\d+(?:\.\d+)?)[gh](?:(\d+)[pm]?)?$/);
      const pm = body.match(/^(\d+)[pm]$/);
      if (hm) {
        const hrs = parseFloat(hm[1]);
        const mins = hm[2] ? parseInt(hm[2], 10) : 0;
        estimatedMinutes = Math.max(5, Math.round(hrs * 60 + mins));
        continue;
      }
      if (pm) {
        estimatedMinutes = Math.max(5, parseInt(pm[1], 10));
        continue;
      }
    }

    // 4. Date (@mai, @homnay, @t2..t7, @cn, @dd/mm)
    if (tok.startsWith("@") && tok.length > 1) {
      const body = tok.slice(1);
      const f = foldVi(body);
      if (f === "homnay" || f === "hn" || f === "today") {
        scheduledDate = todayISO();
        continue;
      }
      if (f === "mai" || f === "ngaymai" || f === "tomorrow") {
        scheduledDate = shiftDateISO(todayISO(), 1);
        continue;
      }
      const dowMap: Record<string, number> = {
        cn: 0,
        chunhat: 0,
        t2: 1,
        t3: 2,
        t4: 3,
        t5: 4,
        t6: 5,
        t7: 6,
      };
      if (f in dowMap) {
        scheduledDate = nextWeekdayISO(dowMap[f]);
        continue;
      }
      const dm = body.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
      if (dm) {
        const day = parseInt(dm[1], 10);
        const month = parseInt(dm[2], 10);
        const year = dm[3] ? parseInt(dm[3], 10) : new Date().getFullYear();
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
          scheduledDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          continue;
        }
      }
    }

    // 5. Recurrence (+daily, +hangngay, +t2-t6, +hangtuan, +hangthang)
    if (tok.startsWith("+") && tok.length > 1) {
      const f = foldVi(tok.slice(1));
      if (f === "hangngay" || f === "ngay" || f === "daily") {
        recurrence = "daily";
        continue;
      }
      if (f === "t2t6" || f === "weekdays") {
        recurrence = "weekdays";
        continue;
      }
      if (f === "hangtuan" || f === "tuan" || f === "weekly") {
        recurrence = "weekly";
        continue;
      }
      if (f === "hangthang" || f === "thang" || f === "monthly") {
        recurrence = "monthly";
        continue;
      }
    }

    kept.push(tok);
  }

  return {
    title: kept.join(" ").trim(),
    subjectId,
    subjectName,
    subjectColor,
    priority,
    estimatedMinutes,
    scheduledDate,
    recurrence,
  };
}

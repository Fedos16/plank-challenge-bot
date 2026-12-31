<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api';
import type { FitnessFinalSummary, FitnessSummaryParticipant, GoalType, MuscleUnit } from '../types';
import { initials } from '../helpers';
import { GOAL_EMOJI, GOAL_LABEL, errorText, formatNum, hearts } from '../fitness';
import { openUserProfile } from '../nav';

const props = defineProps<{ challengeId: number }>();

const summary = ref<FitnessFinalSummary | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);

const medals = ['🥇', '🥈', '🥉'];

async function load() {
  loading.value = true;
  error.value = null;
  try {
    summary.value = await api.getFitnessSummary(props.challengeId);
  } catch (e) {
    error.value = errorText(e);
  } finally {
    loading.value = false;
  }
}

function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function fmtDateLong(iso: string, withYear = true): string {
  const opts: Intl.DateTimeFormatOptions = withYear
    ? { day: 'numeric', month: 'long', year: 'numeric' }
    : { day: 'numeric', month: 'long' };
  return new Date(`${iso}T00:00:00`).toLocaleDateString('ru-RU', opts).replace(/\s*г\.$/, '');
}

function rangeRu(start: string, end: string): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmtDateLong(start, !sameYear)} – ${fmtDateLong(end, true)}`;
}

function formatHoursMin(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

function metricUnit(goalType: GoalType | null, unit: MuscleUnit): string {
  if (unit === 'kg') return goalType === 'gain_muscle' ? 'кг мышц' : 'кг';
  return goalType === 'gain_muscle' ? '% мышц' : '% жира';
}

function bodyLine(r: FitnessSummaryParticipant): string {
  const b = r.body;
  if (!b) return '';
  const unit = metricUnit(r.goalType, b.unit);
  const gap = unit.startsWith('%') ? '' : ' ';
  const sign = b.delta > 0 ? '+' : b.delta < 0 ? '−' : '±';
  return `${formatNum(b.start)} → ${formatNum(b.current)}${gap}${unit} (${sign}${formatNum(Math.abs(b.delta))}${gap}${unit})`;
}

const finishers = computed(() => (summary.value?.participants ?? []).filter((p) => p.group === 'finisher'));
const outOfComp = computed(() =>
  (summary.value?.participants ?? []).filter((p) => p.group === 'out_of_competition'),
);
const eliminated = computed(() => (summary.value?.participants ?? []).filter((p) => p.group === 'eliminated'));

const totalHoursText = computed(() => {
  const min = summary.value?.totals.totalMinutes ?? 0;
  return `${Math.round(min / 60).toLocaleString('ru-RU')} ч`;
});

const totalKcalText = computed(() => {
  const kcal = summary.value?.totals.totalKcal ?? 0;
  if (kcal >= 10000) return `${Math.round(kcal / 1000)} тыс.`;
  return kcal.toLocaleString('ru-RU');
});

interface HighlightCard {
  key: string;
  label: [string, string];
  value: string;
  unit: string;
  winners: FitnessSummaryParticipant[];
}

const highlights = computed<HighlightCard[]>(() => {
  const all = summary.value?.participants ?? [];
  const fin = finishers.value;
  if (!all.length) return [];

  const pickMax = (list: FitnessSummaryParticipant[], fn: (r: FitnessSummaryParticipant) => number) => {
    const bestVal = Math.max(...list.map(fn));
    if (bestVal <= 0) return null;
    return { val: bestVal, winners: list.filter((r) => fn(r) === bestVal) };
  };

  const cards: HighlightCard[] = [];

  if (fin.length) {
    const bestGoal = pickMax(fin, (r) => r.progressPercent ?? 0);
    if (bestGoal) {
      cards.push({
        key: 'goal',
        label: ['Ближе всех', 'к цели'],
        value: `${bestGoal.val}%`,
        unit: 'пути к цели',
        winners: bestGoal.winners,
      });
    }
  }

  const mostWorkouts = pickMax(all, (r) => r.totalWorkouts);
  if (mostWorkouts) {
    cards.push({
      key: 'workouts',
      label: ['Больше всех', 'тренировок'],
      value: String(mostWorkouts.val),
      unit: plural(mostWorkouts.val, 'тренировка', 'тренировки', 'тренировок'),
      winners: mostWorkouts.winners,
    });
  }

  const mostMinutes = pickMax(all, (r) => r.totalMinutes);
  if (mostMinutes) {
    const hours = Math.round((mostMinutes.val / 60) * 10) / 10;
    cards.push({
      key: 'hours',
      label: ['Дольше всех', 'в зале'],
      value: formatNum(hours),
      unit: plural(Math.round(hours), 'час', 'часа', 'часов'),
      winners: mostMinutes.winners,
    });
  }

  const ironman = fin.filter((r) => r.livesLeft === r.livesTotal && r.livesTotal > 0);
  if (ironman.length) {
    cards.push({
      key: 'iron',
      label: ['Все недели', 'без потерь'],
      value: `${summary.value!.challenge.weeksTotal}/${summary.value!.challenge.weeksTotal}`,
      unit: 'недель закрыто',
      winners: ironman,
    });
  } else {
    const mostKcal = pickMax(all, (r) => r.totalKcal);
    if (mostKcal) {
      cards.push({
        key: 'kcal',
        label: ['Больше всех', 'сжёг'],
        value: mostKcal.val.toLocaleString('ru-RU'),
        unit: 'ккал',
        winners: mostKcal.winners,
      });
    }
  }

  return cards;
});

onMounted(load);
watch(() => props.challengeId, load);
</script>

<template>
  <div>
    <div v-if="loading" class="center">Загрузка итогов…</div>
    <div v-else-if="error || !summary" class="center">
      <div class="error-text">Не удалось загрузить итоги.</div>
      <div class="muted">{{ error }}</div>
      <button class="btn small" @click="load">Повторить</button>
    </div>

    <article v-else class="sheet">
      <!-- Шапка финиша -->
      <header class="mast">
        <span class="watermark" aria-hidden="true">{{ summary.challenge.weeksTotal }}</span>
        <div class="mast-top">
          <span class="kicker">Финиш челленджа</span>
          <span class="status-pill"><span class="dot" />Завершён</span>
        </div>
        <h1 class="title">{{ summary.challenge.title }}</h1>
        <div class="dates">
          {{ rangeRu(summary.challenge.startDate, summary.challenge.endDate) }} ·
          {{ summary.challenge.weeksTotal }}
          {{ plural(summary.challenge.weeksTotal, 'неделя', 'недели', 'недель') }}
        </div>
        <div
          v-if="summary.challenge.weighInEndDate && summary.challenge.weighInEndDate > summary.challenge.endDate"
          class="dates-note"
        >
          Тренировки до {{ fmtDateLong(summary.challenge.endDate, false) }} · финальные замеры до
          {{ fmtDateLong(summary.challenge.weighInEndDate, false) }}
        </div>
        <div class="timeline" :aria-label="`Пройдено ${summary.challenge.daysTotal} дней`">
          <div class="timeline-bar">
            <span class="timeline-fill" />
          </div>
          <div class="timeline-legend">
            <span>{{ summary.challenge.weeksTotal }} из {{ summary.challenge.weeksTotal }} {{ plural(summary.challenge.weeksTotal, 'недели', 'недель', 'недель') }}</span>
            <span>финиш</span>
          </div>
        </div>
      </header>

      <!-- Главный командный итог -->
      <section class="summary">
        <div class="lead">
          <span class="lead-num">{{ summary.totals.finishers }}</span>
          <span class="lead-of">из {{ summary.totals.inCompetition }}</span>
        </div>
        <p class="lead-text">дошли до финиша</p>
        <p class="lead-sub">
          <template v-if="summary.totals.avgProgressPct !== null">
            Средний прогресс финишёров — <b>{{ summary.totals.avgProgressPct }}%</b> к цели ·
          </template>
          итог по среднему {{ summary.totals.finalWeighInCount }} последних замеров
        </p>

        <dl class="figures">
          <div>
            <dd>{{ summary.totals.totalWorkouts }}</dd>
            <dt>{{ plural(summary.totals.totalWorkouts, 'тренировка', 'тренировки', 'тренировок') }}</dt>
          </div>
          <div>
            <dd>{{ totalHoursText }}</dd>
            <dt>в зачёте</dt>
          </div>
          <div>
            <dd>{{ totalKcalText }}</dd>
            <dt>ккал</dt>
          </div>
        </dl>
      </section>

      <!-- Дошли до финиша -->
      <section v-if="finishers.length" class="block">
        <h2 class="section-title">Дошли до финиша</h2>
        <div
          v-for="(r, i) in finishers"
          :key="r.participationId"
          class="entry"
          :class="{ me: r.isMe }"
          @click="openUserProfile(r.userId)"
        >
          <div class="entry-head">
            <span class="medal">{{ medals[i] ?? i + 1 }}</span>
            <img v-if="r.photoUrl" :src="r.photoUrl" class="pic" alt="" />
            <span v-else class="pic">{{ initials(r.name) }}</span>
            <span class="name">{{ r.name }}</span>
            <span v-if="r.isMe" class="me-tag">вы</span>
            <span class="lives">{{ hearts(r.livesLeft, r.livesTotal) }}</span>
          </div>

          <template v-if="r.progressPercent !== null">
            <div class="goal-line">
              <span>{{ r.goalType ? GOAL_EMOJI[r.goalType] : '🎯' }} {{ r.goalType ? GOAL_LABEL[r.goalType] : 'Цель' }}</span>
              <span class="goal-pct" :class="{ done: r.progressPercent >= 100 }">{{ r.progressPercent }}%</span>
            </div>
            <div class="bar-track">
              <span class="bar-fill" :style="{ width: Math.min(r.progressPercent, 100) + '%' }" />
            </div>
            <div v-if="bodyLine(r)" class="body-line">{{ bodyLine(r) }}</div>
          </template>
          <div v-else class="body-line">
            {{ r.goalType === 'custom' ? '🎯 Своя цель' : 'Цель не задана' }}
          </div>

          <div class="metrics">
            <span>🏋️ {{ r.totalWorkouts }} {{ plural(r.totalWorkouts, 'трен.', 'трен.', 'трен.') }}</span>
            <span>⏱ {{ formatHoursMin(r.totalMinutes) }}</span>
            <span>✅ {{ r.weeksPassed }}/{{ r.weeksTotal }} нед.</span>
          </div>
        </div>
      </section>

      <!-- Рекорды челленджа -->
      <section v-if="highlights.length" class="block">
        <h2 class="section-title">Рекорды челленджа</h2>
        <div class="bests">
          <div v-for="h in highlights" :key="h.key" class="best">
            <div class="best-label">
              <span v-for="line in h.label" :key="line">{{ line }}</span>
            </div>
            <div class="best-value">
              {{ h.value }}<span class="best-unit">{{ h.unit }}</span>
            </div>
            <div class="best-who">
              <template v-if="h.winners.length === 1">
                <img v-if="h.winners[0]!.photoUrl" :src="h.winners[0]!.photoUrl" class="best-pic" alt="" />
                <span v-else class="best-pic">{{ initials(h.winners[0]!.name) }}</span>
                <span class="best-name">{{ h.winners[0]!.name }}</span>
              </template>
              <span v-else class="best-name best-name-multi">{{ h.winners.map((w) => w.name).join(', ') }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Динамика по неделям -->
      <section v-if="summary.weeks.length > 1" class="block">
        <h2 class="section-title">Закрытие нормы по неделям</h2>
        <div class="weeks-chart">
          <div v-for="w in summary.weeks" :key="w.weekNumber" class="week-col">
            <div class="week-track">
              <div
                class="week-bar"
                :class="{ top: w.pct >= 85 }"
                :style="{ height: Math.max(w.pct, 6) + '%' }"
              />
            </div>
            <div class="week-lbl">{{ w.weekNumber }}</div>
          </div>
        </div>
      </section>

      <!-- Вне зачёта -->
      <section v-if="outOfComp.length" class="block">
        <h2 class="section-title">Вне зачёта</h2>
        <div
          v-for="r in outOfComp"
          :key="r.participationId"
          class="compact-row"
          :class="{ me: r.isMe }"
          @click="openUserProfile(r.userId)"
        >
          <img v-if="r.photoUrl" :src="r.photoUrl" class="pic" alt="" />
          <span v-else class="pic">{{ initials(r.name) }}</span>
          <div class="compact-info">
            <div class="compact-name">
              {{ r.name }}
              <span v-if="r.isMe" class="me-tag">вы</span>
            </div>
            <div class="compact-meta">
              {{ r.totalWorkouts }} {{ plural(r.totalWorkouts, 'тренировка', 'тренировки', 'тренировок') }}
              <template v-if="r.totalMinutes"> · {{ formatHoursMin(r.totalMinutes) }}</template>
              <template v-if="bodyLine(r)"> · {{ bodyLine(r) }}</template>
            </div>
          </div>
          <span v-if="r.progressPercent !== null" class="compact-pct">{{ r.progressPercent }}%</span>
        </div>
      </section>

      <!-- Выбыли из зачёта -->
      <section v-if="eliminated.length" class="block last-block">
        <h2 class="section-title">Выбыли по ходу челленджа</h2>
        <div
          v-for="r in eliminated"
          :key="r.participationId"
          class="compact-row muted-row"
          :class="{ me: r.isMe }"
          @click="openUserProfile(r.userId)"
        >
          <img v-if="r.photoUrl" :src="r.photoUrl" class="pic" alt="" />
          <span v-else class="pic">{{ initials(r.name) }}</span>
          <div class="compact-info">
            <div class="compact-name">
              {{ r.name }}
              <span v-if="r.isMe" class="me-tag">вы</span>
            </div>
            <div class="compact-meta">
              выбыл на {{ r.eliminatedAtWeekNumber }}-й нед. · {{ r.totalWorkouts }}
              {{ plural(r.totalWorkouts, 'трен.', 'трен.', 'трен.') }}
              <template v-if="bodyLine(r)"> · {{ bodyLine(r) }}</template>
            </div>
          </div>
          <span v-if="r.progressPercent !== null" class="compact-pct muted-pct">{{ r.progressPercent }}%</span>
        </div>
      </section>
    </article>
  </div>
</template>

<style scoped>
.sheet {
  position: relative;
  overflow: hidden;
  background: var(--secondary-bg);
  border-radius: var(--radius);
  padding: 22px 18px 24px;
}

/* ---------- шапка ---------- */
.mast {
  position: relative;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--rule);
}
.watermark {
  position: absolute;
  top: -22px;
  right: -10px;
  font-family: var(--display);
  font-weight: 800;
  font-size: 124px;
  line-height: 1;
  letter-spacing: -6px;
  color: var(--text);
  opacity: 0.06;
  pointer-events: none;
  user-select: none;
}
.mast-top {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.kicker {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hint);
}
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--bg);
  border: 1px solid var(--rule);
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
}
.status-pill .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
}
.title {
  position: relative;
  margin: 8px 0 4px;
  font-family: var(--display);
  font-weight: 800;
  font-size: 26px;
  line-height: 1.08;
  letter-spacing: -0.02em;
}
.dates {
  position: relative;
  font-size: 14px;
  color: var(--hint);
}
.dates-note {
  position: relative;
  margin-top: 4px;
  font-size: 12px;
  color: var(--hint);
}
.timeline {
  position: relative;
  margin-top: 14px;
}
.timeline-bar {
  position: relative;
  height: 4px;
  border-radius: 2px;
  background: var(--track);
}
.timeline-fill {
  position: absolute;
  inset: 0;
  border-radius: 2px;
  background: var(--green);
}
.timeline-legend {
  display: flex;
  justify-content: space-between;
  margin-top: 7px;
  font-size: 12px;
  color: var(--hint);
}

/* ---------- общий итог ---------- */
.summary {
  padding: 20px 0;
  border-bottom: 1px solid var(--rule);
}
.lead {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.lead-num {
  font-family: var(--display);
  font-weight: 800;
  font-size: 60px;
  line-height: 0.95;
  letter-spacing: -0.04em;
  color: var(--green);
}
.lead-of {
  font-family: var(--display);
  font-weight: 600;
  font-size: 22px;
  color: var(--hint);
}
.lead-text {
  margin: 8px 0 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
}
.lead-sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--hint);
}
.lead-sub b {
  color: var(--text);
  font-weight: 600;
}
.figures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 18px 0 0;
  border-top: 1px solid var(--rule);
}
.figures > div {
  padding: 12px 4px 0;
  text-align: center;
}
.figures > div + div {
  border-left: 1px solid var(--rule);
}
.figures dd {
  margin: 0;
  font-family: var(--display);
  font-weight: 700;
  font-size: 19px;
  line-height: 1.15;
}
.figures dt {
  margin-top: 3px;
  font-size: 12px;
  color: var(--hint);
}

/* ---------- разделы ---------- */
.block {
  padding: 20px 0;
  border-bottom: 1px solid var(--rule);
}
.block.last-block {
  border-bottom: none;
  padding-bottom: 0;
}
.section-title {
  margin: 0 0 12px;
  font-family: var(--body);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--hint);
}

/* ---------- финишёры ---------- */
.entry {
  padding: 14px 0 16px;
  border-bottom: 1px solid var(--rule);
  cursor: pointer;
}
.entry:first-of-type {
  padding-top: 4px;
}
.entry:last-of-type {
  border-bottom: none;
  padding-bottom: 0;
}
.entry.me {
  margin: 0 -18px;
  padding-left: 15px;
  padding-right: 18px;
  border-left: 3px solid var(--accent);
}
.entry-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.medal {
  width: 24px;
  text-align: center;
  font-size: 16px;
  font-weight: 700;
  color: var(--hint);
  flex: 0 0 auto;
}
.pic {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--button);
  color: var(--button-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  flex: 0 0 auto;
}
.name {
  font-weight: 700;
  font-size: 16px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.me-tag {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(255, 107, 53, 0.14);
  border: 1px solid rgba(255, 107, 53, 0.35);
  color: var(--accent);
}
.lives {
  margin-left: auto;
  font-size: 13px;
  white-space: nowrap;
}
.goal-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 10px;
  font-size: 13px;
  color: var(--hint);
}
.goal-pct {
  font-family: var(--display);
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
}
.goal-pct.done {
  color: var(--green);
}
.bar-track {
  height: 6px;
  border-radius: 3px;
  background: var(--track);
  overflow: hidden;
  margin-top: 6px;
}
.bar-fill {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: var(--green);
}
.body-line {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text);
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--hint);
}

/* ---------- рекорды ---------- */
.bests {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.best {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sm);
  padding: 13px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.best-label {
  display: flex;
  flex-direction: column;
  font-size: 12px;
  line-height: 1.25;
  color: var(--hint);
}
.best-value {
  font-family: var(--display);
  font-size: 24px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
}
.best-unit {
  display: block;
  margin-top: 4px;
  font-family: var(--body);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--hint);
}
.best-who {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: auto;
  padding-top: 4px;
}
.best-pic {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--button);
  color: var(--button-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  flex: 0 0 auto;
}
.best-name {
  font-size: 13px;
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.best-name-multi {
  white-space: normal;
  line-height: 1.25;
}

/* ---------- динамика по неделям ---------- */
.weeks-chart {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding-top: 4px;
}
.week-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}
.week-track {
  width: 100%;
  max-width: 20px;
  height: 64px;
  border-radius: 5px;
  background: var(--track);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.week-bar {
  width: 100%;
  border-radius: 5px;
  background: var(--text);
  opacity: 0.78;
}
.week-bar.top {
  background: var(--green);
  opacity: 1;
}
.week-lbl {
  font-size: 11px;
  color: var(--hint);
}

/* ---------- компактные списки ---------- */
.compact-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--rule);
  cursor: pointer;
}
.compact-row:last-of-type {
  border-bottom: none;
  padding-bottom: 0;
}
.compact-row.me {
  margin: 0 -18px;
  padding-left: 15px;
  padding-right: 18px;
  border-left: 3px solid var(--accent);
}
.compact-row.muted-row {
  opacity: 0.78;
}
.compact-info {
  flex: 1;
  min-width: 0;
}
.compact-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 15px;
}
.compact-meta {
  font-size: 12px;
  color: var(--hint);
  margin-top: 2px;
}
.compact-pct {
  font-family: var(--display);
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  flex: 0 0 auto;
}
.compact-pct.muted-pct {
  color: var(--hint);
}
</style>

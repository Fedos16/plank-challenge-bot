<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { api } from '../api';
import type { PlankSummary, PlankSummaryParticipant } from '../types';
import { formatMoney, initials } from '../helpers';
import { openUserProfile } from '../nav';

const props = defineProps<{ challengeId: number }>();

const summary = ref<PlankSummary | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);

const medals = ['🥇', '🥈', '🥉'];
const MONTH_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

async function load() {
  loading.value = true;
  error.value = null;
  try {
    summary.value = await api.getPlankSummary(props.challengeId);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Ошибка загрузки';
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

function rangeRu(start: string, end: string): string {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('ru-RU', opts).replace(/\s*г\.$/, '');
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  if (sameYear) {
    return `${fmt(start, { day: 'numeric', month: 'long' })} – ${fmt(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  }
  return `${fmt(start, { day: 'numeric', month: 'long', year: 'numeric' })} – ${fmt(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

function formatDuration(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

function monthLabel(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return MONTH_SHORT[m - 1] ?? ym;
}

interface HighlightCard {
  key: string;
  label: [string, string];
  value: string;
  unit: string;
  winners: PlankSummaryParticipant[];
}

/** Номинации челленджа — с поддержкой ничьих (если у двоих одинаковый рекорд). */
const highlights = computed<HighlightCard[]>(() => {
  const rows = summary.value?.participants ?? [];
  if (rows.length === 0) return [];

  const pickMax = (fn: (r: PlankSummaryParticipant) => number) => {
    const bestVal = Math.max(...rows.map(fn));
    if (bestVal <= 0) return null;
    return { val: bestVal, winners: rows.filter((r) => fn(r) === bestVal) };
  };

  const pickMin = (fn: (r: PlankSummaryParticipant) => number) => {
    const bestVal = Math.min(...rows.map(fn));
    return { val: bestVal, winners: rows.filter((r) => fn(r) === bestVal) };
  };

  const cards: HighlightCard[] = [];

  const mostDone = pickMax((r) => r.doneCount);
  if (mostDone) {
    cards.push({
      key: 'done',
      label: ['Больше всех', 'планок'],
      value: String(mostDone.val),
      unit: `из ${summary.value!.challenge.daysTotal}`,
      winners: mostDone.winners,
    });
  }

  const bestStreak = pickMax((r) => r.maxStreak);
  if (bestStreak) {
    cards.push({
      key: 'streak',
      label: ['Рекордная', 'серия'],
      value: String(bestStreak.val),
      unit: plural(bestStreak.val, 'день подряд', 'дня подряд', 'дней подряд'),
      winners: bestStreak.winners,
    });
  }

  const fewestMisses = pickMin((r) => r.missedCount);
  if (fewestMisses) {
    cards.push({
      key: 'discipline',
      label: ['Меньше всех', 'пропусков'],
      value: String(fewestMisses.val),
      unit: plural(fewestMisses.val, 'пропуск', 'пропуска', 'пропусков'),
      winners: fewestMisses.winners,
    });
  }

  const mostMinutes = pickMax((r) => r.totalMinutes);
  const finishStreak = pickMax((r) => r.finalStreak);
  const sameAsBest =
    finishStreak &&
    bestStreak &&
    finishStreak.val === bestStreak.val &&
    finishStreak.winners.length === bestStreak.winners.length &&
    finishStreak.winners.every((w, idx) => w.participationId === bestStreak.winners[idx]?.participationId);

  if (sameAsBest && mostMinutes) {
    cards.push({
      key: 'time',
      label: ['Дольше всех', 'в планке'],
      value: formatDuration(mostMinutes.val),
      unit: 'суммарно',
      winners: mostMinutes.winners,
    });
  } else if (finishStreak) {
    cards.push({
      key: 'finish',
      label: ['Серия на', 'финише'],
      value: String(finishStreak.val),
      unit: plural(finishStreak.val, 'день', 'дня', 'дней'),
      winners: finishStreak.winners,
    });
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
        <span class="watermark" aria-hidden="true">{{ summary.challenge.daysTotal }}</span>
        <div class="mast-top">
          <span class="kicker">Финиш челленджа</span>
          <span class="status-pill"><span class="dot" />Завершён</span>
        </div>
        <h1 class="title">{{ summary.challenge.title }}</h1>
        <div class="dates">
          {{ rangeRu(summary.challenge.startDate, summary.challenge.endDate) }} ·
          {{ summary.challenge.daysTotal }}
          {{ plural(summary.challenge.daysTotal, 'день', 'дня', 'дней') }}
        </div>
        <div class="timeline" :aria-label="`Пройдено ${summary.challenge.daysTotal} дней`">
          <div class="timeline-bar">
            <span class="timeline-fill" />
          </div>
          <div class="timeline-legend">
            <span>{{ summary.challenge.daysTotal }} из {{ summary.challenge.daysTotal }} дней</span>
            <span>финиш</span>
          </div>
        </div>
      </header>

      <!-- Главный командный итог -->
      <section class="summary">
        <div class="lead">
          <span class="lead-num">{{ summary.totals.totalPlanks.toLocaleString('ru-RU') }}</span>
        </div>
        <p class="lead-text">
          {{ plural(summary.totals.totalPlanks, 'планку сделала команда', 'планки сделала команда', 'планок сделала команда') }}
        </p>
        <p class="lead-sub">
          Это <b>{{ formatDuration(summary.totals.totalMinutes) }}</b> в планке
          <template v-if="summary.totals.perfectDays > 0">
            · <b>{{ summary.totals.perfectDays }}</b>
            {{ plural(summary.totals.perfectDays, 'день', 'дня', 'дней') }}, когда сдали все
          </template>
        </p>

        <dl class="figures">
          <div>
            <dd>{{ summary.totals.teamCompletionPct }}%</dd>
            <dt>дисциплина</dt>
          </div>
          <div>
            <dd>{{ summary.totals.finishers }}</dd>
            <dt>{{ plural(summary.totals.finishers, 'финишёр', 'финишёра', 'финишёров') }}</dt>
          </div>
          <div>
            <dd class="bank-val">{{ formatMoney(summary.totals.bank) }}</dd>
            <dt>общий банк</dt>
          </div>
        </dl>
      </section>

      <!-- Динамика по месяцам -->
      <section v-if="summary.months.length > 1" class="block">
        <h2 class="section-title">Динамика по месяцам</h2>
        <div class="months-chart">
          <div v-for="m in summary.months" :key="m.month" class="month-col">
            <div class="month-pct">{{ m.pct }}%</div>
            <div class="month-track">
              <div
                class="month-bar"
                :class="{ top: m.pct >= 95 }"
                :style="{ height: Math.max(m.pct, 6) + '%' }"
              />
            </div>
            <div class="month-lbl">{{ monthLabel(m.month) }}</div>
          </div>
        </div>
      </section>

      <!-- Результаты участников -->
      <section class="block">
        <h2 class="section-title">Результаты участников</h2>
        <div
          v-for="(r, i) in summary.participants"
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
            <span class="score">
              <b>{{ r.doneCount }}</b><span class="score-of">/{{ r.daysTotal }}</span>
            </span>
          </div>

          <div class="bar-row">
            <div class="bar-track">
              <span class="bar-fill" :style="{ width: Math.min(r.completionPct, 100) + '%' }" />
            </div>
            <span class="bar-pct">{{ r.completionPct }}%</span>
          </div>

          <div class="metrics">
            <span class="metric-fire">🔥 рекорд {{ r.maxStreak }}</span>
            <span>⏱ {{ formatDuration(r.totalMinutes) }}</span>
            <span v-if="r.freezesUsed">❄️ {{ r.freezesUsed }}</span>
            <span v-if="r.sickCount">🤒 {{ r.sickCount }}</span>
            <span>❌ {{ r.missedCount }}</span>
          </div>

          <div v-if="r.finesTotal > 0" class="finance">
            <span>Штрафы {{ formatMoney(r.finesTotal) }} · оплачено {{ formatMoney(r.paidTotal) }}</span>
            <span v-if="r.debt > 0" class="fin-pill debt">остаток {{ formatMoney(r.debt) }}</span>
            <span v-else class="fin-pill ok">оплачено</span>
          </div>
        </div>
      </section>

      <!-- Рекорды и номинации -->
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

      <!-- Банк и расчёты -->
      <section class="bank-footer">
        <div>
          <div class="bank-kicker">Итоговый банк</div>
          <div class="bank-sum">{{ formatMoney(summary.totals.bank) }}</div>
        </div>
        <div class="bank-meta">
          <div>Собрано: <b>{{ formatMoney(summary.totals.totalPaid) }}</b></div>
          <div v-if="summary.totals.totalDebt > 0">
            К доплате: <b>{{ formatMoney(summary.totals.totalDebt) }}</b>
          </div>
          <div v-else class="paid-all">Все штрафы закрыты</div>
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
  right: -12px;
  font-family: var(--display);
  font-weight: 800;
  font-size: 118px;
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
  font-size: 28px;
  line-height: 1.08;
  letter-spacing: -0.02em;
}
.dates {
  position: relative;
  font-size: 14px;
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
  color: var(--text);
}
.lead-text {
  margin: 8px 0 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
}
.lead-sub {
  margin: 6px 0 0;
  font-size: 14px;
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
  font-size: clamp(15px, 4.4vw, 18px);
  line-height: 1.15;
  white-space: nowrap;
}
.figures dd.bank-val {
  color: var(--link);
}
.figures dt {
  margin-top: 3px;
  font-size: 12px;
  color: var(--hint);
}

/* ---------- общие разделы ---------- */
.block {
  padding: 20px 0;
  border-bottom: 1px solid var(--rule);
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

/* ---------- динамика по месяцам ---------- */
.months-chart {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding-top: 4px;
}
.month-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.month-pct {
  font-size: 11px;
  font-weight: 600;
  color: var(--hint);
}
.month-track {
  width: 100%;
  max-width: 34px;
  height: 76px;
  border-radius: 8px;
  background: var(--track);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.month-bar {
  width: 100%;
  border-radius: 8px;
  background: var(--text);
  opacity: 0.82;
}
.month-bar.top {
  background: var(--green);
  opacity: 1;
}
.month-lbl {
  font-size: 12px;
  color: var(--hint);
}

/* ---------- участники ---------- */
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
.score {
  margin-left: auto;
  font-family: var(--display);
  font-size: 17px;
  white-space: nowrap;
}
.score-of {
  font-size: 13px;
  font-weight: 600;
  color: var(--hint);
}
.bar-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.bar-track {
  flex: 1;
  height: 6px;
  border-radius: 3px;
  background: var(--track);
  overflow: hidden;
}
.bar-fill {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: var(--green);
}
.bar-pct {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
  min-width: 36px;
  text-align: right;
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
  font-size: 13px;
  color: var(--hint);
}
.metric-fire {
  color: var(--accent);
  font-weight: 600;
}
.finance {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--hint);
}
.fin-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.fin-pill.debt {
  background: rgba(245, 166, 35, 0.15);
  border: 1px solid rgba(245, 166, 35, 0.45);
  color: #d98200;
}
.fin-pill.ok {
  background: rgba(46, 204, 113, 0.14);
  border: 1px solid rgba(46, 204, 113, 0.35);
  color: var(--green);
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
  font-size: clamp(20px, 5.5vw, 24px);
  font-weight: 800;
  line-height: 1.05;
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

/* ---------- итог банка ---------- */
.bank-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 18px;
}
.bank-kicker {
  font-size: 12px;
  color: var(--hint);
}
.bank-sum {
  font-family: var(--display);
  font-size: 24px;
  font-weight: 800;
  color: var(--link);
  line-height: 1.15;
  margin-top: 2px;
}
.bank-meta {
  text-align: right;
  font-size: 13px;
  color: var(--hint);
  line-height: 1.45;
}
.bank-meta b {
  color: var(--text);
  font-weight: 600;
}
.paid-all {
  color: var(--green);
  font-weight: 600;
}
</style>

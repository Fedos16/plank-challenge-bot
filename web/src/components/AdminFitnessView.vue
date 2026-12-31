<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '../api';
import type {
  AdminChallengeRow,
  AdminFitnessChallenge,
  AdminFitnessParticipant,
  AdminStartedParticipant,
  AdminStartResult,
  AdminWeekRow,
  IngestSync,
  Workout,
} from '../types';
import { confirmAction, haptic } from '../telegram';
import {
  daysBetweenISO,
  formatDateRu,
  formatDateTimeRu,
  formatDayHumanRu,
  formatTimeRu,
  todayISO,
  todayInZone,
} from '../helpers';
import {
  GOAL_EMOJI,
  GOAL_LABEL,
  SOURCE_LABEL,
  SPORT_EMOJI,
  UNIT_LABEL,
  VERDICT_LABEL,
  challengeDay,
  errorText,
  formatNum,
  groupWorkoutsByWeek,
  hearts,
  partsLabel,
  sportTitle,
  toWorkoutRows,
  weekSummary,
  workoutMeta,
  type WorkoutRow,
} from '../fitness';

const challenges = ref<AdminChallengeRow[]>([]);
const selectedId = ref<number | null>(null);
const settings = ref<AdminFitnessChallenge | null>(null);
/** Длительность в форме — строка: пустое поле означает бессрочный челлендж. */
const duration = ref('');
const people = ref<AdminFitnessParticipant[]>([]);
const creating = ref(false);
const loading = ref(true);

const draft = reactive({
  title: '',
  startDate: todayISO(),
  durationDays: '100',
  weeklyWorkouts: 3,
  lives: 3,
  minWorkoutMin: 20,
});

const toast = ref<string | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function showToast(msg: string, ok = true) {
  // пустое сообщение — тихий успех: действие было загрузкой, хвалить за неё незачем
  if (!msg) return;
  toast.value = msg;
  haptic(ok ? 'success' : 'error');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = null), 2600);
}
async function run(fn: () => Promise<void>, okMsg = 'Сохранено') {
  try {
    await fn();
    showToast(okMsg);
  } catch (e) {
    showToast(errorText(e), false);
  }
}

const fitness = computed(() => challenges.value.filter((c) => c.kind === 'fitness'));

async function loadList() {
  challenges.value = (await api.adminListChallenges()).rows;
}

async function select(id: number) {
  selectedId.value = id;
  creating.value = false;
  section.value = 'settings';
  moderating.value = null;
  weeks.value = [];
  startResult.value = null;
  const [s, p] = await Promise.all([api.adminGetFitness(id), api.adminFitnessParticipants(id)]);
  settings.value = s;
  duration.value = s.durationDays === null ? '' : String(s.durationDays);
  startDay.value = todayInZone(s.timezone);
  const today = todayInZone(s.timezone);
  finishDay.value = s.endDate ?? today;
  finishWeighInDay.value = s.weighInEndDate ?? today;
  people.value = p.rows;
}

function timelineText(c: AdminChallengeRow): string {
  if (c.phase === 'upcoming') return `старт ${formatDateRu(c.startDate)}`;
  if (c.phase === 'finished') return 'завершён';
  return c.daysTotal ? `день ${c.dayNumber} из ${c.daysTotal}` : `день ${c.dayNumber}`;
}

async function create() {
  await run(async () => {
    const created = await api.adminCreateFitness({
      title: draft.title,
      startDate: draft.startDate,
      durationDays: draft.durationDays === '' ? '' : Number(draft.durationDays),
      weeklyWorkouts: draft.weeklyWorkouts,
      lives: draft.lives,
      minWorkoutMin: draft.minWorkoutMin,
    });
    draft.title = '';
    await loadList();
    await select(created.id);
  }, 'Челлендж создан');
}

async function save() {
  const s = settings.value;
  if (!s) return;
  await run(async () => {
    settings.value = await api.adminUpdateFitness(s.id, {
      title: s.title,
      description: s.description,
      rulesText: s.rulesText,
      timezone: s.timezone,
      startDate: s.startDate,
      durationDays: duration.value === '' ? '' : Number(duration.value),
      weeklyWorkouts: s.weeklyWorkouts,
      lives: s.lives,
      minWorkoutMin: s.minWorkoutMin,
      maxWorkoutsPerDay: s.maxWorkoutsPerDay,
      weekCloseTime: s.weekCloseTime,
      chatId: s.chatId,
      chatThreadId: s.chatThreadId,
      joinOpen: s.joinOpen,
      isActive: s.isActive,
    });
    await loadList();
  });
}

// ---- Старт ----
const starting = ref(false);
const startResult = ref<AdminStartResult | null>(null);
/** С какого дня начать: по умолчанию сегодня, прошедший — если нажать вовремя забыли. */
const startDay = ref('');

// ---- Завершение ----
const finishing = ref(false);
const finishDay = ref('');
const finishWeighInDay = ref('');

async function finishNow() {
  const s = settings.value;
  if (!s || !finishDay.value || finishing.value) return;
  const weighDay = finishWeighInDay.value || finishDay.value;
  const question = `Завершить «${s.title}»? Тренировки зафиксируются по ${formatDateRu(finishDay.value)}, замеры — по ${formatDateRu(weighDay)}, лишние недели после финиша удалятся, а участникам откроется страница итогов.`;
  if (!(await confirmAction(question))) return;
  finishing.value = true;
  try {
    const res = await api.adminFinishFitness(s.id, {
      endDate: finishDay.value,
      weighInEndDate: weighDay,
    });
    settings.value = res.challenge;
    duration.value = res.challenge.durationDays === null ? '' : String(res.challenge.durationDays);
    await loadList();
    if (selectedId.value) people.value = (await api.adminFitnessParticipants(selectedId.value)).rows;
    const extra = res.removedWeeks ? ` · убрано лишних записей недель: ${res.removedWeeks}` : '';
    showToast(`Челлендж завершён — итоги открыты${extra}`);
  } catch (e) {
    showToast(errorText(e), false);
  } finally {
    finishing.value = false;
  }
}

async function reopenNow() {
  const s = settings.value;
  if (!s || finishing.value) return;
  if (!(await confirmAction('Снять отметку завершения? Страница итогов скроется до следующего нажатия «Завершить».'))) {
    return;
  }
  finishing.value = true;
  try {
    const res = await api.adminReopenFitness(s.id);
    settings.value = res.challenge;
    await loadList();
    showToast('Завершение отменено');
  } catch (e) {
    showToast(errorText(e), false);
  } finally {
    finishing.value = false;
  }
}

async function startNow() {
  const s = settings.value;
  const day = startDay.value;
  if (!s || !day || starting.value) return;
  const when = day === todayInZone(s.timezone) ? 'сегодня' : `с ${formatDateRu(day)}`;
  const question = `Начать челлендж ${when}? Всё до этого дня станет пробным периодом, стартовые замеры в целях пересчитаются.`;
  if (!(await confirmAction(question))) return;
  starting.value = true;
  try {
    const res = await api.adminStartFitness(s.id, day);
    settings.value = res.challenge;
    duration.value = res.challenge.durationDays === null ? '' : String(res.challenge.durationDays);
    startResult.value = res;
    await loadList();
    showToast('Челлендж стартовал');
  } catch (e) {
    showToast(errorText(e), false);
  } finally {
    starting.value = false;
  }
}

const START_METRIC: Record<AdminStartedParticipant['changes'][number]['metric'], string> = {
  weightKg: 'вес',
  bodyFat: 'жир',
  muscle: 'мышцы',
};

function startLine(p: AdminStartedParticipant): string {
  if (p.status === 'no_goal') return 'цели ещё нет';
  if (p.status === 'no_entries') return 'замеров до старта нет, старт прежний';
  if (p.status === 'target_reached') return 'от нового старта цель уже достигнута — старт прежний, цель надо поправить';
  if (p.status === 'joined_after_start') return 'вступил после дня старта — старт прежний, по замеру при вступлении';
  const moved = p.changes.filter((c) => c.before !== c.after);
  if (!moved.length) return 'старт не изменился';
  return moved.map((c) => `${START_METRIC[c.metric]} ${c.before ?? '—'} → ${c.after}`).join(', ');
}

async function setStatus(p: AdminFitnessParticipant, status: 'active' | 'left') {
  if (status === 'left' && !(await confirmAction(`Убрать ${p.name} из челленджа? Данные сохранятся.`))) return;
  await run(async () => {
    await api.adminUpdateParticipant(p.participationId, { status });
    if (selectedId.value) people.value = (await api.adminFitnessParticipants(selectedId.value)).rows;
    await loadList();
  }, status === 'left' ? 'Участник убран' : 'Участник возвращён');
}

// ---- Недели, жизни, модерация ----
type Section = 'settings' | 'people' | 'weeks';
const section = ref<Section>('settings');
const weeks = ref<{ weekNumber: number; rows: AdminWeekRow[] }[]>([]);
/** Чьи тренировки сейчас раскрыты для модерации. */
const moderating = ref<number | null>(null);
const moderated = ref<Workout[]>([]);
const syncsFor = ref<number | null>(null);
const syncs = ref<IngestSync[]>([]);

async function reloadGame() {
  const id = selectedId.value;
  if (!id) return;
  const [p, w] = await Promise.all([api.adminFitnessParticipants(id), api.adminFitnessWeeks(id)]);
  people.value = p.rows;
  weeks.value = w.weeks;
}

async function openSection(s: Section) {
  section.value = s;
  if (s !== 'settings') await run(reloadGame, '');
}

async function evaluateNow() {
  const id = selectedId.value;
  if (!id) return;
  try {
    const res = await api.adminEvaluate(id);
    await reloadGame();
    showToast(res.created ? `Подведено итогов: ${res.created}` : 'Новых закрытых недель нет');
  } catch (e) {
    showToast(errorText(e), false);
  }
}

async function sendWeekSummary() {
  const id = selectedId.value;
  if (!id || !(await confirmAction('Отправить в чат челленджа ссылку на отчёт текущей недели?'))) return;
  await run(() => api.adminSendWeekSummary(id).then(() => undefined), 'Сводка отправлена');
}

async function weekAction(row: AdminWeekRow, action: 'forgive' | 'unforgive' | 'recalc') {
  const id = selectedId.value;
  if (!id) return;
  const question =
    action === 'forgive'
      ? `Простить ${row.name} неделю ${row.weekNumber}? Жизнь за неё не снимется.`
      : action === 'unforgive'
        ? `Отменить прощение недели ${row.weekNumber} для ${row.name}?`
        : `Пересчитать неделю ${row.weekNumber} для ${row.name} по текущим тренировкам?`;
  if (!(await confirmAction(question))) return;
  await run(async () => {
    await api.adminWeekAction(id, row.id, action);
    await reloadGame();
  }, action === 'recalc' ? 'Пересчитано' : 'Сохранено');
}

async function reinstate(p: AdminFitnessParticipant) {
  const id = selectedId.value;
  if (!id) return;
  if (!(await confirmAction(`Вернуть ${p.name} в игру? Неделя выбывания и провалы после неё будут прощены.`))) return;
  await run(async () => {
    await api.adminReinstate(id, p.participationId);
    await reloadGame();
  }, 'Участник снова в игре');
}

async function setOutOfCompetition(p: AdminFitnessParticipant, outOfCompetition: boolean) {
  const id = selectedId.value;
  if (!id) return;
  const question = outOfCompetition
    ? `Перевести ${p.name} вне зачёта? Тренировки и цель останутся видны, но итогов недель и жизней не будет. После первого итога недели это уже не поменять.`
    : `Вернуть ${p.name} в зачёт? Недели будут подводиться, жизни — сгорать, как у всех.`;
  if (!(await confirmAction(question))) return;
  await run(async () => {
    await api.adminSetOutOfCompetition(id, p.participationId, outOfCompetition);
    people.value = (await api.adminFitnessParticipants(id)).rows;
  }, outOfCompetition ? 'Участник вне зачёта' : 'Участник в зачёте');
}

async function toggleModeration(p: AdminFitnessParticipant) {
  const id = selectedId.value;
  if (!id) return;
  if (moderating.value === p.participationId) {
    moderating.value = null;
    return;
  }
  await run(async () => {
    moderated.value = (await api.adminParticipantWorkouts(id, p.participationId)).workouts;
    moderating.value = p.participationId;
  }, '');
}

/** Итог недели участника, если она уже закрыта. */
function closedWeek(p: AdminFitnessParticipant, weekNumber: number): AdminWeekRow | undefined {
  return weeks.value
    .find((w) => w.weekNumber === weekNumber)
    ?.rows.find((r) => r.participationId === p.participationId);
}

/** Тренировки участника по неделям — как в его журнале, с итогом недели в шапке. */
const moderatedWeeks = computed(() => {
  const s = settings.value;
  const p = people.value.find((x) => x.participationId === moderating.value);
  if (!s || !p) return [];
  const today = challengeDay(new Date().toISOString(), s.timezone);
  const currentWeek = today < s.startDate ? 0 : Math.floor(daysBetweenISO(s.startDate, today) / 7) + 1;
  return groupWorkoutsByWeek(toWorkoutRows(moderated.value), s.startDate, s.timezone).map((g) => ({
    ...g,
    summary: weekSummary(closedWeek(p, g.weekNumber), g.weekNumber === currentWeek ? p.week : null),
  }));
});

/** После правки зачёта. Закрытая неделя — снимок: без пересчёта она не сняла бы и не вернула жизнь. */
async function afterModeration(id: number, p: AdminFitnessParticipant, weekNumber: number) {
  const closed = closedWeek(p, weekNumber);
  if (closed) await api.adminWeekAction(id, closed.id, 'recalc');
  moderated.value = (await api.adminParticipantWorkouts(id, p.participationId)).workouts;
  await reloadGame();
}

/** Какое занятие раскрыто на части: снять можно и одну часть, остальное останется в зачёте. */
const openKey = ref<number | null>(null);

/** Снять с зачёта одну часть занятия или вернуть её. */
async function toggleWorkoutPart(p: AdminFitnessParticipant, w: Workout, weekNumber: number) {
  const id = selectedId.value;
  if (!id) return;
  const exclude = w.verdict !== 'excluded';
  await run(async () => {
    await api.adminExcludeWorkout(id, w.id, exclude);
    await afterModeration(id, p, weekNumber);
  }, exclude ? 'Часть снята с зачёта' : 'Часть возвращена');
}

/** «Сегодня» в поясе челленджа — для дат «вчера», «пн, 21 сен», как в ленте и журнале. */
const modToday = computed(() => (settings.value ? todayInZone(settings.value.timezone) : todayISO()));

type Moderation = 'exclude' | 'include' | 'force' | 'unforce';

const MODERATION_TOAST: Record<Moderation, string> = {
  exclude: 'Тренировка отменена',
  include: 'Тренировка засчитана',
  force: 'Засчитана вручную',
  unforce: 'Ручной зачёт снят',
};

/**
 * Правка зачёта занятия целиком: у разрезанного часами занятия меняются все его записи.
 * «Засчитать» мимо правил — ручной зачёт одной записи: он и так засчитывает всё занятие.
 */
async function moderate(p: AdminFitnessParticipant, row: WorkoutRow, weekNumber: number, action: Moderation) {
  const id = selectedId.value;
  if (!id) return;
  await run(async () => {
    if (action === 'exclude' || action === 'include') {
      for (const w of row.items) await api.adminExcludeWorkout(id, w.id, action === 'exclude');
    } else if (action === 'force') {
      await api.adminForceCountWorkout(id, row.items[0]!.id, true);
    } else {
      for (const w of row.items.filter((x) => x.forceCounted)) await api.adminForceCountWorkout(id, w.id, false);
    }
    await afterModeration(id, p, weekNumber);
  }, MODERATION_TOAST[action]);
}

/** Последние выгрузки с телефона: видно, что приехало и включены ли нужные галочки. */
async function toggleSyncs(p: AdminFitnessParticipant) {
  const id = selectedId.value;
  if (!id) return;
  if (syncsFor.value === p.participationId) {
    syncsFor.value = null;
    return;
  }
  await run(async () => {
    syncs.value = (await api.adminParticipantSyncs(id, p.participationId)).syncs;
    syncsFor.value = p.participationId;
  }, '');
}

/** Короткая расшифровка сводки: что лежало в теле запроса. */
function summaryText(sync: IngestSync): string {
  const s = sync.summary as Record<string, unknown> | null;
  if (!s || typeof s !== 'object') return '';
  if (typeof s.shape === 'string') return String(s.shape);
  const metrics = s.metrics as Record<string, number> | undefined;
  if (metrics) {
    const names = Object.keys(metrics);
    return names.length ? 'метрики: ' + names.join(', ') : 'метрик нет';
  }
  const arrays = s.arrays as Record<string, number> | undefined;
  if (arrays) {
    const parts = Object.entries(arrays).map(([k, v]) => `${k}=${v}`);
    return parts.length ? parts.join(' · ') : 'массивов нет';
  }
  return '';
}

function progressText(p: AdminFitnessParticipant): string {
  const g = p.progress;
  if (!g?.unit) return '';
  const unit = UNIT_LABEL[g.unit];
  const v = (n: number | null) => (n === null ? '—' : formatNum(n));
  return `${v(g.start)} → ${v(g.current)} → ${v(g.target)} ${unit}`;
}

onMounted(async () => {
  try {
    await loadList();
    const first = fitness.value[0];
    if (first) await select(first.id);
    else creating.value = true;
  } catch (e) {
    showToast(errorText(e), false);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div v-if="loading" class="center">Загрузка…</div>

  <div v-else>
    <!-- Список фитнес-челленджей: их может быть несколько, в отличие от планки -->
    <div class="card">
      <h3>Фитнес-челленджи</h3>
      <div
        v-for="c in fitness"
        :key="c.id"
        class="row pick"
        :class="{ current: c.id === selectedId && !creating }"
        @click="select(c.id)"
      >
        <div class="name">{{ c.isActive ? '🏋️' : '💤' }} {{ c.title }}</div>
        <div class="meta">{{ timelineText(c) }} · {{ c.participants }} уч.</div>
      </div>
      <div v-if="!fitness.length" class="muted" style="margin-bottom: 10px">Пока ни одного — создайте первый.</div>
      <button class="btn secondary" style="margin-top: 10px" @click="creating = !creating">
        {{ creating ? 'Отмена' : '➕ Новый челлендж' }}
      </button>
    </div>

    <!-- Создание -->
    <div v-if="creating" class="card">
      <h3>Новый челлендж</h3>
      <label class="field"><span class="lbl">Название</span><input v-model="draft.title" placeholder="100 дней формы" /></label>
      <label class="field"><span class="lbl">Дата старта</span><input type="date" v-model="draft.startDate" /></label>
      <label class="field">
        <span class="lbl">Длительность, дней (пусто — бессрочный)</span>
        <input v-model="draft.durationDays" inputmode="numeric" />
      </label>
      <label class="field">
        <span class="lbl">Обязательных тренировок в неделю</span>
        <input type="number" min="1" max="7" v-model.number="draft.weeklyWorkouts" />
      </label>
      <label class="field">
        <span class="lbl">Жизней</span>
        <input type="number" min="1" max="9" v-model.number="draft.lives" />
      </label>
      <label class="field">
        <span class="lbl">Тренировка идёт в зачёт от, минут</span>
        <input type="number" min="1" v-model.number="draft.minWorkoutMin" />
      </label>
      <button class="btn" @click="create">Создать</button>
    </div>

    <!-- Настройки выбранного -->
    <template v-else-if="settings">
      <div class="subtabs">
        <button :class="{ active: section === 'settings' }" @click="openSection('settings')">Настройки</button>
        <button :class="{ active: section === 'people' }" @click="openSection('people')">Участники</button>
        <button :class="{ active: section === 'weeks' }" @click="openSection('weeks')">Недели</button>
      </div>

      <div v-if="section === 'settings' && (settings.canStart || startResult)" class="card">
        <h3>🏁 Старт</h3>
        <div class="muted" style="margin-bottom: 10px">
          Челлендж начнётся в выбранный день, а всё, что было раньше, станет пробным периодом: тренировки останутся
          в журнале без зачёта, итогов и потери жизней за него не будет. Дата окончания не изменится<template
            v-if="settings.endDate"> — {{ formatDateRu(settings.endDate) }}</template>. Стартовые замеры в целях
          пересчитаются: среднее по всем взвешиваниям за неделю до дня старта. Забыли нажать вовремя — выберите
          прошедший день, но не
          раньше {{ formatDateRu(settings.earliestStartDate) }}: иначе первая неделя уже закончилась бы.
        </div>
        <template v-if="settings.canStart">
          <label class="field">
            <span class="lbl">День старта</span>
            <input
              type="date"
              v-model="startDay"
              :min="settings.earliestStartDate"
              :max="todayInZone(settings.timezone)"
            />
          </label>
          <button class="btn" :disabled="starting || !startDay" @click="startNow">
            {{ starting ? 'Запускаем…' : '🏁 Старт' }}
          </button>
        </template>
        <div v-if="startResult" style="margin-top: 12px">
          <div v-for="p in startResult.participants" :key="p.name" class="start-row">
            <b>{{ p.name }}</b> <span class="muted">· {{ startLine(p) }}</span>
          </div>
        </div>
      </div>

      <div v-if="section === 'settings' && !settings.canStart" class="card">
        <h3>🏆 Завершение</h3>
        <template v-if="settings.finalized">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px">
            <span class="badge finished"><span class="dot" />Завершён</span>
            <span v-if="settings.finishedAt" class="muted">{{ formatDateTimeRu(settings.finishedAt) }}</span>
          </div>
          <div class="muted" style="margin-bottom: 12px">
            Тренировки по {{ formatDateRu(settings.endDate ?? '') }}
            <template v-if="settings.weighInEndDate">
              · финальные замеры по {{ formatDateRu(settings.weighInEndDate) }}
            </template>.
            Участникам открыта страница итогов.
          </div>
          <button class="btn secondary" :disabled="finishing" @click="reopenNow">
            {{ finishing ? 'Обновляем…' : 'Отменить завершение' }}
          </button>
        </template>
        <template v-else>
          <div class="muted" style="margin-bottom: 10px">
            Зафиксирует финальные даты, уберёт лишние недели после последнего дня тренировок (с возвратом жизней),
            закроет набор и откроет всем участникам страницу с итогами.
          </div>
          <label class="field">
            <span class="lbl">Последний день тренировок</span>
            <input type="date" v-model="finishDay" :min="settings.startDate" />
          </label>
          <label class="field">
            <span class="lbl">Последний день финальных замеров</span>
            <input type="date" v-model="finishWeighInDay" :min="finishDay || settings.startDate" />
          </label>
          <button class="btn" :disabled="finishing || !finishDay" @click="finishNow">
            {{ finishing ? 'Завершаем…' : '🏆 Всё, челлендж завершён' }}
          </button>
        </template>
      </div>

      <div v-if="section === 'settings'" class="card">
        <h3>Настройки</h3>
        <label class="field"><span class="lbl">Название</span><input v-model="settings.title" /></label>
        <label class="field"><span class="lbl">Описание</span><textarea v-model="settings.description" /></label>
        <label class="field"><span class="lbl">Текст правил</span><textarea v-model="settings.rulesText" style="min-height: 120px" /></label>
        <label class="field"><span class="lbl">Дата старта</span><input type="date" v-model="settings.startDate" /></label>
        <label class="field">
          <span class="lbl">Длительность, дней (пусто — бессрочный)</span>
          <input v-model="duration" inputmode="numeric" />
        </label>
        <div v-if="settings.endDate" class="muted" style="margin: -4px 0 12px">
          Последний день — {{ formatDateRu(settings.endDate) }}. Недели считаются 7-дневками от даты старта;
          на неполную последнюю неделю норма пропорционально меньше.
        </div>
        <label class="field">
          <span class="lbl">Обязательных тренировок в неделю</span>
          <input type="number" min="1" max="7" v-model.number="settings.weeklyWorkouts" />
        </label>
        <label class="field">
          <span class="lbl">❤️ Жизней (проваленная неделя снимает одну)</span>
          <input type="number" min="1" max="9" v-model.number="settings.lives" />
        </label>
        <label class="field">
          <span class="lbl">Тренировка идёт в зачёт от, минут</span>
          <input type="number" min="1" v-model.number="settings.minWorkoutMin" />
        </label>
        <label class="field">
          <span class="lbl">Сколько тренировок одного дня идёт в зачёт</span>
          <input type="number" min="1" max="3" v-model.number="settings.maxWorkoutsPerDay" />
        </label>
        <label class="field">
          <span class="lbl">Итог недели — на следующий день в (HH:mm)</span>
          <input v-model="settings.weekCloseTime" />
        </label>
        <div class="muted" style="margin: -4px 0 12px">
          Зазор после конца недели нужен, чтобы вечерняя тренировка успела досинхронизироваться с часов.
        </div>
        <label class="field"><span class="lbl">Часовой пояс</span><input v-model="settings.timezone" /></label>
        <label class="field"><span class="lbl">ID чата для сообщений</span><input v-model="settings.chatId" placeholder="напр. -1001234567890" /></label>
        <label class="field"><span class="lbl">ID топика</span><input v-model.number="settings.chatThreadId" inputmode="numeric" placeholder="пусто — общий чат" /></label>
        <div class="muted" style="margin: -4px 0 12px">
          Для группы с темами: напишите /chatid в нужном топике — бот ответит обоими ID.
        </div>
        <label class="field check">
          <input type="checkbox" v-model="settings.joinOpen" />
          <span class="lbl">Набор открыт — челлендж виден в «Ещё доступно»</span>
        </label>
        <label class="field check">
          <input type="checkbox" v-model="settings.isActive" />
          <span class="lbl">Челлендж активен</span>
        </label>
        <button class="btn" @click="save">Сохранить</button>
      </div>

      <div v-else-if="section === 'people'" class="card">
        <h3>Участники · {{ people.filter((p) => p.status === 'active').length }}</h3>
        <div v-for="p in people" :key="p.participationId" class="person">
          <div class="list-item">
            <div class="grow">
              <div style="font-weight: 600">
                {{ p.goalType ? GOAL_EMOJI[p.goalType] : '⏳' }} {{ p.name }}
                <span v-if="p.status !== 'active'" class="muted">· вышел</span>
              </div>
              <div class="muted">
                <template v-if="p.outOfCompetition">вне зачёта</template>
                <template v-else>{{ hearts(p.lives.left, p.lives.total) }}</template>
                <template v-if="p.lives.eliminated"> · выбыл на неделе {{ p.lives.eliminatedAtWeekNumber }}</template>
                <template v-else-if="p.week"> · {{ p.week.done }} из {{ p.week.required }} на неделе</template>
                · всего {{ p.totalCounted }}
              </div>
              <div class="muted">
                {{ p.goalType ? GOAL_LABEL[p.goalType] : 'цель не выбрана' }}
                <template v-if="typeof p.progress?.percent === 'number'"> · {{ p.progress.percent }}%</template>
                <template v-if="progressText(p)"> · {{ progressText(p) }}</template>
              </div>
            </div>
          </div>
          <div class="inline-actions">
            <button class="btn small secondary" @click="toggleModeration(p)">
              {{ moderating === p.participationId ? 'Скрыть тренировки' : 'Тренировки' }}
            </button>
            <button class="btn small secondary" @click="toggleSyncs(p)">
              {{ syncsFor === p.participationId ? 'Скрыть выгрузки' : 'Выгрузки' }}
            </button>
            <button v-if="p.lives.eliminated" class="btn small" @click="reinstate(p)">Вернуть в игру</button>
            <!-- режим выбирается до старта: после первого итога недели он заморожен -->
            <button
              v-if="settings.canStart && p.status === 'active'"
              class="btn small secondary"
              @click="setOutOfCompetition(p, !p.outOfCompetition)"
            >
              {{ p.outOfCompetition ? 'В зачёт' : 'Вне зачёта' }}
            </button>
            <button v-if="p.status === 'active'" class="btn small secondary" @click="setStatus(p, 'left')">Убрать</button>
            <button v-else class="btn small secondary" @click="setStatus(p, 'active')">Вернуть в челлендж</button>
          </div>

          <!-- Журнал выгрузок: последние обращения телефона к приёмнику -->
          <div v-if="syncsFor === p.participationId" class="moderation">
            <div v-for="s in syncs" :key="s.id" class="list-item">
              <div class="grow">
                <div>
                  {{ formatDateTimeRu(s.at) }} · {{ SOURCE_LABEL[s.provider] ?? s.provider }}
                  <span v-if="s.status !== 'ok'" class="muted">· тело не распознано</span>
                </div>
                <div class="muted">
                  тренировок {{ s.workouts }} (новых {{ s.workoutsCreated }}) ·
                  взвешиваний {{ s.measurements }} (новых {{ s.measurementsCreated }}) ·
                  {{ Math.round(s.bytes / 1024) }} КБ
                </div>
                <div v-if="summaryText(s)" class="muted">{{ summaryText(s) }}</div>
              </div>
            </div>
            <div v-if="!syncs.length" class="muted">Телефон ещё ничего не присылал.</div>
            <div class="muted" style="margin-top: 6px">
              Храним последние 10 выгрузок по каждому хабу. Если взвешиваний всегда ноль,
              а в сводке нет метрик веса — в приложении на телефоне не отмечены нужные галочки.
            </div>
          </div>

          <!-- Модерация: отменить тренировку («фейк» в планке) или засчитать вручную -->
          <div v-if="moderating === p.participationId" class="moderation">
            <div v-for="g in moderatedWeeks" :key="g.weekNumber" class="mod-week">
              <div class="week-head">
                <b>{{ g.weekNumber > 0 ? `Неделя ${g.weekNumber}` : 'Пробная неделя' }}</b>
                <span class="muted">{{ g.summary }}</span>
              </div>
              <!-- занятие одной строкой, как в ленте: кнопки действуют на все его записи -->
              <div v-for="w in g.items" :key="w.key" class="list-item">
                <div class="ico">{{ SPORT_EMOJI[w.sport] ?? '💪' }}</div>
                <div class="grow">
                  <div>
                    {{ w.title }}
                    <span class="verdict" :class="w.verdict">{{ VERDICT_LABEL[w.verdict] }}</span>
                  </div>
                  <div class="muted">
                    {{ formatDayHumanRu(challengeDay(w.startedAt, settings.timezone), modToday) }},
                    {{ formatTimeRu(w.startedAt) }} · {{ workoutMeta(w) }}
                  </div>
                  <button v-if="w.items.length > 1" class="parts-toggle" @click="openKey = openKey === w.key ? null : w.key">
                    {{ partsLabel(w.items.length) }} {{ openKey === w.key ? '▴' : '▾' }}
                  </button>
                  <div v-if="openKey === w.key" class="parts">
                    <div v-for="part in w.items" :key="part.id" class="part">
                      <span class="grow">{{ SPORT_EMOJI[part.sport] ?? '💪' }} {{ sportTitle(part) }} · {{ part.durationMin }} мин</span>
                      <span class="muted">{{ formatTimeRu(part.startedAt) }}</span>
                      <button class="btn small secondary" @click="toggleWorkoutPart(p, part, g.weekNumber)">
                        {{ part.verdict === 'excluded' ? 'Вернуть' : 'Отменить' }}
                      </button>
                    </div>
                  </div>
                  <div v-if="w.forceCounted" class="muted">Засчитана вручную</div>
                  <div v-if="w.verdict === 'duplicate'" class="muted">В зачёт идёт та же тренировка из другого источника</div>
                </div>
                <button v-if="w.verdict === 'excluded'" class="btn small" @click="moderate(p, w, g.weekNumber, 'include')">
                  ✅ Засчитать
                </button>
                <button v-else-if="w.forceCounted" class="btn small secondary" @click="moderate(p, w, g.weekNumber, 'unforce')">
                  Отменить
                </button>
                <button v-else-if="w.verdict === 'counted'" class="btn small secondary" @click="moderate(p, w, g.weekNumber, 'exclude')">
                  Отменить
                </button>
                <button v-else-if="w.verdict !== 'duplicate'" class="btn small" @click="moderate(p, w, g.weekNumber, 'force')">
                  ✅ Засчитать
                </button>
              </div>
            </div>
            <div v-if="!moderated.length" class="muted">Тренировок нет.</div>
            <div class="muted" style="margin-top: 6px">
              «Засчитать» проводит тренировку мимо минимальной длительности и лимита дня: для случаев,
              когда часы разрезали занятие или человек тренировался дважды. Итог уже закрытой недели
              пересчитывается сразу — вместе с жизнью, если от тренировки зависела норма.
            </div>
          </div>
        </div>
        <div v-if="!people.length" class="muted">Пока никто не вступил.</div>
      </div>

      <template v-else>
        <div class="card">
          <h3>Итоги недель</h3>
          <div class="muted" style="margin-bottom: 10px">
            Итог подводится сам — на следующий день после конца недели в {{ settings.weekCloseTime }}.
            Кнопка нужна, если не хочется ждать ближайшего прохода планировщика.
          </div>
          <button class="btn secondary" @click="evaluateNow">Подвести итоги сейчас</button>
          <div class="muted" style="margin: 14px 0 10px">
            В любой момент можно кинуть в чат ссылку на отчёт текущей недели: кто сколько сделал и
            сколько у кого жизней. Отчёт открывается прямо в Telegram, прошлая такая ссылка из чата
            удалится. После конца челленджа уйдёт отчёт последней недели.
          </div>
          <button class="btn secondary" :disabled="!settings.chatId" @click="sendWeekSummary">
            📣 Отправить сводку в чат
          </button>
          <div v-if="!settings.chatId" class="muted" style="margin-top: 6px">Сначала укажите ID чата в настройках.</div>
        </div>

        <div v-for="week in weeks" :key="week.weekNumber" class="card">
          <h3>Неделя {{ week.weekNumber }}</h3>
          <div v-for="r in week.rows" :key="r.id" class="person">
            <div class="list-item">
              <div class="grow">
                <div style="font-weight: 600">{{ r.name }}</div>
                <div class="muted">
                  {{ r.done }} из {{ r.required }} ·
                  <template v-if="r.outOfGame">вне зачёта</template>
                  <template v-else-if="r.status === 'passed'">✅ закрыта</template>
                  <template v-else-if="r.status === 'forgiven'">🤝 прощена{{ r.forgivenNote ? ` — ${r.forgivenNote}` : '' }}</template>
                  <template v-else>💔 минус жизнь</template>
                  <template v-if="r.upgraded"> · исправлена синхронизацией</template>
                </div>
              </div>
            </div>
            <div class="inline-actions">
              <button v-if="r.status === 'failed'" class="btn small" @click="weekAction(r, 'forgive')">Простить</button>
              <button v-if="r.status === 'forgiven'" class="btn small secondary" @click="weekAction(r, 'unforgive')">Отменить прощение</button>
              <button class="btn small secondary" @click="weekAction(r, 'recalc')">Пересчитать</button>
            </div>
          </div>
        </div>
        <div v-if="!weeks.length" class="card"><div class="muted">Закрытых недель пока нет.</div></div>
      </template>
    </template>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.pick {
  cursor: pointer;
}
.start-row {
  padding: 4px 0;
  font-size: 14px;
}
.pick.current .name {
  color: var(--link);
}
.person {
  padding-bottom: 10px;
  margin-bottom: 4px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.12);
}
.person:last-child {
  border-bottom: none;
  margin-bottom: 0;
  padding-bottom: 0;
}
.person .list-item {
  border-bottom: none;
  padding-bottom: 6px;
}
.moderation {
  margin-top: 8px;
  padding: 4px 10px 8px;
  border-radius: 10px;
  background: var(--bg);
}
.mod-week + .mod-week {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(128, 128, 128, 0.12);
}
.week-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-top: 6px;
}
.moderation .ico {
  font-size: 20px;
  line-height: 1.2;
}
.verdict {
  display: inline-block;
  margin-left: 4px;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 600;
  vertical-align: middle;
  background: rgba(128, 128, 128, 0.15);
  color: var(--hint);
}
.verdict.counted {
  background: rgba(46, 204, 113, 0.15);
  color: var(--green);
}
.verdict.excluded {
  background: rgba(231, 76, 60, 0.15);
  color: var(--red);
}
label.field.check {
  display: flex;
  align-items: center;
  gap: 10px;
}
label.field.check input {
  width: auto;
}
label.field.check .lbl {
  margin: 0;
}
</style>

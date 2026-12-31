<script setup lang="ts">
import { ref } from 'vue';
import type { AvailableChallenge, DayState, MyChallenge, PersonalSummary } from '../types';
import { STATE_LABEL, formatMoney } from '../helpers';
import { hearts } from '../fitness';

defineProps<{
  group: MyChallenge[];
  personal: PersonalSummary[];
  available: AvailableChallenge[];
  userName: string;
}>();
const emit = defineEmits<{
  (e: 'open-group', id: number): void;
  (e: 'open-fitness', id: number): void;
  (e: 'open-personal', id: number): void;
  (e: 'create', title: string): void;
  (e: 'join', id: number): void;
}>();

const KIND_EMOJI: Record<string, string> = { fitness: '🏋️ ' };

const newTitle = ref('');
function create() {
  const t = newTitle.value.trim();
  if (!t) return;
  emit('create', t);
  newTitle.value = '';
}

/** В группе взвешиваний состояния дня нет — карточка рисуется по-другому. */
function dayState(c: MyChallenge): DayState {
  return c.todayState ?? 'pending';
}

function weekDone(c: MyChallenge): boolean {
  const week = c.fitness?.week;
  return !!week && week.done >= week.required;
}

function fitnessDay(c: MyChallenge): string {
  const f = c.fitness;
  if (!f) return '';
  if (f.phase === 'upcoming') return 'Скоро старт';
  if (f.phase === 'finished') return f.daysTotal ? `${f.daysTotal} дн.` : 'Завершён';
  return f.daysTotal ? `День ${f.dayNumber} из ${f.daysTotal}` : `День ${f.dayNumber}`;
}

</script>

<template>
  <div>
    <h2 style="margin: 4px 0 14px">Мои челленджи</h2>

    <template v-for="c in group" :key="'g' + c.id">
      <!-- Фитнес: день из скольких и прогресс к личной цели -->
      <div
        v-if="c.kind === 'fitness'"
        class="card challenge-card"
        @click="$emit('open-fitness', c.id)"
      >
        <div class="challenge-card-head">
          <div class="challenge-title">🏋️ {{ c.title }}</div>
          <span v-if="c.fitness?.phase === 'finished' && !c.fitness.eliminated" class="badge finished">
            <span class="dot" />Завершён
          </span>
          <span v-else-if="c.fitness && !c.fitness.hasGoal" class="badge pending">Выбрать цель</span>
          <span v-else-if="c.fitness?.eliminated" class="badge missed">Выбыл</span>
          <span v-else-if="c.fitness?.week" class="badge" :class="weekDone(c) ? 'done' : 'pending'">
            {{ c.fitness.week.done }} из {{ c.fitness.week.required }}
          </span>
        </div>
        <div class="muted">{{ c.description }}</div>
        <div class="challenge-card-meta">
          <span>{{ fitnessDay(c) }}</span>
          <span v-if="c.fitness?.outOfCompetition">вне зачёта</span>
          <span v-else-if="c.fitness">{{ hearts(c.fitness.livesLeft, c.fitness.livesTotal) }}</span>
          <span v-if="typeof c.fitness?.progressPercent === 'number'" class="fire">
            🎯 {{ c.fitness.progressPercent }}%
          </span>
          <span class="chev">›</span>
        </div>
      </div>

      <!-- Планка: состояние дня (или итоги, если завершён), серия, банк -->
      <div v-else-if="c.kind === 'plank'" class="card challenge-card" @click="$emit('open-group', c.id)">
        <div class="challenge-card-head">
          <div class="challenge-title">{{ c.title }}</div>
          <span v-if="c.phase === 'finished'" class="badge finished">
            <span class="dot" />Завершён
          </span>
          <span v-else :class="'badge ' + dayState(c)">{{ STATE_LABEL[dayState(c)] }}</span>
        </div>
        <div class="muted">{{ c.description }}</div>
        <div class="challenge-card-meta">
          <span>{{ c.phase === 'finished' ? `${c.daysTotal ?? c.dayNumber} дн.` : `День ${c.dayNumber}` }}</span>
          <span class="fire">🔥 {{ c.currentStreak ?? 0 }}</span>
          <span>💰 {{ formatMoney(c.bank ?? 0) }}</span>
          <span class="chev">›</span>
        </div>
      </div>
    </template>

    <!-- Личные -->
    <h3 v-if="personal.length" style="margin: 18px 0 8px">Личные</h3>
    <div
      v-for="c in personal"
      :key="'p' + c.id"
      class="card challenge-card"
      @click="$emit('open-personal', c.id)"
    >
      <div class="challenge-card-head">
        <div class="challenge-title">💪 {{ c.title }}</div>
        <span class="fire">🔥 {{ c.currentStreak }}</span>
      </div>
      <div class="challenge-card-meta">
        <span>сегодня: {{ c.todayReps }} ({{ c.todaySets }} подх.)</span>
        <span>всего: {{ c.totalReps }} {{ c.unit }}</span>
        <span class="chev">›</span>
      </div>
    </div>

    <!-- Куда можно вступить -->
    <template v-if="available.length">
      <h3 style="margin: 18px 0 8px">Ещё доступно</h3>
      <div v-for="c in available" :key="'a' + c.id" class="card">
        <div class="challenge-card-head">
          <div class="challenge-title">{{ KIND_EMOJI[c.kind] ?? '' }}{{ c.title }}</div>
        </div>
        <div class="muted">{{ c.description }}</div>
        <button class="btn" style="margin-top: 10px" @click="$emit('join', c.id)">Участвовать</button>
      </div>
    </template>

    <!-- Создать личный -->
    <div class="card">
      <h3>➕ Новый личный челлендж</h3>
      <div class="muted">
        Например: Подтягивания, Отжимания. Логируешь подходы и повторения — только для себя.
      </div>
      <input
        v-model="newTitle"
        placeholder="Название упражнения"
        style="margin-top: 10px"
        @keyup.enter="create"
      />
      <button class="btn" style="margin-top: 8px" @click="create">Создать</button>
    </div>
  </div>
</template>

<style scoped>
.challenge-card {
  cursor: pointer;
  transition: transform 0.05s ease;
}
.challenge-card:active {
  transform: scale(0.99);
}
.challenge-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.challenge-title {
  font-family: var(--display);
  font-size: 16px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
}
.challenge-card-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 10px;
  font-size: 13px;
  color: var(--hint);
}
.challenge-card-meta .chev {
  margin-left: auto;
  font-size: 22px;
  color: var(--hint);
}
</style>

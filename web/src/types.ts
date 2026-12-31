export interface ChallengePublic {
  id: number;
  kind: string;
  title: string;
  description: string;
  rulesText: string;
  timezone: string;
  startDate: string;
  endDate: string | null;
  daysTotal: number | null;
  phase: ChallengePhase;
  finalized: boolean;
  finishedAt: string | null;
  dayNumber: number;
  dailyDeadline: string;
  sickDeadline: string;
  minDurationSec: number;
  fineAmount: number;
  fakeFineMultiplier: number;
  freezeEveryDays: number;
  maxFreezes: number;
  bank: number;
}

export type DayState =
  | 'done'
  | 'late'
  | 'fake'
  | 'rejected'
  | 'sick'
  | 'frozen'
  | 'missed'
  | 'pending';


export type ChallengePhase = 'upcoming' | 'running' | 'finished';

export interface FitnessSummary {
  dayNumber: number;
  daysTotal: number | null;
  phase: ChallengePhase;
  finalized: boolean;
  hasGoal: boolean;
  progressPercent: number | null;
  outOfCompetition: boolean;
  livesLeft: number;
  livesTotal: number;
  eliminated: boolean;
  week: { done: number; required: number } | null;
}

export interface MyChallenge {
  id: number;
  key: string;
  /** plank — планка со штрафами, fitness — тренировки и цели */
  kind: string;
  title: string;
  description: string;
  dayNumber: number;
  daysTotal: number | null;
  endDate: string | null;
  phase: ChallengePhase;
  finalized: boolean;
  todayState?: DayState;
  currentStreak?: number;
  bank?: number;
  fitness?: FitnessSummary;
}

export interface AvailableChallenge {
  id: number;
  key: string;
  kind: string;
  title: string;
  description: string;
}

export interface MyChallengesResponse {
  user: { name: string; username: string | null; photoUrl: string | null; isAdmin: boolean };
  challenges: MyChallenge[];
  available: AvailableChallenge[];
}

export interface SickResult {
  ok: boolean;
  valid: boolean;
  day: string;
  sickDeadline: string;
}

export interface PersonalSummary {
  id: number;
  title: string;
  unit: string;
  todayReps: number;
  todaySets: number;
  currentStreak: number;
  totalReps: number;
}

export interface PersonalDetail {
  id: number;
  title: string;
  unit: string;
  today: { day: string; totalReps: number; sets: { id: number; reps: number }[] };
  streak: number;
  totals: { totalReps: number; totalSets: number; daysActive: number; bestDayReps: number };
  history: { day: string; totalReps: number; setCount: number }[];
}

export interface Profile {
  user: { name: string; username: string | null; photoUrl: string | null };
  isAdmin: boolean;
  challenge: {
    id: number;
    title: string;
    dayNumber: number;
    daysTotal: number | null;
    startDate: string;
    endDate: string | null;
    phase: ChallengePhase;
    finalized: boolean;
  };
  todayState: DayState;
  streak: { current: number; max: number };
  totals: { done: number; late: number; missed: number; sick: number; finesTotal: number };
  freezes: {
    enabled: boolean;
    available: number;
    used: number;
    earned: number;
    max: number;
    everyDays: number;
    daysToNext: number | null;
    canUse: boolean;
  };
}

export interface FreezeUsage {
  day: string;
  earnedDay: string;
  createdAt: string;
}

export interface FreezableDay {
  day: string;
  dayNumber: number;
}

export interface FreezeOverview {
  enabled: boolean;
  everyDays: number;
  max: number;
  earned: number;
  used: number;
  available: number;
  grants: string[];
  usages: FreezeUsage[];
  daysToNext: number | null;
  runLength: number;
  earliestUsableDay: string | null;
  freezableDays: FreezableDay[];
}

export interface LeaderboardRow {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  photoUrl: string | null;
  currentStreak: number;
  maxStreak: number;
  doneCount: number;
}

export interface PlankSummaryMonth {
  month: string;
  done: number;
  possible: number;
  pct: number;
}

export interface PlankSummaryParticipant {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  photoUrl: string | null;
  isMe: boolean;
  doneCount: number;
  daysTotal: number;
  completionPct: number;
  totalMinutes: number;
  maxStreak: number;
  finalStreak: number;
  sickCount: number;
  freezesUsed: number;
  missedCount: number;
  finesTotal: number;
  paidTotal: number;
  debt: number;
}

export interface PlankSummary {
  challenge: {
    id: number;
    title: string;
    startDate: string;
    endDate: string;
    daysTotal: number;
    phase: ChallengePhase;
  };
  totals: {
    finishers: number;
    totalPlanks: number;
    finishersPlanks: number;
    totalMinutes: number;
    perfectDays: number;
    teamCompletionPct: number;
    bank: number;
    totalFines: number;
    totalPaid: number;
    totalDebt: number;
  };
  participants: PlankSummaryParticipant[];
  months: PlankSummaryMonth[];
}

export interface AdminChallenge {
  id: number;
  key: string;
  title: string;
  description: string;
  rulesText: string;
  isActive: boolean;
  timezone: string;
  startDate: string;
  durationDays: number | null;
  endDate: string | null;
  phase: ChallengePhase;
  finalized: boolean;
  finishedAt: string | null;
  dailyDeadline: string;
  sickDeadline: string;
  minDurationSec: number;
  fineAmount: number;
  fakeFineMultiplier: number;
  chatId: string | null;
  /** Топик в группе с темами; null — общий чат. */
  chatThreadId: number | null;
  freezeStreakOnSick: boolean;
  freezeEveryDays: number;
  maxFreezes: number;
  dmReminders: boolean;
  reportTime: string;
  reminderTime: string;
  lastChanceTime: string;
  bank?: number;
}

export interface Quote {
  id: number;
  text: string;
  isActive: boolean;
  global: boolean;
  lastUsedAt: string | null;
}

export interface LedgerEntry {
  id: number;
  type: string;
  amount: number;
  day: string | null;
  note: string | null;
  createdAt: string;
  participant: string | null;
}

export interface DebtRow {
  participationId: number;
  userId: number;
  name: string;
  status: string;
  accrued: number;
  paid: number;
  debt: number;
}

export interface PaymentEntry {
  id: number;
  participationId: number | null;
  participant: string | null;
  amount: number;
  note: string | null;
  createdAt: string;
}

export interface DebtsOverview {
  rows: DebtRow[];
  recentPayments: PaymentEntry[];
  totals: { accrued: number; paid: number; debt: number };
}

export interface Participant {
  participationId: number;
  userId: number;
  telegramId: string;
  name: string;
  username: string | null;
  isAdmin: boolean;
  status: string;
  joinedAt: string;
  currentStreak: number;
  maxStreak: number;
  freezesAvailable: number;
  freezesUsed: number;
  freezesEarned: number;
}

export interface RecentDayRow {
  participationId: number;
  name: string;
  status: string;
  state: DayState;
  submittedAt: string | null;
  videoDuration: number | null;
  fine: number;
  finesTotal: number;
  freezeEarnedDay: string | null;
  joined: boolean;
  left: boolean;
}

export interface RecentDay {
  day: string;
  dayNumber: number;
  rows: RecentDayRow[];
}

export interface RecentParticipant {
  participationId: number;
  name: string;
  status: string;
}

export interface RecentDaysResponse {
  days: RecentDay[];
  from: string | null;
  to: string | null;
  hasMore: boolean;
  nextBefore: string | null;
  participants: RecentParticipant[];
}

export interface NotificationSetting {
  type: string;
  title: string;
  description: string;
  enabled: boolean | null;
  time: string | null;
  effectiveEnabled: boolean;
  effectiveTime: string;
  defaultEnabled: boolean;
  defaultTime: string;
}

export interface NotificationSettings {
  slots: string[];
  settings: NotificationSetting[];
}

export interface WeightPoint {
  id: number;
  measuredAt: string;
  day: string;
  weightKg: number;
  bodyFat: number | null;
  water: number | null;
  /** Доля мышц, % — так её отдаёт хранилище здоровья. */
  muscle: number | null;
  /** Та же величина массой: вес × доля. */
  muscleKg: number | null;
}

export interface WeightOverview {
  latest: WeightPoint | null;
  deltas: { week: number | null; month: number | null; total: number | null };
  stats: { count: number; min: number | null; max: number | null; firstDay: string | null };
  history: WeightPoint[];
}

// ---------- Фитнес-челлендж ----------

export type GoalType = 'lose_weight' | 'lose_fat' | 'gain_muscle' | 'custom';
export type GoalMetric = 'weightKg' | 'bodyFat' | 'muscle';
export type Sex = 'male' | 'female';
/** В чём считать мышцы: масса (Zepp, Mi Fitness) или доля (так присылают весы). */
export type MuscleUnit = 'kg' | 'percent';

export interface BodyProfile {
  heightCm: number | null;
  birthYear: number | null;
  sex: Sex | null;
  activityFactor: number;
  /** Показывать другим участникам вес и % жира, а не только процент к цели. */
  shareBody: boolean;
  /** В чём человек вводит и видит мышцы; null — ещё не выбирал. */
  muscleUnit: MuscleUnit | null;
}

export interface Goal {
  goalType: GoalType;
  targetValue: number | null;
  startWeightKg: number | null;
  startBodyFat: number | null;
  startMuscle: number | null;
  /** Единица startMuscle и — у цели по мышцам — targetValue. */
  muscleUnit: MuscleUnit;
  startDay: string | null;
  dailyKcalTarget: number | null;
  note: string | null;
}

export interface GoalProgress {
  /** Показатель цели; у свободной цели — null, и процента нет. */
  metric: GoalMetric | null;
  /** В чём выражены start, target и current. */
  unit: MuscleUnit | null;
  start: number | null;
  target: number | null;
  current: number | null;
  percent: number | null;
}

export interface FitnessSettings {
  weeklyWorkouts: number;
  lives: number;
  minWorkoutMin: number;
  maxWorkoutsPerDay: number;
  weekCloseTime: string;
}

export interface ChallengeTimeline {
  startDate: string;
  endDate: string | null;
  daysTotal: number | null;
  dayNumber: number;
  phase: ChallengePhase;
  finalized: boolean;
  finishedAt: string | null;
}

export interface FitnessParticipant {
  participationId: number;
  name: string;
  isMe: boolean;
  goalType: GoalType | null;
  progressPercent: number | null;
  /** Цифры видны, только если участник сам открыл их в анкете. */
  body: Pick<GoalProgress, 'unit' | 'start' | 'current' | 'target'> | null;
}

export interface FitnessOverview {
  challenge: ChallengeTimeline & {
    id: number;
    title: string;
    description: string;
    rulesText: string;
    timezone: string;
    weighInEndDate: string | null;
    weekNumber: number;
    weeksTotal: number | null;
  };
  settings: FitnessSettings;
  bodyProfile: BodyProfile;
  goal: Goal | null;
  progress: GoalProgress | null;
  game: GameState;
  participants: FitnessParticipant[];
}

export type FitnessFinisherGroup = 'finisher' | 'out_of_competition' | 'eliminated';

export interface FitnessSummaryWeek {
  weekNumber: number;
  start: string;
  end: string;
  passed: number;
  inGame: number;
  pct: number;
}

export interface FitnessSummaryParticipant {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  photoUrl: string | null;
  isMe: boolean;
  group: FitnessFinisherGroup;
  livesLeft: number;
  livesTotal: number;
  eliminated: boolean;
  eliminatedAtWeekNumber: number | null;
  weeksPassed: number;
  weeksTotal: number;
  totalWorkouts: number;
  totalMinutes: number;
  totalKcal: number;
  goalType: GoalType | null;
  progressPercent: number | null;
  weighInsUsed: number;
  body: {
    unit: MuscleUnit;
    start: number;
    current: number;
    target: number;
    delta: number;
  } | null;
}

export interface FitnessFinalSummary {
  challenge: {
    id: number;
    title: string;
    startDate: string;
    endDate: string;
    weighInEndDate: string | null;
    daysTotal: number;
    weeksTotal: number;
    phase: ChallengePhase;
  };
  totals: {
    finishers: number;
    inCompetition: number;
    outOfCompetition: number;
    reachedGoal: number;
    avgProgressPct: number | null;
    totalWorkouts: number;
    totalMinutes: number;
    totalKcal: number;
    finalWeighInCount: number;
  };
  participants: FitnessSummaryParticipant[];
  weeks: FitnessSummaryWeek[];
}

export interface LivesInfo {
  total: number;
  left: number;
  eliminated: boolean;
  eliminatedAtWeekNumber: number | null;
}

/** День в полоске недели: сколько зачтённых тренировок и где он относительно сегодня и окна участия. */
export interface WeekDay {
  day: string;
  count: number;
  isToday: boolean;
  isFuture: boolean;
  inWindow: boolean;
}

export interface CurrentWeek {
  weekNumber: number;
  start: string;
  end: string;
  required: number;
  done: number;
  days: WeekDay[];
}

export type WeekStatus = 'passed' | 'failed' | 'forgiven';

export interface WeekHistory {
  id: number;
  weekNumber: number;
  start: string;
  end: string;
  required: number;
  done: number;
  status: WeekStatus;
  lifeLost: boolean;
  outOfGame: boolean;
  forgivenNote: string | null;
  upgraded: boolean;
  /** Все дни недели с зачтёнными тренировками: для полоски. */
  days: WeekDay[];
}

/** Пробная неделя перед стартом: считается как обычная, но в зачёт не идёт. */
export type TrialWeek = Omit<CurrentWeek, 'weekNumber'>;

export interface GameState {
  /** Участвует вне зачёта: норма и полоска недели видны, но итогов и жизней нет. */
  outOfCompetition: boolean;
  lives: LivesInfo;
  currentWeek: CurrentWeek | null;
  /** null — пробной недели не было или участник вступил уже после неё. */
  trialWeek: TrialWeek | null;
  history: WeekHistory[];
  totalCounted: number;
}

/** Идёт ли тренировка в зачёт недели и если нет — почему. */
export type Verdict = 'counted' | 'too_short' | 'duplicate' | 'excluded' | 'day_limit';

export interface Workout {
  id: number;
  source: string;
  sport: string;
  sportRaw: string | null;
  startedAt: string;
  durationMin: number;
  kcal: number | null;
  avgHr: number | null;
  distanceM: number | null;
  note: string | null;
  verdict: Verdict;
  excludedNote: string | null;
  /** Засчитана админом вручную, вопреки длительности или лимиту дня. */
  forceCounted: boolean;
  forceNote: string | null;
  /** Часть общей тренировки: источник разрезал занятие на несколько записей. */
  session: {
    id: number;
    durationMin: number;
    size: number;
    /** Виды активности внутри занятия, от самого длинного. */
    parts: { sport: string; sportRaw: string | null }[];
  } | null;
}

export interface WorkoutInput {
  clientId: string;
  sport: string;
  startedAt: string;
  durationMin: number;
  kcal?: number | null;
  distanceM?: number | null;
  avgHr?: number | null;
  note?: string | null;
  tzOffsetMin?: number;
}

/** Выгрузка с телефона: что приёмник получил и что из этого сохранил. */
export interface IngestSync {
  id: number;
  provider: string;
  at: string;
  status: 'ok' | 'bad_payload';
  bytes: number;
  workouts: number;
  workoutsCreated: number;
  workoutsUpdated: number;
  measurements: number;
  measurementsCreated: number;
  measurementsUpdated: number;
  /** Что лежало в теле: имена метрик и длины массивов, без самих данных. */
  summary: unknown;
}

export interface FitnessLeaderboardRow {
  participationId: number;
  userId: number;
  name: string;
  photoUrl: string | null;
  isMe: boolean;
  outOfCompetition: boolean;
  livesLeft: number;
  livesTotal: number;
  eliminated: boolean;
  eliminatedAtWeekNumber: number | null;
  week: { done: number; required: number } | null;
  /** Пробная неделя — только пока челлендж не начался. */
  trial: { done: number; required: number } | null;
  normPercent: number | null;
  totalCounted: number;
  goalType: GoalType | null;
  progressPercent: number | null;
}

export interface FeedItem extends Workout {
  userId: number;
  name: string;
  isMe: boolean;
}

export interface AdminWeekRow extends WeekHistory {
  participationId: number;
  name: string;
}

export interface GoalInput {
  goalType: GoalType;
  targetValue: number | null;
  startWeightKg: number | null;
  startBodyFat: number | null;
  startMuscle: number | null;
  muscleUnit: MuscleUnit;
  dailyKcalTarget: number | null;
  note: string | null;
}

export interface ManualWeightInput {
  weightKg: number;
  bodyFat?: number | null;
  muscle?: number | null;
  /** Мышцы массой — вместо доли. */
  muscleKg?: number | null;
  water?: number | null;
  measuredAt?: string;
}

export interface AdminChallengeRow extends ChallengeTimeline {
  id: number;
  kind: string;
  title: string;
  isActive: boolean;
  participants: number;
}

export interface AdminFitnessChallenge extends ChallengeTimeline, FitnessSettings {
  /** Можно нажать «Старт»: ни одна неделя ещё не подведена. */
  canStart: boolean;
  /** С какого дня можно начать задним числом: раньше первая неделя уже кончилась бы. */
  earliestStartDate: string;
  id: number;
  key: string;
  kind: string;
  title: string;
  description: string;
  rulesText: string;
  isActive: boolean;
  joinOpen: boolean;
  timezone: string;
  durationDays: number | null;
  weighInEndDate: string | null;
  chatId: string | null;
  /** Топик в группе с темами; null — общий чат. */
  chatThreadId: number | null;
}

/** Что сделал «Старт» с целью участника. */
export interface AdminStartedParticipant {
  name: string;
  status: 'updated' | 'no_goal' | 'no_entries' | 'target_reached' | 'joined_after_start';
  changes: { metric: 'weightKg' | 'bodyFat' | 'muscle'; before: number | null; after: number }[];
}

export interface AdminStartResult {
  startDate: string;
  endDate: string | null;
  participants: AdminStartedParticipant[];
  challenge: AdminFitnessChallenge;
}

export type AdminFitnessInput = Partial<
  Pick<
    AdminFitnessChallenge,
    | 'title' | 'description' | 'rulesText' | 'timezone' | 'isActive' | 'joinOpen' | 'startDate'
    | 'weeklyWorkouts' | 'lives' | 'minWorkoutMin' | 'maxWorkoutsPerDay' | 'weekCloseTime' | 'chatId'
    | 'chatThreadId'
  >
> & { durationDays?: number | null | '' };

export interface AdminFitnessParticipant {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  status: string;
  outOfCompetition: boolean;
  joinedAt: string;
  goalType: GoalType | null;
  progress: GoalProgress | null;
  lives: LivesInfo;
  week: { done: number; required: number } | null;
  totalCounted: number;
}

// ---------- Подключения источников тренировок ----------

export interface IntegrationInfo {
  provider: string;
  /** active — работает; reauth_required — доступ отозван или истёк, нужно подключить заново. */
  status: 'active' | 'reauth_required' | 'disabled';
  lastSyncAt: string | null;
  lastEventAt: string | null;
  lastError: string | null;
}

export type HubProvider = 'hae' | 'health_connect';

/** Телефонный хаб: приложение на телефоне шлёт тренировки на личный адрес с токеном. */
export interface HubInfo {
  provider: HubProvider;
  url: string;
  /** null, пока человек не нажал «Подключить». */
  token: string | null;
  lastEventAt: string | null;
}

export interface IntegrationsResponse {
  /** Что настроено на сервере: без ключей приложения провайдер не показывается. */
  available: { whoop: boolean };
  connected: IntegrationInfo[];
  hubs: HubInfo[];
  /** Только админу и только пока WHOOP не настроен: что осталось сделать на сервере. */
  whoopSetup: { missing: string[]; redirectUrl: string; webhookUrl: string } | null;
}

// ---------- Питание ----------

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** Продукт справочника: пищевая ценность на 100 г. */
export interface FoodProduct {
  id: number;
  name: string;
  brand: string | null;
  kcal100: number;
  protein100: number | null;
  fat100: number | null;
  carbs100: number | null;
  /** Типичная порция, если есть: «1 шт.» = 55 г. */
  servingGrams: number | null;
  servingLabel: string | null;
  source: string;
  /** Только у «недавних»: сколько граммов человек вводил в прошлый раз. */
  lastGrams?: number | null;
}

export interface FoodEntry {
  id: number;
  meal: Meal | null;
  title: string;
  kcal: number;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  grams: number | null;
  productId: number | null;
  eatenAt: string;
}

export interface FoodDay {
  day: string;
  isToday: boolean;
  entries: FoodEntry[];
  eaten: { kcal: number; protein: number; fat: number; carbs: number };
  workoutKcal: number;
  energy: {
    bmr: number | null;
    /** Расход без тренировок: базовый обмен × бытовая активность. */
    baseline: number | null;
    missing: ('sex' | 'weight' | 'height' | 'birthYear')[];
  };
  target: number | null;
  /** Съедено − расход. Минус — дефицит. null — анкета не заполнена. */
  balance: number | null;
  week: { day: string; eaten: number; workoutKcal: number }[];
  meals: Meal[];
}

export interface FoodEntryInput {
  clientId: string;
  day?: string;
  meal?: Meal | null;
  productId?: number;
  grams?: number;
  kcal?: number;
  title?: string;
}

export interface FoodProductInput {
  name: string;
  kcal100: number;
  protein100?: number | null;
  fat100?: number | null;
  carbs100?: number | null;
  servingGrams?: number | null;
  servingLabel?: string | null;
}

/**
 * passed — норма закрыта (в идущей неделе — уже набрана); failed — не закрыта; forgiven —
 * не закрыта, но прощена; in_progress — неделя идёт, норма ещё не набрана; out — вне зачёта.
 */
export type ReportStatus = 'passed' | 'failed' | 'forgiven' | 'in_progress' | 'out';

export interface WeekReportRow {
  participationId: number;
  name: string;
  photoUrl: string | null;
  isMe: boolean;
  done: number;
  required: number;
  status: ReportStatus;
  /** Участвует вне зачёта с самого начала (status всегда out), в отличие от выбывшего. */
  outOfCompetition: boolean;
  lifeLost: boolean;
  eliminatedHere: boolean;
  livesLeft: number;
  livesTotal: number;
  days: WeekDay[];
  minutes: number;
  kcal: number;
  goalType: GoalType | null;
  goal: GoalWeek | null;
}

/** Цель в отчёте: где человек сейчас и насколько сдвинулся за неделю. */
export interface GoalWeek {
  /** Пройдено пути от старта до цели, 0..100. */
  percent: number | null;
  /** То же на начало недели. */
  percentBefore: number | null;
  /** Сдвиг за неделю в процентах пути; минус — отдалился от цели. */
  deltaPercent: number | null;
  /** Сдвиг в кг или % — только если человек открыл свои цифры. */
  delta: number | null;
  unit: MuscleUnit | null;
}

/** Отчёт недели фитнес-челленджа: по ссылке из чата его открывает любой. */
export interface WeekReport {
  /** dayNumber/daysTotal — для полоски общего прогресса; у бессрочного daysTotal = null. */
  challenge: {
    id: number;
    title: string;
    timezone: string;
    startDate: string;
    endDate: string | null;
    dayNumber: number;
    daysTotal: number | null;
  };
  week: {
    number: number;
    start: string;
    end: string;
    state: 'current' | 'ended' | 'closed';
    daysLeft: number | null;
  };
  weeksAvailable: number;
  rows: WeekReportRow[];
  totals: {
    workouts: number;
    minutes: number;
    kcal: number;
    passed: number;
    inGame: number;
    /** Приблизились к цели — из тех, у кого цель с показателем. */
    closer: number;
    withGoal: number;
    avgDeltaPercent: number | null;
  };
}

/** Челлендж в профиле человека: у планки — серии, у фитнеса — неделя, жизни и % к цели. */
export interface ProfileChallenge {
  id: number;
  kind: string;
  title: string;
  dayNumber: number;
  daysTotal: number | null;
  endDate: string | null;
  phase: ChallengePhase;
  finalized: boolean;
  joinedAt: string;
  plank?: { todayState: DayState; currentStreak: number; maxStreak: number; doneCount: number };
  fitness?: FitnessSummary;
}

export interface UserProfile {
  user: { id: number; name: string; username: string | null; photoUrl: string | null; memberSince: string };
  isMe: boolean;
  /** Только в своём профиле. */
  nameSettings: { customName: string | null; telegramName: string } | null;
  stats: {
    challenges: number;
    bestStreak: number;
    /** null — тренировки этому зрителю не показываются. */
    workouts: { count: number; minutes: number } | null;
  };
  challenges: ProfileChallenge[];
  /** Личные челленджи — только в своём профиле. */
  personal: PersonalSummary[] | null;
}

/** История человека в одном челлендже — для профиля. */
export type ProfileHistory =
  | { kind: 'plank'; days: { day: string; state: DayState }[] }
  | {
      kind: 'fitness';
      currentWeek: CurrentWeek | null;
      trialWeek: TrialWeek | null;
      /** Закрытые недели, от свежих к старым. */
      weeks: WeekHistory[];
      /** Последние тренировки — как в ленте группы. */
      workouts: Workout[];
    }
  | { kind: 'other' };

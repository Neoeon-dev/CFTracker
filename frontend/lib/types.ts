export type Rank = { name: string; min: number; key: string; next_name: string | null; next_min: number | null }

export type Identity = {
  handle: string
  verified: boolean
  verified_at: string | null
  rating: number | null
  max_rating: number | null
  rank: string | null
  max_rank: string | null
  avatar_url: string | null
  last_synced_at: string | null
  sync_status: 'idle' | 'running' | 'failed'
  sync_error: string | null
  history_complete: boolean
}

export type Theme = 'dark' | 'light' | 'system'

export type Account = {
  id: string
  email: string | null
  display_name: string | null
  role: 'user' | 'admin'
  timezone: string
  target_rating: number | null
  daily_goal: number
  theme: Theme
  onboarded: boolean
  identity: Identity | null
}

export type Quest = {
  id: string
  kind: 'daily' | 'weekly'
  title: string
  description: string
  progress: number
  target: number
  reward_xp: number
  completed: boolean
  hint: string | null
}

export type Challenge = {
  id: string
  slug: string
  title: string
  description: string
  icon: string
  reward_xp: number
  starts_on: string | null
  ends_on: string | null
  progress: number
  target: number
  completed: boolean
  rule_type: string
}

export type Achievement = {
  id: string
  title: string
  description: string
  category: string
  progress: number
  target: number
  unlocked: boolean
  tier: number
}

export type Recommendation = {
  contest_id: number
  problem_index: string
  name: string
  rating: number
  tags: string[]
  solved_count: number
  slot: 'warmup' | 'focus' | 'stretch' | 'revisit' | 'practice'
  reasons: string[]
  url: string
}

export type SolvedProblem = {
  contest_id: number
  problem_index: string
  name: string
  rating: number | null
  tags: string[]
  solved_at: string
  xp: number
  url: string
}

export type TopicRow = {
  tag: string
  solved: number
  share: number
  expected_share: number | null
  avg_rating: number | null
  max_rating: number | null
  mastery: number
  fundamental: boolean
}

export type Progression = {
  level: number
  level_title: string
  xp_total: number
  level_xp: number
  level_xp_needed: number
  xp_breakdown: Record<string, number>
  rating: number | null
  max_rating: number | null
  rank: Rank
  max_rank: Rank | null
  target_rating: number | null
  current_streak: number
  longest_streak: number
  streak_shields: number
  active_today: boolean
  solved_today: number
  total_solved: number
  comfort_rating: number
  comfort_source: 'solves' | 'contest_rating' | 'default'
  comfort_explanation: string
}

export type Dashboard = {
  today: string
  timezone: string
  has_data: boolean
  progression: Progression
  daily_quests: Quest[]
  weekly_quests: Quest[]
  challenges: Challenge[]
  recommendations: Recommendation[]
  recommendations_available: boolean
  weak_topics: TopicRow[]
  today_solves: SolvedProblem[]
  next_milestone: Achievement | null
  recent_unlocks: Achievement[]
}

export type Success = {
  submissions: number
  accepted: number
  acceptance_rate: number | null
  first_try_rate: number | null
  verdicts: { verdict: string; count: number }[]
}

export type Analytics = {
  today: string
  rating_history: { contest_id: number; contest_name: string; date: string; rating: number; delta: number; rank: number | null }[]
  activity: { date: string; solved: number; submissions: number }[]
  weekly: { week: string; solved: number; avg_rating: number | null }[]
  difficulty: { rating: number | null; count: number }[]
  topics: TopicRow[]
  success: Success
  success_30d: Success
  records: {
    hardest_solve: { contest_id: number; problem_index: string; name: string; rating: number; date: string } | null
    best_day: { date: string; solved: number } | null
    best_week: { week: string; solved: number } | null
    longest_streak: number
    peak_rating: number | null
    best_contest_gain: { contest_name: string; delta: number } | null
  }
  trends: {
    solved_30d: number
    solved_prev_30d: number
    avg_rating_30d: number | null
    avg_rating_prev_30d: number | null
    active_days_30d: number
  }
  estimate: { comfort: number; source: string; explanation: string }
}

export type Submission = {
  id: number
  contest_id: number | null
  problem_index: string | null
  name: string | null
  rating: number | null
  verdict: string
  language: string | null
  submitted_at: string
  url: string | null
}

export type SyncResult = {
  handle: string
  fetched: number
  inserted: number
  new_solved: number
  contests: number
  backfilled: boolean
  duration_ms: number
}

export type Verification = {
  status: 'pending' | 'verified' | 'expired' | 'not_started'
  contest_id: number | null
  problem_index: string | null
  problem_url: string | null
  expires_at: string | null
  message: string
}

export type ChallengeRule = {
  type: 'solve_count' | 'practice_days' | 'hardest_rating'
  target: number
  filters: {
    min_rating?: number
    max_rating?: number
    tags_any?: string[]
    tags_all?: string[]
    contest_ids?: number[]
  }
}

export type AdminChallenge = {
  id: string
  slug: string
  title: string
  description: string
  icon: string
  reward_xp: number
  starts_on: string | null
  ends_on: string | null
  definition: ChallengeRule
  active: boolean
  is_template: boolean
  created_at: string
  updated_at: string
}

export type SystemHealth = {
  database: boolean
  accounts: number
  admins: number
  identities: number
  verified_identities: number
  submissions: number
  problems: number
  problemset_synced_at: string | null
  syncs_running: number
  syncs_failed: { handle: string; error: string | null; at: string | null }[]
  recent_syncs: { handle: string; at: string; status: string }[]
}

export type SubmissionPage = { items: Submission[]; next_cursor: number | null }

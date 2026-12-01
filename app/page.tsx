import { Suspense } from "react"
import { Reveal } from "@/components/reveal"
import { connection } from "next/server"
import { cacheLife } from "next/cache"
import { supabase, fetchAllRows } from "@/lib/supabase"
import { resolveSeason } from "@/lib/seasons"
import { resolveCompetition, scopeLeague, scopeQuery, COMPETITION_LABEL, UCL, type Competition } from "@/lib/competition"
import { CompetitionToggle } from "@/components/competition-toggle"
import { LEAGUE_TOURNAMENT_ID, isTop10FifaMatch } from "@/lib/teams"
import { PlayerSearch } from "@/components/player-search"
import { PlayerTitle } from "@/components/player-title"
import { playerNames } from "@/lib/view-transition"
import { LeagueCrest, TeamCrest } from "@/components/player-avatar"
import { UpcomingTicker, type UpcomingMatch } from "@/components/upcoming-ticker"
import {
  FinishingChart,
  LeagueRhythm,
  ResultSplit,
  TeamScatter,
  LeagueSplits,
  type FinishingRow,
  type WeekPoint,
  type LeagueSeries,
  type ScatterPoint,
  type LeagueSplit,
} from "@/components/home-charts"
import { Skeleton } from "@/components/ui/skeleton"
import Link from "next/link"

function BallIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5 8.6 10l1.3 4h4.2l1.3-4z" />
      <path d="M12 3v4.5M4.2 9.6 8.6 10M19.8 9.6 15.4 10M7.1 19.3 9.9 14M16.9 19.3 14.1 14" />
    </svg>
  )
}

function AssistIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17c0-5 4-8 9-8h5" />
      <path d="M13 5.5 17.5 9 13 12.5" />
    </svg>
  )
}

function HeadlineSkeleton() {
  return (
    <div className="grid sm:grid-cols-2 gap-2.5 sm:gap-3">
      {Array.from({ length: 2 }).map((_, i) => (
        <Skeleton key={i} className="h-[74px] rounded-2xl" />
      ))}
    </div>
  )
}

function BoardSkeleton() {
  return (
    <div className="grid md:grid-cols-2 gap-5">
      {Array.from({ length: 2 }).map((_, i) => (
        <Skeleton key={i} className="h-[338px] rounded-2xl" />
      ))}
    </div>
  )
}

/** Holds the six side boards' height so the page doesn't jump when they land. */
function MiniBoardSkeleton() {
  return (
    <div className="mt-4 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-[158px] rounded-2xl" />
      ))}
    </div>
  )
}

/** Same, for the three charts below them. */
function ChartSkeleton() {
  return (
    <>
      <Skeleton className="mt-4 sm:mt-5 h-[430px] rounded-2xl" />
      <Skeleton className="mt-3 sm:mt-4 h-[210px] rounded-2xl" />
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="mt-3 sm:mt-4 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3 sm:gap-4">
          <Skeleton className="h-[350px] rounded-2xl" />
          <Skeleton className="h-[350px] rounded-2xl" />
        </div>
      ))}
    </>
  )
}

type Row = {
  player: string
  slug: string
  team: string
  team_id: number | null
  league: string
  goals?: number
  assists?: number
}

// Keep these hues in sync with LEAGUE_HUE in components/player-search.tsx.
const LEAGUE_TAG: Record<string, { short: string; hue: string }> = {
  "Premier League": { short: "PL", hue: "0.78 0.13 290" },
  "La Liga": { short: "LL", hue: "0.80 0.14 60" },
  "Ligue 1": { short: "L1", hue: "0.78 0.13 240" },
  Bundesliga: { short: "BL", hue: "0.78 0.14 15" },
  "Serie A": { short: "SA", hue: "0.78 0.14 120" },
  "Champions League": { short: "UCL", hue: "0.78 0.14 230" },
}

function LeagueTag({ league }: { league: string }) {
  const tid = LEAGUE_TOURNAMENT_ID[league]
  if (tid) {
    return <LeagueCrest tournamentId={tid} name={league} size={20} />
  }
  const tag = LEAGUE_TAG[league] ?? LEAGUE_TAG["Premier League"]
  return (
    <span
      className="stat-label text-[0.6rem] px-1.5 py-0.5 rounded dark:brightness-100 dark:contrast-100 brightness-[0.70] contrast-125"
      style={{
        color: `oklch(${tag.hue})`,
        background: `oklch(${tag.hue} / 15%)`,
      }}
    >
      {tag.short}
    </span>
  )
}

function Board({
  title,
  rows,
  statKey,
  label,
  scope,
  claim,
}: {
  title: string
  rows: Row[]
  statKey: "goals" | "assists"
  label: string
  scope: string
  /** Claims the shared-element name for a player, once per page. */
  claim: (slug: string | null | undefined) => string | undefined
}) {
  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between px-4 pt-4 pb-2.5 sm:px-5 sm:pt-5 sm:pb-3">
        <h2
          className="text-base sm:text-lg font-semibold tracking-tight"
          style={{ fontFamily: "var(--font-condensed)" }}
        >
          {title}
        </h2>
        <span className="stat-label text-xs sm:text-sm">{label}</span>
      </header>
      <div className="px-1.5 sm:px-2 pb-2">
        {rows.map((p, i) => (
          <Link
            key={`${p.slug}-${i}`}
            href={`/player/${p.slug}${scope}`}
            className="row-item flex items-center gap-2 sm:gap-3 px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-xl"
          >
            <span className="rank-badge shrink-0" data-rank={i + 1}>
              {i + 1}
            </span>
            <span className="flex-1 min-w-0">
              <PlayerTitle name={claim(p.slug)}>
                <span className="block text-[0.85rem] sm:text-[0.9rem] font-medium leading-tight truncate">
                  {p.player}
                </span>
              </PlayerTitle>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {p.team_id != null && (
                  <TeamCrest teamId={p.team_id} name={p.team} size={14} />
                )}
                <span className="truncate">{p.team}</span>
              </span>
            </span>
            <div className="shrink-0">
              <LeagueTag league={p.league} />
            </div>
            <span
              className="stat-figure text-lg sm:text-xl w-8 sm:w-9 text-right shrink-0"
              style={{ color: i < 3 ? "var(--pitch)" : undefined }}
            >
              {p[statKey]}
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/**
 * The six side boards under the headline pair.
 *
 * Deliberately counting stats, not rates: these are "who has done the most of
 * this" panels, and a per-90 version of them belongs on /signals, where there
 * is a minutes floor and shrinkage to keep a 200-minute cameo off the top.
 *
 * Columns the feed never fills are not options here -- total_dribbles,
 * total_tackles and total_aerials come back zero for all 2,611 rows, so a
 * "duels won %" panel would be a board of divisions by zero.
 */
/** Rows in the two headline boards. */
const BOARD_ROWS = 5

const MINI_METRICS = [
  { key: "big_chances_created", label: "BIG CHANCES CREATED", unit: "created" },
  { key: "dribbles", label: "DRIBBLES COMPLETED", unit: "dribbles" },
  { key: "key_passes", label: "KEY PASSES", unit: "passes" },
  { key: "shots_on_target", label: "SHOTS ON TARGET", unit: "on target" },
  { key: "tackles_won", label: "TACKLES WON", unit: "won" },
  { key: "recoveries", label: "BALL RECOVERIES", unit: "recoveries" },
] as const

type MetricKey = (typeof MINI_METRICS)[number]["key"]
type MiniRow = Row & { value: number }

/**
 * Columns the finishing chart needs, pulled in the same pass as the boards
 * above rather than in a query of their own -- it is the same 2,600 rows
 * reduced by the same slug, so a second scan would buy nothing.
 */
const FINISHING_COLS = ["goals", "penalty_goals", "npxg", "shots"] as const
type FinishKey = (typeof FINISHING_COLS)[number]
type Summable = MetricKey | FinishKey
type MetricRow = Omit<Row, "goals" | "assists"> & Record<Summable, number | null>
type Totals = MiniRow & Record<Summable, number>

/** Shots below this and one lucky week tops the chart. */
const FINISHING_MIN_SHOTS = 20
/** Rows per arm of the diverging chart. */
const FINISHING_PER_ARM = 7

/**
 * Top three for each side board, plus the finishing chart's two arms.
 *
 * One pass over the season rather than a query per metric: six boards would
 * otherwise be six round trips, and in "all" mode each would need its own
 * union-of-slugs dance to add a player's league and UCL rows together. Pulling
 * the season once and reducing in memory is the shape the signals page already
 * uses, and it makes a seventh board free.
 */
async function loadMiniBoards(season: string, comp: Competition) {
  "use cache"
  cacheLife("hours")

  const cols = [...MINI_METRICS.map((m) => m.key), ...FINISHING_COLS].join(", ")
  const rows = await fetchAllRows<MetricRow>(
    (from, to) =>
      scopeLeague(
        supabase
          .from("players")
          .select(`player, slug, team, team_id, league, position, ${cols}`)
          .eq("season", season)
          // Keepers out, as on every signals board. Recoveries especially:
          // unfiltered, that panel is Alisson, Valles and Raya, because a
          // keeper collecting a loose ball counts the same as a midfielder
          // winning one back under pressure.
          .neq("position", "Goalkeeper"),
        comp,
      )
        .order("player_id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: MetricRow[] | null }>,
  )

  // Add a player's competitions together. Sound because every metric here is a
  // count, so league + UCL really is the season's total -- the same reason
  // loadBoards can sum goals across the two. npxG is a sum of per-shot
  // probabilities, so it adds the same way.
  const SUMMABLE: readonly Summable[] = [
    ...MINI_METRICS.map((m) => m.key),
    ...FINISHING_COLS,
  ]
  const totals = new Map<string, Totals>()
  for (const r of rows) {
    if (!r.slug) continue
    const seen = totals.get(r.slug)
    if (seen) {
      for (const k of SUMMABLE) seen[k] += Number(r[k]) || 0
      continue
    }
    const base = { ...r, value: 0 } as unknown as Totals
    for (const k of SUMMABLE) base[k] = Number(r[k]) || 0
    totals.set(r.slug, base)
  }

  const pool = Array.from(totals.values())

  const boards = MINI_METRICS.map((m) => ({
    key: m.key,
    label: m.label,
    unit: m.unit,
    rows: [...pool]
      .sort((a, b) => b[m.key] - a[m.key])
      .slice(0, 3)
      .map((r) => ({ ...r, value: r[m.key] })) as MiniRow[],
  }))

  // Penalties out of both sides: a spot kick is worth about the same 0.78 xG
  // whoever stands over it, so counting them rewards winning penalties and
  // taking them, neither of which is finishing.
  const finishers: FinishingRow[] = pool
    .filter((r) => r.shots >= FINISHING_MIN_SHOTS)
    .map((r) => {
      const npGoals = r.goals - r.penalty_goals
      return {
        player: r.player,
        slug: r.slug,
        team: r.team,
        team_id: r.team_id,
        goals: r.goals,
        npGoals,
        npxg: r.npxg,
        shots: r.shots,
        diff: npGoals - r.npxg,
      }
    })
    .sort((a, b) => b.diff - a.diff)

  // Both arms of one chart, so the middle of the distribution is dropped, not
  // the ends -- the story is who is furthest from their chances either way.
  const finishing =
    finishers.length > FINISHING_PER_ARM * 2
      ? [...finishers.slice(0, FINISHING_PER_ARM), ...finishers.slice(-FINISHING_PER_ARM)]
      : finishers

  return { boards, finishing }
}

/** The five leagues plus the UCL -- the competitions this site covers. */
const COVERED_LEAGUES = Object.keys(LEAGUE_TAG)

/**
 * The five domestic leagues, in a fixed order, Champions League excluded.
 * The per-league weekly charts are league football only: a club's European
 * nights belong to a different competition and would double-count the week.
 */
const DOMESTIC_LEAGUES = COVERED_LEAGUES.filter((l) => l !== UCL)

type MatchRow = {
  event_id: number
  league: string
  date: string
  home: string
  home_id: number | null
  away: string
  away_id: number | null
  home_goals: number | null
  away_goals: number | null
}

type StatRow = { event_id: number; home: string | null; away: string | null }

/**
 * A team needs this many matches in scope before it lands on a scatter.
 * At five, the named extremes were Champions League minnows on a single
 * group-stage run -- true of those eight games, not of the team.
 */
const TEAM_MIN_MATCHES = 8

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** The Monday of an ISO date's week, as an ISO date. */
function weekStart(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

function shortDate(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
}

/**
 * Every finished match in scope, reduced to the two match-level charts.
 *
 * Both come from one query because both need the same rows; splitting them
 * would read the season twice to compute two reductions of it.
 */
async function loadMatchShape(season: string, comp: Competition) {
  "use cache"
  cacheLife("hours")

  const rows = await fetchAllRows<MatchRow>(
    (from, to) =>
      scopeLeague(
        supabase
          .from("matches")
          .select("event_id, league, date, home, home_id, away, away_id, home_goals, away_goals")
          .eq("season", season)
          .eq("status", "finished")
          // Nations League and friendlies share the table and would otherwise
          // land in the totals: 16 matches at 4.6 goals a game, which is not
          // this site's subject and drags the per-game figure up.
          .in("league", COVERED_LEAGUES),
        comp,
      )
        .order("event_id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: MatchRow[] | null }>,
  )

  let home = 0
  let draw = 0
  let away = 0
  let goals = 0
  const byWeek = new Map<string, { goals: number; matches: number }>()
  // league -> week -> goals, for the small multiples
  const byLeagueWeek = new Map<string, Map<string, number>>()
  const byLeague = new Map<string, LeagueSplit>()
  const teams = new Map<string, Team>()
  // event -> the two sides, so the possession rows below know whose figure is
  // whose. match_stats carries no team, only a home and an away column.
  const sides = new Map<number, [string, string]>()

  const team = (name: string) => {
    const seen = teams.get(name)
    if (seen) return seen
    const fresh: Team = { name, played: 0, gf: 0, ga: 0, poss: 0, possN: 0 }
    teams.set(name, fresh)
    return fresh
  }

  for (const m of rows) {
    const h = Number(m.home_goals)
    const a = Number(m.away_goals)
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue

    if (h > a) home++
    else if (a > h) away++
    else draw++
    goals += h + a

    const wk = weekStart(m.date)
    const slot = byWeek.get(wk) ?? { goals: 0, matches: 0 }
    slot.goals += h + a
    slot.matches += 1
    byWeek.set(wk, slot)

    if (m.league !== UCL) {
      const lw = byLeagueWeek.get(m.league) ?? new Map<string, number>()
      lw.set(wk, (lw.get(wk) ?? 0) + h + a)
      byLeagueWeek.set(m.league, lw)
    }

    const ls =
      byLeague.get(m.league) ??
      {
        league: m.league,
        tournamentId: LEAGUE_TOURNAMENT_ID[m.league] ?? 0,
        home: 0,
        draw: 0,
        away: 0,
        matches: 0,
        goals: 0,
      }
    if (h > a) ls.home++
    else if (a > h) ls.away++
    else ls.draw++
    ls.matches++
    ls.goals += h + a
    byLeague.set(m.league, ls)

    if (m.home && m.away) {
      const H = team(m.home)
      const A = team(m.away)
      H.played++; H.gf += h; H.ga += a
      A.played++; A.gf += a; A.ga += h
      sides.set(m.event_id, [m.home, m.away])
    }
  }

  // Possession lives in match_stats, which has no season or league of its own,
  // so it is fetched whole and joined on the ids already in scope. One query
  // for ~2.6k rows, cached with everything else on this page.
  const possRows = await fetchAllRows<StatRow>(
    (from, to) =>
      supabase
        .from("match_stats")
        .select("event_id, home, away")
        .eq("stat", "Ball possession")
        .order("event_id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: StatRow[] | null }>,
  )
  for (const r of possRows) {
    const pair = sides.get(r.event_id)
    if (!pair) continue
    const h = parseFloat(String(r.home ?? ""))
    const a = parseFloat(String(r.away ?? ""))
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue
    const H = teams.get(pair[0])
    const A = teams.get(pair[1])
    if (H) { H.poss += h; H.possN++ }
    if (A) { A.poss += a; A.possN++ }
  }

  const matches = home + draw + away
  const keys = [...byWeek.keys()].sort()
  // The key rides along so each league's series can be read off the same
  // weeks, then is dropped before this leaves the loader.
  const weeks: (WeekPoint & { key: string })[] = []

  if (keys.length) {
    // Walk the calendar, not the map: an international break is a week with no
    // fixtures at all, and skipping it would draw a continuous line across a
    // fortnight where no football was played.
    const DAY = 86_400_000
    for (let t = Date.parse(keys[0]); t <= Date.parse(keys[keys.length - 1]); t += 7 * DAY) {
      const k = new Date(t).toISOString().slice(0, 10)
      const slot = byWeek.get(k)
      weeks.push({ key: k, label: shortDate(k), goals: slot?.goals ?? 0, matches: slot?.matches ?? 0 })
    }

    // A week still being played is a cliff at the right-hand edge that reads as
    // a collapse in scoring. Trim part-played weeks off both ends -- never the
    // middle, where a thin week is a real break and the point of the chart.
    const counts = weeks.map((w) => w.matches).filter((n) => n > 0).sort((a, b) => a - b)
    const median = counts[Math.floor(counts.length / 2)] ?? 0
    const thin = (w: WeekPoint) => w.matches < median * 0.5
    while (weeks.length > 3 && thin(weeks[weeks.length - 1])) weeks.pop()
    while (weeks.length > 3 && thin(weeks[0])) weeks.shift()

    // A blank week only means "no football" for a competition that otherwise
    // plays every week. The Champions League plays in bursts, so carrying its
    // empty weeks drew a comb -- four zeros between every spike -- and said
    // the tournament had stopped rather than that it wasn't a matchweek. Past
    // a third blank, plot the weeks the competition actually played.
    const blank = weeks.filter((w) => w.matches === 0).length
    if (blank * 3 > weeks.length) {
      const played = weeks.filter((w) => w.matches > 0)
      weeks.length = 0
      weeks.push(...played)
    }
  }

  const pool = [...teams.values()].filter((t) => t.played >= TEAM_MIN_MATCHES)

  const leagueWeeks: LeagueSeries[] = DOMESTIC_LEAGUES.map((league) => {
    const lw = byLeagueWeek.get(league)
    const values = weeks.map((w) => lw?.get(w.key) ?? 0)
    return {
      league,
      tournamentId: LEAGUE_TOURNAMENT_ID[league] ?? 0,
      values,
      total: values.reduce((a, b) => a + b, 0),
    }
  }).filter((s) => s.total > 0)

  return {
    weeks: weeks.map((w) => ({ label: w.label, goals: w.goals, matches: w.matches })),
    leagueWeeks,
    shape: { home, draw, away, matches, goals },
    leagueSplits: [...byLeague.values()].sort((a, b) => b.home / b.matches - a.home / a.matches),
    quadrant: quadrantPoints(pool),
    possession: possessionPoints(pool),
  }
}

type Team = {
  name: string
  played: number
  gf: number
  ga: number
  poss: number
  possN: number
}

/**
 * Name only the teams a reader would look for: the extremes of each axis and
 * the best goal difference. Labelling a hundred dots is unreadable, and the
 * rest are a shape plus a tooltip.
 */
function markExtremes(pool: Team[], picks: ((t: Team) => number)[]): Set<string> {
  const names = new Set<string>()
  for (const score of picks) {
    const best = pool.reduce((a, b) => (score(b) > score(a) ? b : a))
    names.add(best.name)
  }
  return names
}

function quadrantPoints(pool: Team[]): ScatterPoint[] {
  if (!pool.length) return []
  // One pick per corner, so the names on the plot are the four the corner
  // labels promise. Goal difference was the fourth and never named anyone new
  // -- the best difference is almost always the best attack already.
  const named = markExtremes(pool, [
    (t) => t.gf / t.played, // best attack
    (t) => -t.ga / t.played, // best defence
    (t) => t.ga / t.played, // leakiest
    (t) => -t.gf / t.played, // toothless
  ])
  return pool.map((t) => ({
    name: t.name,
    x: Math.round((t.gf / t.played) * 100) / 100,
    y: Math.round((t.ga / t.played) * 100) / 100,
    mark: named.has(t.name),
    tip: `${t.name}: ${(t.gf / t.played).toFixed(2)} scored, ${(t.ga / t.played).toFixed(2)} conceded per game (${t.played} matches)`,
  }))
}

function possessionPoints(pool: Team[]): ScatterPoint[] {
  const withPoss = pool.filter((t) => t.possN >= TEAM_MIN_MATCHES)
  if (!withPoss.length) return []
  const named = markExtremes(withPoss, [
    (t) => t.poss / t.possN, // most of the ball
    (t) => -t.poss / t.possN, // least of the ball
    (t) => t.gf / t.played, // best attack
    // Sterile dominance: plenty of the ball, little to show for it. The
    // previous fourth pick subtracted possession/50 from goals, which on a
    // 0.8-3.9 goal range is noise -- it just re-picked the best attack.
    (t) => t.poss / t.possN / 50 - t.gf / t.played,
  ])
  return withPoss.map((t) => ({
    name: t.name,
    x: Math.round((t.poss / t.possN) * 10) / 10,
    y: Math.round((t.gf / t.played) * 100) / 100,
    mark: named.has(t.name),
    tip: `${t.name}: ${(t.poss / t.possN).toFixed(1)}% possession, ${(t.gf / t.played).toFixed(2)} goals per game (${t.played} matches)`,
  }))
}

/** A compact top-three panel. The bar is the row's share of the leader. */
function MiniBoard({
  label,
  unit,
  rows,
  scope,
  claim,
}: {
  label: string
  unit: string
  rows: MiniRow[]
  scope: string
  claim: (slug: string | null | undefined) => string | undefined
}) {
  const top = rows[0]?.value || 1
  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-3.5 pt-3.5 pb-2 sm:px-4 sm:pt-4">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem] leading-tight">{label}</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">{unit}</span>
      </header>
      <div className="px-1.5 pb-2 sm:px-2">
        {rows.map((r, i) => (
          <Link
            key={`${r.slug}-${i}`}
            href={`/player/${r.slug}${scope}`}
            className="row-item block px-2 py-1.5 rounded-lg"
          >
            <span className="flex items-center gap-2">
              <span className="rank-badge shrink-0 !w-5 !h-5 !text-[0.65rem]" data-rank={i + 1}>
                {i + 1}
              </span>
              <span className="flex-1 min-w-0">
                <PlayerTitle name={claim(r.slug)}>
                  <span className="block text-[0.8rem] font-medium leading-tight truncate">
                    {r.player}
                  </span>
                </PlayerTitle>
              </span>
              {r.team_id != null && (
                <TeamCrest teamId={r.team_id} name={r.team} size={13} />
              )}
              <span
                className="stat-figure text-sm w-7 text-right shrink-0"
                style={{ color: i === 0 ? "var(--pitch)" : undefined }}
              >
                {r.value}
              </span>
            </span>
            {/* Share of the leader, so the eye reads the gap before the number. */}
            <span className="mt-1 ml-7 block h-[3px] rounded-full bg-foreground/[0.07] overflow-hidden">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(4, Math.round((r.value / top) * 1000) / 10)}%`,
                  background:
                    i === 0
                      ? "var(--pitch)"
                      : "color-mix(in oklch, var(--pitch) 45%, transparent)",
                }}
              />
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/**
 * The leading scorer and leading creator, as two pills in the hero.
 *
 * Streamed on its own rather than rendered with the boards: it sits in the
 * hero's left column, which has to paint immediately, so the heading, the
 * search and the toggle are never held up waiting on a query.
 *
 * The query is free. loadBoards is cached, so this is the same call the boards
 * below make -- and because both read one cache entry they agree on who the
 * leader is, which is what lets Content burn these two slugs from its own
 * claimer instead of guessing at them.
 */
async function HeadlinePills({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; comp?: string }>
}) {
  const sp = await searchParams
  const season = resolveSeason(sp.season)
  const comp = resolveCompetition(sp.comp)
  const scope = scopeQuery(season, comp)
  const { topScorers, topAssisters } = await loadBoards(season, comp)
  const leader = topScorers[0]
  const creator = topAssisters[0]

  // This tree's claimer. Content burns the same two slugs before its boards
  // claim, so neither name is handed out twice.
  const claim = playerNames()

  const headline = [
    {
      icon: <BallIcon />,
      label: comp === "all" ? "Leading scorer (All Competitions)" : "Leading scorer",
      figure: leader?.goals ?? 0,
      unit: "goals",
      name: leader?.player,
      team: leader?.team,
      team_id: leader?.team_id,
      slug: leader?.slug,
    },
    {
      icon: <AssistIcon />,
      label: comp === "all" ? "Most assists (All Competitions)" : "Most assists",
      figure: creator?.assists ?? 0,
      unit: "assists",
      name: creator?.player,
      team: creator?.team,
      team_id: creator?.team_id,
      slug: creator?.slug,
    },
  ]

  return (
    <div className="grid sm:grid-cols-2 gap-2.5 sm:gap-3 stagger">
      {headline.map((s) => {
        const isBarca = s.team === "FC Barcelona"
        return (
          <Link
            key={s.label}
            href={s.slug ? `/player/${s.slug}${scope}` : "/"}
            className={`card-lift surface-raised rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 transition-all ${
              isBarca ? "barca-stripes text-white" : "bg-card"
            }`}
          >
            <span style={{ color: "var(--pitch)" }} className="shrink-0">{s.icon}</span>
            <span className="flex-1 min-w-0">
              <span className={`stat-label text-[0.55rem] block leading-tight ${isBarca ? "!text-white/80" : ""}`}>{s.label}</span>
              <PlayerTitle name={claim(s.slug)}>
                <span className={`block text-sm font-semibold truncate leading-tight ${isBarca ? "text-white" : "text-foreground"}`}>
                  {s.name}
                </span>
              </PlayerTitle>
              <span className={`flex items-center gap-1.5 text-[0.7rem] leading-tight ${isBarca ? "text-white/80" : "text-muted-foreground"}`}>
                {s.team_id != null && s.team && (
                  <TeamCrest teamId={s.team_id} name={s.team} size={13} />
                )}
                <span className="truncate">{s.team}</span>
              </span>
            </span>
            <span className="text-right shrink-0 leading-none">
              <span className="stat-figure stat-pop shimmer-text block text-2xl sm:text-[1.7rem]">
                {s.figure}
              </span>
              <span className={`stat-label text-[0.55rem] block mt-0.5 ${isBarca ? "!text-white/80" : ""}`}>{s.unit}</span>
            </span>
          </Link>
        )
      })}
    </div>
  )
}

/** The week's fixtures. Cached on the date pair, so it is fetched once a day. */
async function loadUpcoming(from: string, to: string) {
  "use cache"
  cacheLife("hours")

  const { data } = await supabase
    .from("matches")
    .select("event_id, league, date, home, home_id, away, away_id")
    .eq("status", "upcoming")
    .gte("date", from)
    .lte("date", to)
    .order("date", { ascending: true })
    .limit(60)
  const rows = (data || []) as unknown as UpcomingMatch[]
  return rows.filter(isTop10FifaMatch)
}

async function Upcoming() {
  // connection() opts this leaf into dynamic rendering so new Date() is
  // allowed under Cache Components. The parent Suspense boundary lets the
  // rest of the hero prerender while this streams in.
  await connection()
  const today = new Date()
  const in7 = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  return <UpcomingTicker matches={await loadUpcoming(iso(today), iso(in7))} />
}

/**
 * Season scoring and assist boards.
 *
 * Cached: a season total is the same for every visitor and only moves when a
 * match is ingested, so the two queries ran on every single page view for
 * nothing.
 */
async function loadBoards(season: string, comp: Competition) {
  "use cache"
  cacheLife("hours")

  if (comp === "all") {
    const [dScorers, uclScorers, dAssists, uclAssists] = await Promise.all([
      supabase
        .from("players")
        .select("slug")
        .eq("season", season)
        .neq("league", UCL)
        .order("goals", { ascending: false })
        .limit(30),
      supabase
        .from("players")
        .select("slug")
        .eq("season", season)
        .eq("league", UCL)
        .order("goals", { ascending: false })
        .limit(20),
      supabase
        .from("players")
        .select("slug")
        .eq("season", season)
        .neq("league", UCL)
        .order("assists", { ascending: false })
        .limit(30),
      supabase
        .from("players")
        .select("slug")
        .eq("season", season)
        .eq("league", UCL)
        .order("assists", { ascending: false })
        .limit(20),
    ])

    const slugs = new Set<string>()
    for (const res of [dScorers.data, uclScorers.data, dAssists.data, uclAssists.data]) {
      for (const r of res || []) {
        if (r.slug) slugs.add(r.slug)
      }
    }

    const { data: allRows } = await supabase
      .from("players")
      .select("player, slug, team, team_id, league, goals, assists, minutes")
      .eq("season", season)
      .in("slug", Array.from(slugs))

    const groups = new Map<string, (Row & { minutes?: number })[]>()
    for (const r of (allRows || []) as (Row & { minutes?: number })[]) {
      const list = groups.get(r.slug)
      if (list) list.push(r)
      else groups.set(r.slug, [r])
    }

    const combined: Row[] = []
    for (const group of groups.values()) {
      if (group.length === 1) {
        combined.push({
          player: group[0].player,
          slug: group[0].slug,
          team: group[0].team,
          team_id: group[0].team_id,
          league: group[0].league,
          goals: group[0].goals ?? 0,
          assists: group[0].assists ?? 0,
        })
        continue
      }
      const domesticRow = group.find((r) => r.league !== UCL)
      const base = domesticRow ?? [...group].sort((a, b) => (Number(b.minutes) || 0) - (Number(a.minutes) || 0))[0]
      const goals = group.reduce((sum, r) => sum + (Number(r.goals) || 0), 0)
      const assists = group.reduce((sum, r) => sum + (Number(r.assists) || 0), 0)
      combined.push({
        player: base.player,
        slug: base.slug,
        team: base.team,
        team_id: base.team_id,
        league: base.league,
        goals,
        assists,
      })
    }

    const topScorers = [...combined].sort((a, b) => (b.goals ?? 0) - (a.goals ?? 0)).slice(0, BOARD_ROWS)
    const topAssisters = [...combined].sort((a, b) => (b.assists ?? 0) - (a.assists ?? 0)).slice(0, BOARD_ROWS)

    return { topScorers, topAssisters }
  }

  const [{ data: scorers }, { data: assisters }] = await Promise.all([
    scopeLeague(
      supabase
        .from("players")
        .select("player, slug, team, team_id, league, goals")
        .eq("season", season),
      comp,
    )
      .order("goals", { ascending: false })
      .limit(BOARD_ROWS),
    scopeLeague(
      supabase
        .from("players")
        .select("player, slug, team, team_id, league, assists")
        .eq("season", season),
      comp,
    )
      .order("assists", { ascending: false })
      .limit(BOARD_ROWS),
  ])

  return {
    topScorers: (scorers || []) as Row[],
    topAssisters: (assisters || []) as Row[],
  }
}

async function Content({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; comp?: string }>
}) {
  // Awaited here, inside the Suspense boundary: cacheComponents won't let a
  // prerendered route read request data at the top level.
  const sp = await searchParams
  const season = resolveSeason(sp.season)
  const comp = resolveCompetition(sp.comp)
  const scope = scopeQuery(season, comp)
  const label =
    comp === "all"
      ? `${season} · All (League + UCL)`
      : `${season} · ${COMPETITION_LABEL[comp]}`
  const [
    { topScorers, topAssisters },
    { boards: miniBoards, finishing },
    { weeks, leagueWeeks, shape, leagueSplits, quadrant, possession },
  ] = await Promise.all([
    loadBoards(season, comp),
    loadMiniBoards(season, comp),
    loadMatchShape(season, comp),
  ])
  const leader = topScorers[0]
  const creator = topAssisters[0]

  // One claimer per tree. The two pills live in the hero now and claim there,
  // so their slugs are burned here before the boards ask and row one of each
  // board skips the player its pill already animates. Two elements wearing one
  // view-transition-name does not degrade to "no animation for that pair" --
  // the browser abandons every transition on the page.
  const claim = playerNames()
  claim(leader?.slug)
  claim(creator?.slug)

  return (
    <>
      <div className="grid md:grid-cols-2 gap-4 sm:gap-5 stagger">
        <Board title="TOP SCORERS" rows={topScorers} statKey="goals" label={label} scope={scope} claim={claim} />
        <Board title="TOP ASSISTS" rows={topAssisters} statKey="assists" label={label} scope={scope} claim={claim} />
      </div>

      {/* The rest of the game: creation, carrying, shooting and the defensive
          side, three deep each. The two boards above only ever show the two
          things that get counted in a highlights package. */}
      <div className="mt-4 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 stagger">
        {miniBoards.map((b) => (
          <MiniBoard
            key={b.key}
            label={b.label}
            unit={b.unit}
            rows={b.rows}
            scope={scope}
            claim={claim}
          />
        ))}
      </div>

      {/* The charts. Counting boards answer "who has the most"; these answer
          the three questions a list can't: who is beating their chances, when
          the goals actually arrive, and how a game in this scope tends to
          end. */}
      <div className="mt-4 sm:mt-5 stagger">
        <FinishingChart rows={finishing} scope={scope} claim={claim} />
      </div>

      <div className="mt-3 sm:mt-4 stagger">
        <LeagueRhythm weeks={weeks} series={leagueWeeks} />
      </div>

      {/* Team level. Everything above this is players; a league is also 96
          sides with a balance between the two ends of the pitch. */}
      <div className="mt-3 sm:mt-4 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3 sm:gap-4 stagger">
        <TeamScatter
          title="ATTACK vs DEFENCE"
          hint={`${quadrant.length} teams`}
          points={quadrant}
          xLabel="Goals scored per game"
          yLabel="Conceded per game"
          // Less conceded is better, so the good end of y goes up and the
          // best teams land top-right like they do on every other scatter.
          yInvert
          corners={["Complete", "End to end", "Toothless", "Leaky"]}
        />
        <ResultSplit shape={shape} leagues={leagueSplits} />
      </div>

      <div className="mt-3 sm:mt-4 grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3 sm:gap-4 stagger">
        <TeamScatter
          title="POSSESSION vs SCORING"
          hint={`${possession.length} teams`}
          points={possession}
          xLabel="Average possession %"
          yLabel="Goals per game"
          corners={["Direct", "Dominant", "Blunt", "Sterile"]}
        />
        <LeagueSplits rows={leagueSplits} />
      </div>
    </>
  )
}

export default function Home({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; comp?: string }>
}) {
  return (
    <div className="mx-auto max-w-6xl px-3 sm:px-4 py-4 sm:py-7">
      {/* Kept close to the Upcoming card's own height (a 170px body under a
          56px header) so the row is set by the content, not by one tall
          column stretching the other. Every size here is deliberately small:
          this block is a masthead, and the page below it is the point. */}
      <div className="relative z-10 mb-5 sm:mb-6 grid gap-4 sm:gap-6 lg:grid-cols-[1fr_22rem] lg:items-stretch animate-fade-in">
        <div className="flex flex-col min-w-0">
          <h1
            className="text-2xl sm:text-3xl lg:text-4xl tracking-[-0.035em] leading-[0.95] mb-1.5"
            style={{ fontFamily: "var(--font-condensed)" }}
          >
            <span className="font-bold">Every touch.</span>{" "}
            <span className="font-normal text-muted-foreground">
              Every number.
            </span>
          </h1>
          <p className="text-muted-foreground text-[0.8rem] max-w-xl mb-3 leading-snug">
            Per-90 stats and percentile ranks for Europe&apos;s big five and the
            Champions League.
          </p>
          <div className="max-w-md w-full">
            <PlayerSearch linkToProfile placeholder="Search for a player..." />
          </div>
          <div className="mt-2.5">
            <Suspense fallback={null}>
              <CompetitionToggle />
            </Suspense>
          </div>
          {/* mt-auto only absorbs what is left over; with the copy this size
              there is almost nothing left, which is the point. */}
          <div className="mt-auto pt-3">
            <Suspense fallback={<HeadlineSkeleton />}>
              <HeadlinePills searchParams={searchParams} />
            </Suspense>
          </div>
        </div>
        <Suspense fallback={<Skeleton className="h-[226px] rounded-2xl" />}>
          <Upcoming />
        </Suspense>
      </div>

      {/* The hero fills a laptop screen, so the boards and charts under it can
          be missed entirely. Fixed rather than in the flow: an inline cue
          would add its own height to the very block we just spent a commit
          shortening. It fades out over the first scroll and is only shown
          where that fade is supported, so it can never sit there stuck. */}
      <a href="#boards" className="scroll-cue" aria-label="Skip to the leaderboards and charts">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </a>

      {/* Sits at the top of the boards, with just enough margin to clear the
          sticky nav. Anything lower as a target would scroll the leading
          scorers off the top, which is the one thing the cue should not do. */}
      <div id="boards" className="scroll-mt-20" />

      <Reveal
        fallback={
          <div>
            <BoardSkeleton />
            <MiniBoardSkeleton />
            <ChartSkeleton />
          </div>
        }
      >
        <div>
          <Content searchParams={searchParams} />
        </div>
      </Reveal>
    </div>
  )
}

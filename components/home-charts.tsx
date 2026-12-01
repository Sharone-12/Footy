import Link from "next/link"
import { PlayerTitle } from "@/components/player-title"
import { LeagueCrest, TeamCrest } from "@/components/player-avatar"

/**
 * The home page's three charts.
 *
 * All server-rendered: no chart library, no client bundle, no hydration. The
 * page is a cached RSC tree and these are the only marks on it that aren't
 * text, so paying recharts' runtime for three static shapes would be the most
 * expensive thing on the route.
 *
 * Hover is the native SVG/HTML <title> tooltip. It costs nothing, it is what
 * screen readers announce, and every value a tooltip shows is also printed on
 * the page -- a tooltip here adds detail, it never gates a number.
 *
 * Colours come from --viz-* in globals.css. Those six tokens are the only ones
 * on the site picked by running the palette validator rather than by eye: the
 * over/under pair clears colourblind separation in both themes (deuteranopia
 * dE 10.5 light, 13.6 dark, against a floor of 8), which the obvious green/red
 * does not (7.1). Re-run the checker before changing them.
 */

const BAR = "h-[10px]" // marks stay thin; the row's leftover height is air

/* ------------------------------------------------------------------ finishing */

export type FinishingRow = {
  player: string
  slug: string
  team: string
  team_id: number | null
  goals: number
  npGoals: number
  npxg: number
  shots: number
  diff: number
}

/**
 * Goals scored against goals the chances were worth, as diverging bars.
 *
 * Penalties are out of both sides of the subtraction -- non-penalty goals
 * against npxG. A penalty is worth about 0.78 xG whoever takes it, so leaving
 * them in pays a player for winning them and flatters anyone on spot-kick
 * duty; this is a chart about finishing, not about who takes them.
 */
export function FinishingChart({
  rows,
  scope,
  claim,
}: {
  rows: FinishingRow[]
  scope: string
  claim: (slug: string | null | undefined) => string | undefined
}) {
  if (!rows.length) return null
  // One scale for both arms, so a bar's length means the same on either side.
  const max = Math.max(...rows.map((r) => Math.abs(r.diff)), 0.5)
  const half = (d: number) => Math.min(50, (Math.abs(d) / max) * 50)

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h2
          className="text-base sm:text-lg font-semibold tracking-tight"
          style={{ fontFamily: "var(--font-condensed)" }}
        >
          FINISHING vs EXPECTED
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
          Non-penalty goals minus npxG. Right of the line is scoring more than
          the chances were worth; left is fewer.
        </p>
      </header>

      <ul className="px-1.5 pb-1 sm:px-2 mt-1">
        {rows.map((r) => {
          const over = r.diff >= 0
          const w = half(r.diff)
          return (
            <li key={r.slug}>
              <Link
                href={`/player/${r.slug}${scope}`}
                className="row-item flex items-center gap-2 sm:gap-3 px-2 py-1 rounded-lg"
                title={`${r.player} — ${r.goals} ${r.goals === 1 ? "goal" : "goals"} (${r.npGoals} non-penalty) from ${r.shots} shots, worth ${r.npxg.toFixed(1)} npxG: ${over ? "+" : "−"}${Math.abs(r.diff).toFixed(1)}`}
              >
                <span className="flex items-center gap-1.5 w-[6.5rem] sm:w-44 shrink-0 min-w-0">
                  {r.team_id != null && (
                    <TeamCrest teamId={r.team_id} name={r.team} size={13} />
                  )}
                  <PlayerTitle name={claim(r.slug)}>
                    <span className="block text-[0.78rem] sm:text-[0.82rem] font-medium leading-tight truncate">
                      {r.player}
                    </span>
                  </PlayerTitle>
                </span>

                <span className="relative flex-1 h-[18px] min-w-0">
                  {/* zero line: hairline, solid, one step off the surface */}
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-1/2 w-px"
                    style={{ background: "var(--chart-grid)" }}
                  />
                  {/* square at the zero line, 4px round at the data end */}
                  <span
                    aria-hidden
                    className={`absolute top-1/2 -translate-y-1/2 ${BAR} ${
                      over ? "rounded-r-[4px]" : "rounded-l-[4px]"
                    }`}
                    style={{
                      [over ? "left" : "right"]: "50%",
                      width: `${Math.round(w * 10) / 10}%`,
                      background: over ? "var(--viz-over)" : "var(--viz-under)",
                    }}
                  />
                </span>

                {/* text never wears the data colour; the sign carries it */}
                <span className="stat-figure text-[0.78rem] sm:text-sm w-11 text-right shrink-0 tabular-nums">
                  {over ? "+" : "−"}
                  {Math.abs(r.diff).toFixed(1)}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>

      {/* the diverging scale's legend: never colour alone */}
      <div className="flex items-center gap-4 px-4 pb-3.5 sm:px-5 pt-1">
        {[
          ["var(--viz-over)", "Clinical"],
          ["var(--viz-under)", "Wasteful"],
        ].map(([bg, text]) => (
          <span key={text} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="w-3 h-[10px] rounded-[3px] shrink-0"
              style={{ background: bg }}
            />
            <span className="stat-label text-[0.58rem]">{text}</span>
          </span>
        ))}
        <span className="stat-label text-[0.58rem] opacity-60 ml-auto">
          min 20 shots
        </span>
      </div>
    </section>
  )
}

/* ------------------------------------------------------- league multiples */

export type WeekPoint = { label: string; goals: number; matches: number }

export type LeagueSeries = {
  league: string
  tournamentId: number
  values: number[]
  total: number
}

/**
 * Goals per week, one small chart per league.
 *
 * Small multiples rather than five lines on one plot: five series over fifteen
 * weeks all sitting in the same 25-45 goal band is spaghetti, and the skill
 * for it is unambiguous -- past about four converging series, facet. It also
 * means each panel is a single series, so no five-way categorical palette has
 * to be defended, and each league gets room for its own crest.
 *
 * Every panel shares one y scale. Without that the shapes are not comparable
 * and the whole form is a lie: a quiet week in the Bundesliga would peak as
 * high as a busy one in La Liga.
 *
 * Champions League nights are excluded -- these are league weeks.
 */
export function LeagueRhythm({
  weeks,
  series,
}: {
  weeks: WeekPoint[]
  series: LeagueSeries[]
}) {
  if (series.length < 2 || weeks.length < 3) return null

  const W = 170
  const H = 58
  const max = Math.max(...series.flatMap((s) => s.values), 1)
  const r1 = (v: number) => Math.round(v * 10) / 10
  const px = (i: number) => r1((i * W) / (weeks.length - 1))
  const py = (v: number) => r1(H - 3 - (v / max) * (H - 9))

  const span = `${weeks[0].label} – ${weeks[weeks.length - 1].label}`

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem]">GOALS BY WEEK, BY LEAGUE</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">
          {span} · same scale, peak {max}
        </span>
      </header>
      <div className="px-3 pb-4 pt-1 sm:px-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-3 gap-y-3">
        {series.map((s) => {
          const line = s.values.map((v, i) => `${i ? "L" : "M"}${px(i)} ${py(v)}`).join(" ")
          const area = `${line} L${px(s.values.length - 1)} ${H - 3} L0 ${H - 3} Z`
          const peak = Math.max(...s.values)
          const peakWeek = weeks[s.values.indexOf(peak)]?.label ?? ""
          return (
            <div key={s.league} className="min-w-0">
              <div className="flex items-center gap-1.5 mb-1 min-w-0">
                {s.tournamentId > 0 && (
                  <LeagueCrest tournamentId={s.tournamentId} name={s.league} size={16} />
                )}
                <span className="text-[0.68rem] font-medium truncate flex-1 min-w-0">
                  {s.league}
                </span>
                {/* No season total here. These panels cover the plotted weeks
                    only, which trims a part-played week off each end, so the
                    figure would sit a dozen goals under the one the goals-by-
                    competition strips print -- two totals for one league on
                    one page. The strips own the totals; these own the shape. */}
              </div>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                role="img"
                aria-label={`${s.league}, ${s.total} goals between ${weeks[0].label} and ${
                  weeks[weeks.length - 1].label
                }. ${weeks.map((w, i) => `${w.label} ${s.values[i]}`).join(", ")}`}
                style={{ display: "block", overflow: "visible" }}
              >
                <title>{`${s.league}: ${s.total} goals, busiest week ${peakWeek} with ${peak}`}</title>
                {/* baseline only: on a chart this size a grid is noise */}
                <line x1="0" x2={W} y1={H - 3} y2={H - 3}
                  stroke="var(--chart-grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <path d={area} fill="var(--pitch)" fillOpacity="0.1" />
                <path d={line} fill="none" stroke="var(--pitch)" strokeWidth="2"
                  strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
          )
        })}
      </div>
      <p className="px-4 sm:px-5 pb-3.5 text-[0.62rem] text-muted-foreground leading-relaxed">
        League games only. The weeks that drop to nothing are international
        breaks, when no league football is played.
      </p>
    </section>
  )
}

/* -------------------------------------------------------------- result split */

export type ResultShape = {
  home: number
  draw: number
  away: number
  matches: number
  goals: number
}

/** How games finish, as one whole split into three, then where the goals were. */
export function ResultSplit({
  shape,
  leagues,
}: {
  shape: ResultShape
  leagues: LeagueSplit[]
}) {
  const { home, draw, away, matches, goals } = shape
  if (!matches) return null

  // Sorted by volume, every bar the same colour: shading them by size would
  // spend the one free channel restating the length they already carry.
  // These are every competition in scope, so they sum to the GOALS figure
  // above them -- dropping the Champions League here would leave the strips
  // and the headline disagreeing.
  const byGoals = [...leagues].sort((a, b) => b.goals - a.goals)
  const mostGoals = byGoals[0]?.goals || 1

  const parts = [
    { key: "home", n: home, name: "Home win", bg: "var(--viz-over)", ink: "var(--viz-over-ink)" },
    { key: "draw", n: draw, name: "Draw", bg: "var(--viz-draw)", ink: "var(--viz-draw-ink)" },
    { key: "away", n: away, name: "Away win", bg: "var(--viz-under)", ink: "var(--viz-under-ink)" },
  ].filter((p) => p.n > 0) // a part at zero draws nothing

  const figures = [
    { label: "MATCHES", value: matches.toLocaleString("en-GB") },
    { label: "GOALS", value: goals.toLocaleString("en-GB") },
    { label: "PER GAME", value: (goals / matches).toFixed(2) },
  ]

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem]">HOW GAMES FINISH</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">finished only</span>
      </header>

      <div className="px-4 sm:px-5 pb-4 pt-2">
        <div className="flex gap-4 sm:gap-6 mb-4">
          {figures.map((f) => (
            <span key={f.label} className="min-w-0">
              <span className="stat-label text-[0.55rem] block">{f.label}</span>
              <span className="stat-figure text-xl sm:text-2xl block leading-tight">
                {f.value}
              </span>
            </span>
          ))}
        </div>

        {/* 28px tall, 2px surface gaps doing the separating -- no borders */}
        <div className="flex h-7 gap-[2px]">
          {parts.map((p) => {
            const share = (p.n / matches) * 100
            return (
              <span
                key={p.key}
                className="rounded-[4px] flex items-center px-2 overflow-hidden"
                style={{ width: `${Math.round(share * 10) / 10}%`, background: p.bg }}
                title={`${p.name}: ${p.n} of ${matches} (${share.toFixed(1)}%)`}
              >
                {/* only printed where it fits; the tooltip always has it */}
                {share >= 9 && (
                  <span
                    className="text-[0.7rem] font-semibold tabular-nums whitespace-nowrap"
                    style={{ color: p.ink }}
                  >
                    {Math.round(share)}%
                  </span>
                )}
              </span>
            )
          })}
        </div>

        {/* names in block order, and no numbers repeated */}
        <div className="flex items-center gap-3 sm:gap-4 mt-2.5 flex-wrap">
          {parts.map((p) => (
            <span key={p.key} className="flex items-center gap-1.5">
              <span aria-hidden className="w-3 h-[10px] rounded-[3px] shrink-0" style={{ background: p.bg }} />
              <span className="stat-label text-[0.58rem]">{p.name}</span>
            </span>
          ))}
        </div>

        {byGoals.length > 1 && (
          <div className="mt-5 pt-4 border-t border-[var(--border)]">
            <h4 className="stat-label text-[0.58rem] mb-2.5">GOALS BY COMPETITION</h4>
            <ul>
              {byGoals.map((l) => (
                <li
                  key={l.league}
                  className="flex items-center gap-2 py-[5px]"
                  title={`${l.league}: ${l.goals} goals in ${l.matches} matches (${(l.goals / l.matches).toFixed(2)} per game)`}
                >
                  {l.tournamentId > 0 && (
                    <LeagueCrest tournamentId={l.tournamentId} name={l.league} size={15} />
                  )}
                  <span className="text-[0.7rem] w-[4.6rem] sm:w-[5.4rem] shrink-0 truncate text-muted-foreground">
                    {l.league}
                  </span>
                  {/* square at the baseline, 4px round at the data end */}
                  <span className="flex-1 min-w-0 h-[9px] flex">
                    <span
                      className="h-full rounded-r-[4px]"
                      style={{
                        width: `${Math.round((l.goals / mostGoals) * 1000) / 10}%`,
                        background: "var(--pitch)",
                      }}
                    />
                  </span>
                  <span className="stat-figure text-[0.74rem] w-9 text-right shrink-0 tabular-nums">
                    {l.goals}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- team scatter */

export type ScatterPoint = {
  name: string
  x: number
  y: number
  tip: string
  /** Named on the plot. Only the few that carry the story are. */
  mark?: boolean
}

/**
 * One scatter, used twice: the attack/defence quadrant and possession against
 * scoring. Two charts of the same shape are one component with two sets of
 * axes, not two components.
 *
 * `yInvert` puts the low end of y at the top, for an axis where less is
 * better (goals conceded). Quadrant guides sit on the means, so "above
 * average" means above this scope's average rather than a number picked to
 * make the quadrants look even.
 */
export function TeamScatter({
  title,
  hint,
  points,
  xLabel,
  yLabel,
  corners,
  yInvert = false,
}: {
  title: string
  hint: string
  points: ScatterPoint[]
  xLabel: string
  yLabel: string
  /** [topLeft, topRight, bottomLeft, bottomRight], drawn in the corners. */
  corners?: [string, string, string, string]
  yInvert?: boolean
}) {
  if (points.length < 4) return null

  const W = 620
  const H = 300
  const padL = 40
  const padR = 16
  const padT = 16
  const padB = 36

  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const pad = (lo: number, hi: number) => {
    const span = hi - lo || 1
    return [lo - span * 0.08, hi + span * 0.08] as const
  }
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs))
  const [y0, y1] = pad(Math.min(...ys), Math.max(...ys))
  const xMean = xs.reduce((a, b) => a + b, 0) / xs.length
  const yMean = ys.reduce((a, b) => a + b, 0) / ys.length

  const r1 = (v: number) => Math.round(v * 10) / 10
  const px = (v: number) => r1(padL + ((v - x0) / (x1 - x0)) * (W - padL - padR))
  const py = (v: number) => {
    const t = (v - y0) / (y1 - y0)
    return r1(padT + (yInvert ? t : 1 - t) * (H - padT - padB))
  }
  const n1 = (v: number) => v.toFixed(1)

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem]">{title}</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">{hint}</span>
      </header>
      <div className="px-2 pb-3 sm:px-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          role="img"
          aria-label={`${title}. ${xLabel} against ${yLabel}. ${points
            .filter((p) => p.mark)
            .map((p) => p.tip)
            .join("; ")}`}
          style={{ display: "block", overflow: "visible" }}
        >
          {/* the two means, as the quadrant guides */}
          <line x1={px(xMean)} x2={px(xMean)} y1={padT} y2={H - padB}
            stroke="var(--chart-grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1={padL} x2={W - padR} y1={py(yMean)} y2={py(yMean)}
            stroke="var(--chart-grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />

          {corners && (
            <>
              <text x={padL + 6} y={padT + 12} fontSize="8.5" fill="var(--muted-foreground)" opacity="0.75">{corners[0]}</text>
              <text x={W - padR - 6} y={padT + 12} textAnchor="end" fontSize="8.5" fill="var(--muted-foreground)" opacity="0.75">{corners[1]}</text>
              <text x={padL + 6} y={H - padB - 6} fontSize="8.5" fill="var(--muted-foreground)" opacity="0.75">{corners[2]}</text>
              <text x={W - padR - 6} y={H - padB - 6} textAnchor="end" fontSize="8.5" fill="var(--muted-foreground)" opacity="0.75">{corners[3]}</text>
            </>
          )}

          {/* axis ends only: the dots are the data, the numbers are context */}
          <text x={padL} y={H - padB + 14} fontSize="9" fill="var(--muted-foreground)" style={{ fontVariantNumeric: "tabular-nums" }}>{n1(x0)}</text>
          <text x={W - padR} y={H - padB + 14} textAnchor="end" fontSize="9" fill="var(--muted-foreground)" style={{ fontVariantNumeric: "tabular-nums" }}>{n1(x1)}</text>
          <text x={(padL + W - padR) / 2} y={H - padB + 27} textAnchor="middle" fontSize="9" fill="var(--muted-foreground)">{xLabel}</text>
          <text x={padL - 6} y={py(yInvert ? y0 : y1) + 4} textAnchor="end" fontSize="9" fill="var(--muted-foreground)" style={{ fontVariantNumeric: "tabular-nums" }}>{n1(yInvert ? y0 : y1)}</text>
          <text x={padL - 6} y={py(yInvert ? y1 : y0) + 4} textAnchor="end" fontSize="9" fill="var(--muted-foreground)" style={{ fontVariantNumeric: "tabular-nums" }}>{n1(yInvert ? y1 : y0)}</text>
          <text x={11} y={(padT + H - padB) / 2} textAnchor="middle" fontSize="9" fill="var(--muted-foreground)"
            transform={`rotate(-90 11 ${(padT + H - padB) / 2})`}>{yLabel}</text>

          {/* every dot >=8px across with a 2px ring in the surface colour */}
          {points.map((p, i) => (
            <circle key={`d${i}`} cx={px(p.x)} cy={py(p.y)} r="4"
              fill="var(--pitch)"
              fillOpacity={p.mark ? 1 : 0.45}
              stroke="var(--card)" strokeWidth="2" />
          ))}

          {points.map((p, i) =>
            p.mark ? (
              <text key={`l${i}`}
                x={px(p.x) + (px(p.x) > (padL + W - padR) / 2 ? -8 : 8)}
                y={py(p.y) + 3.5}
                textAnchor={px(p.x) > (padL + W - padR) / 2 ? "end" : "start"}
                fontSize="9.5" fontWeight="600" fill="var(--foreground)">
                {p.name}
              </text>
            ) : null,
          )}

          {/* hit targets wider than the marks, per the dense-scatter rule */}
          {points.map((p, i) => (
            <circle key={`h${i}`} cx={px(p.x)} cy={py(p.y)} r="11" fill="transparent">
              <title>{p.tip}</title>
            </circle>
          ))}
        </svg>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ league splits */

export type LeagueSplit = {
  league: string
  tournamentId: number
  home: number
  draw: number
  away: number
  matches: number
  goals: number
}

/**
 * Home advantage league by league, as small multiples of one thin bar.
 *
 * The thin segmented bar carries no text, so the home-win share rides in its
 * own column instead of inside the fill.
 */
export function LeagueSplits({ rows }: { rows: LeagueSplit[] }) {
  if (rows.length < 2) return null

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem]">HOME ADVANTAGE</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">by competition</span>
      </header>
      <div className="px-4 sm:px-5 pb-4 pt-2">
        <ul>
          {rows.map((r) => {
            const parts = [
              { k: "h", n: r.home, name: "Home win", bg: "var(--viz-over)" },
              { k: "d", n: r.draw, name: "Draw", bg: "var(--viz-draw)" },
              { k: "a", n: r.away, name: "Away win", bg: "var(--viz-under)" },
            ].filter((p) => p.n > 0)
            return (
              <li key={r.league} className="flex items-center gap-2.5 py-1.5">
                <span className="text-[0.72rem] w-[5.2rem] sm:w-28 shrink-0 truncate text-muted-foreground">
                  {r.league}
                </span>
                <span
                  className="flex-1 flex h-2 gap-[2px] min-w-0"
                  title={`${r.league}: ${r.home} home wins, ${r.draw} draws, ${r.away} away wins from ${r.matches}`}
                >
                  {parts.map((p, i) => (
                    <span
                      key={p.k}
                      className={`${i === 0 ? "rounded-l-full" : ""} ${
                        i === parts.length - 1 ? "rounded-r-full" : ""
                      }`}
                      style={{ width: `${Math.round((p.n / r.matches) * 1000) / 10}%`, background: p.bg }}
                    />
                  ))}
                </span>
                <span className="stat-figure text-[0.78rem] w-10 text-right shrink-0 tabular-nums">
                  {Math.round((r.home / r.matches) * 100)}%
                </span>
              </li>
            )
          })}
        </ul>
        <div className="flex items-center gap-3 sm:gap-4 mt-2 flex-wrap">
          {[
            ["var(--viz-over)", "Home win"],
            ["var(--viz-draw)", "Draw"],
            ["var(--viz-under)", "Away win"],
          ].map(([bg, text]) => (
            <span key={text} className="flex items-center gap-1.5">
              <span aria-hidden className="w-3 h-[8px] rounded-full shrink-0" style={{ background: bg }} />
              <span className="stat-label text-[0.58rem]">{text}</span>
            </span>
          ))}
          <span className="stat-label text-[0.58rem] opacity-60 ml-auto">% = home wins</span>
        </div>
      </div>
    </section>
  )
}

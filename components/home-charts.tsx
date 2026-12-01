import Link from "next/link"
import { PlayerTitle } from "@/components/player-title"
import { TeamCrest } from "@/components/player-avatar"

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

/* ------------------------------------------------------------- season rhythm */

export type WeekPoint = { label: string; goals: number; matches: number }

/**
 * Goals per week across the season, as an area.
 *
 * Totals rather than a per-game rate, because the shape is the point: the
 * international breaks really are weeks with no football, and a rate would
 * paper over them at roughly three goals a game like every other week. Weeks
 * with no fixtures are carried as zero for the same reason. The loader trims
 * a part-played week off either end so the line doesn't dive on a Tuesday.
 */
export function SeasonRhythm({ weeks }: { weeks: WeekPoint[] }) {
  if (weeks.length < 3) return null

  const W = 620
  const H = 190
  const padL = 30
  const padR = 14
  const padT = 16
  const padB = 30 // the x-axis band lives inside the viewBox, so it can't clip

  const max = Math.max(...weeks.map((w) => w.goals), 1)
  // A round ceiling so the gridline labels are round numbers too.
  const step = max > 400 ? 100 : max > 150 ? 50 : 20
  const top = Math.ceil(max / step) * step

  // Rounded at the source: unrounded, these land in the markup as
  // 359.14285714285717 on every coordinate of every mark.
  const r1 = (v: number) => Math.round(v * 10) / 10
  const x = (i: number) => r1(padL + (i * (W - padL - padR)) / (weeks.length - 1))
  const y = (v: number) => r1(H - padB - (v / top) * (H - padT - padB))

  const line = weeks.map((w, i) => `${i ? "L" : "M"}${x(i)} ${y(w.goals)}`).join(" ")
  const area = `${line} L${x(weeks.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`

  const peak = weeks.reduce((a, b) => (b.goals > a.goals ? b : a), weeks[0])
  const peakAt = weeks.indexOf(peak)
  const lastAt = weeks.length - 1
  const ticks = [0, top / 2, top]
  // Label about four weeks, from the right, so the latest one always gets one.
  const everyN = Math.max(1, Math.ceil(weeks.length / 4))

  return (
    <section className="surface rounded-2xl bg-card overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-1 sm:px-5 sm:pt-5">
        <h3 className="stat-label text-[0.62rem] sm:text-[0.68rem]">GOALS BY WEEK</h3>
        <span className="stat-label text-[0.55rem] opacity-60 shrink-0">
          {weeks.some((w) => w.matches === 0)
            ? "0 = international break"
            : `${weeks.length} matchweeks`}
        </span>
      </header>
      <div className="px-2 pb-3 sm:px-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          role="img"
          aria-label={`Goals per week: ${weeks.map((w) => `${w.label} ${w.goals}`).join(", ")}`}
          style={{ display: "block", overflow: "visible" }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--chart-grid)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <text
                x={padL - 6}
                y={y(t) + 3.5}
                textAnchor="end"
                fontSize="9"
                fill="var(--muted-foreground)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {t}
              </text>
            </g>
          ))}

          <path d={area} fill="var(--pitch)" fillOpacity="0.1" />
          <path
            d={line}
            fill="none"
            stroke="var(--pitch)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />

          {/* end marker: >=8px across, with a 2px ring in the surface colour */}
          <circle cx={x(lastAt)} cy={y(weeks[lastAt].goals)} r="4"
            fill="var(--pitch)" stroke="var(--card)" strokeWidth="2" />
          {peakAt !== lastAt && (
            <circle cx={x(peakAt)} cy={y(peak.goals)} r="4"
              fill="var(--pitch)" stroke="var(--card)" strokeWidth="2" />
          )}

          {/* label the extreme and the endpoint only, never every point */}
          {[peakAt, lastAt].filter((v, i, a) => a.indexOf(v) === i).map((i) => {
            const above = y(weeks[i].goals) - 9
            return (
              <text
                key={`v${i}`}
                x={x(i)}
                // A peak close to the ceiling would set its label on the top
                // gridline; drop it under the marker instead.
                y={above < padT + 2 ? r1(y(weeks[i].goals) + 15) : r1(above)}
                textAnchor={i === lastAt && weeks.length > 1 ? "end" : "middle"}
                fontSize="10"
                fontWeight="600"
                fill="var(--foreground)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {weeks[i].goals}
              </text>
            )
          })}

          {weeks.map((w, i) =>
            (weeks.length - 1 - i) % everyN === 0 ? (
              <text
                key={`x${i}`}
                x={x(i)}
                y={H - padB + 15}
                textAnchor="middle"
                fontSize="9"
                fill="var(--muted-foreground)"
              >
                {w.label}
              </text>
            ) : null,
          )}

          {/* hover/hit layer: a full-height slot per week, wider than the mark */}
          {weeks.map((w, i) => {
            const slot = r1((W - padL - padR) / weeks.length)
            return (
              <rect
                key={`h${i}`}
                x={r1(x(i) - slot / 2)}
                y={padT - 10}
                width={slot}
                height={H - padT - padB + 20}
                fill="transparent"
              >
                <title>{`${w.label}: ${w.goals} goals in ${w.matches} ${w.matches === 1 ? "match" : "matches"}`}</title>
              </rect>
            )
          })}
        </svg>
      </div>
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

/** How games finish, as one whole split into three. */
export function ResultSplit({ shape }: { shape: ResultShape }) {
  const { home, draw, away, matches, goals } = shape
  if (!matches) return null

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
      </div>
    </section>
  )
}

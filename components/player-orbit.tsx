import Link from "next/link"
import { scopeQuery, type Competition } from "@/lib/competition"
import { similarPlayers, type Fingerprint, type Match } from "@/lib/dna"
import { PlayerAvatar } from "@/components/player-avatar"
import { OrbitPicker } from "@/components/orbit-picker"

/**
 * The orbit: one player at the centre, their closest stylistic matches around
 * them, distance from the middle standing for how alike they are.
 *
 * The maths is the DNA engine the player pages already use -- every player is
 * a vector of z-scored per-90s and similarity is the cosine between two of
 * them, so this reads shape of game rather than quality. A quiet season of
 * the same kind of football still lands close in.
 *
 * Matches come from the centre player's own role. Cosine across all
 * outfielders cheerfully pairs a holding midfielder with a centre-back --
 * both defend, both pass, neither shoots -- which is true of the vectors and
 * useless as a comparison. "Statistically similar central midfielders" is the
 * claim this chart can actually support.
 */

/** Rings, outermost last. Under the last one is too loose to be worth drawing. */
const RINGS = [90, 80, 70, 60, 50] as const
const FLOOR = RINGS[RINGS.length - 1]
const MAX_SATELLITES = 6

/** Percentages of the box, so the geometry holds at any width unmeasured. */
const R_INNER = 23
const R_OUTER = 40

const ROLE_PLURAL: Record<string, string> = {
  Striker: "strikers",
  Winger: "wingers",
  "Attacking Mid": "attacking midfielders",
  "Central Mid": "central midfielders",
  "Full-Back": "full-backs",
  "Centre-Back": "centre-backs",
}

/**
 * Where a similarity sits between the inner and outer ring. Linear in the
 * percentage, so 90 to 80 spans the same distance as 60 to 50: a ring has to
 * mean one thing the whole way out or the picture lies about the gaps.
 */
function radiusFor(similarity: number): number {
  const s = Math.max(FLOOR, Math.min(RINGS[0], similarity))
  return R_INNER + ((RINGS[0] - s) / (RINGS[0] - FLOOR)) * (R_OUTER - R_INNER)
}

/**
 * Where the i-th satellite sits, clockwise from the top.
 *
 * Offset by half a step on purpose. Starting flush at the top puts a portrait
 * at dead bottom on any even count, which is exactly where the ring scale is
 * printed -- six matches and the 90/80/70/60/50 column came out underneath a
 * player's face. Half a step keeps both the top and bottom of the dial clear.
 */
function angleFor(i: number, n: number): number {
  return ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2
}

/** Unrounded, these ship as left:71.75888827008401% on every portrait. */
const pct = (v: number) => Math.round(v * 100) / 100

export function PlayerOrbit({
  centre,
  pool,
  season,
  comp,
}: {
  centre: Fingerprint | null
  pool: Fingerprint[]
  season: string
  comp: Competition
}) {
  const scope = scopeQuery(season, comp)
  const surname = centre ? centre.player.split(" ").slice(-1)[0] : ""

  const header = (
    <header className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2
          className="text-base sm:text-lg font-semibold tracking-tight"
          style={{ fontFamily: "var(--font-condensed)" }}
        >
          {centre ? `${surname}'s Orbit` : "Player Orbit"}
        </h2>
        <span className="stat-label text-[0.6rem] sm:text-xs">
          {centre && ROLE_PLURAL[centre.role]
            ? `Statistically similar ${ROLE_PLURAL[centre.role]}`
            : "Statistically similar players"}
        </span>
      </div>
      <div className="mt-3 max-w-sm">
        <OrbitPicker />
      </div>
    </header>
  )

  if (!centre) {
    return (
      <section id="orbit" className="surface rounded-2xl bg-card overflow-hidden scroll-mt-20">
        {header}
        <p className="px-4 sm:px-5 pb-5 text-sm text-muted-foreground">
          Search above for any outfielder with enough minutes this season.
        </p>
      </section>
    )
  }

  const matches: Match[] = similarPlayers(centre, pool)
    .filter((m) => m.role === centre.role && m.similarity >= FLOOR)
    .slice(0, MAX_SATELLITES)

  return (
    <section id="orbit" className="surface rounded-2xl bg-card overflow-hidden scroll-mt-20">
      {header}

      {matches.length < 2 ? (
        <p className="px-4 sm:px-5 pb-5 text-sm text-muted-foreground">
          No one else plays close enough to {centre.player} this season to draw
          an orbit — the nearest {ROLE_PLURAL[centre.role] ?? "player"} comes in
          under {FLOOR}% alike.
        </p>
      ) : (
        <>
          {/* A square box with everything inside placed in percentages, so it
              scales with the column and needs nothing measured at runtime. */}
          <div className="relative mx-auto w-full max-w-[34rem] aspect-square">
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
              {RINGS.map((r) => (
                <circle
                  key={r}
                  cx="50"
                  cy="50"
                  r={radiusFor(r)}
                  fill="none"
                  stroke="var(--chart-grid)"
                  strokeWidth="0.25"
                />
              ))}
              {matches.map((m, i) => {
                const a = angleFor(i, matches.length)
                const r = radiusFor(m.similarity)
                return (
                  <line
                    key={m.slug}
                    x1="50"
                    y1="50"
                    x2={50 + Math.cos(a) * r}
                    y2={50 + Math.sin(a) * r}
                    stroke="var(--chart-grid)"
                    strokeWidth="0.25"
                    strokeDasharray="1.4 1.6"
                  />
                )
              })}
              {/* The scale, sat on the rings it names, down the middle. */}
              {RINGS.map((r) => (
                <text
                  key={`t${r}`}
                  x="50"
                  y={50 + radiusFor(r) + 1}
                  textAnchor="middle"
                  fontSize="2.4"
                  fill="var(--muted-foreground)"
                  opacity="0.5"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {r}%
                </text>
              ))}
            </svg>

            <Link
              href={`/player/${centre.slug}${scope}`}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 group"
              title={`${centre.player} — ${centre.team}`}
            >
              <span className="block rounded-full ring-[3px] ring-offset-2 ring-offset-[var(--card)] transition-transform group-hover:scale-105"
                style={{ ["--tw-ring-color" as string]: "var(--pitch)" }}>
                <PlayerAvatar
                  playerId={centre.player_id ?? centre.slug}
                  name={centre.player}
                  size={88}
                />
              </span>
            </Link>

            {matches.map((m, i) => {
              const a = angleFor(i, matches.length)
              const r = radiusFor(m.similarity)
              // Label below the portrait on the bottom half and above it on
              // the top, so it always lands outside the rings rather than
              // across them.
              const below = Math.sin(a) > 0.1
              return (
                <Link
                  key={m.slug}
                  href={`/player/${m.slug}${scope}`}
                  className="absolute -translate-x-1/2 -translate-y-1/2 group"
                  style={{
                    left: `${pct(50 + Math.cos(a) * r)}%`,
                    top: `${pct(50 + Math.sin(a) * r)}%`,
                  }}
                  title={`${m.player} — ${m.team}, ${m.similarity}% similar`}
                >
                  <span className={`flex items-center gap-1 ${below ? "flex-col" : "flex-col-reverse"}`}>
                    <span className="block rounded-full ring-2 ring-[var(--card)] transition-transform group-hover:scale-110">
                      <PlayerAvatar
                        playerId={m.player_id ?? m.slug}
                        name={m.player}
                        size={44}
                      />
                    </span>
                    <span className="w-[6.8rem] text-center leading-tight">
                      <span className="block text-[0.72rem] font-semibold truncate">{m.player}</span>
                      <span
                        className="block text-[0.7rem] font-semibold tabular-nums"
                        style={{ color: "var(--pitch)" }}
                      >
                        {m.similarity}% similar
                      </span>
                      <span className="block text-[0.6rem] text-muted-foreground truncate">
                        {m.team}
                      </span>
                    </span>
                  </span>
                </Link>
              )
            })}
          </div>

          <p className="px-4 sm:px-5 pb-4 pt-2 text-[0.68rem] text-muted-foreground leading-relaxed">
            Closer in is more alike. Similarity is the cosine between two
            players&apos; z-scored per-90 profiles for this season, so it reads
            style rather than quality, and only{" "}
            {ROLE_PLURAL[centre.role] ?? "players in the same position"} are
            compared.
          </p>
        </>
      )}
    </section>
  )
}

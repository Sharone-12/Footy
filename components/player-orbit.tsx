import Link from "next/link"
import { scopeQuery, type Competition } from "@/lib/competition"
import { similarPlayers, type Fingerprint, type Match } from "@/lib/dna"
import { PlayerAvatar } from "@/components/player-avatar"
import { OrbitPicker } from "@/components/orbit-picker"
import { LEAGUE_HUE } from "@/lib/teams"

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
 * useless as a comparison.
 */

/** Rings, outermost last. Under the last one is too loose to be worth drawing. */
const RINGS = [90, 80, 70, 60, 50] as const
const FLOOR = RINGS[RINGS.length - 1]
const MAX_SATELLITES = 6

/** Percentages of the box, so the geometry holds at any width unmeasured. */
const R_INNER = 24
const R_OUTER = 39

/**
 * How far into the portrait each circle crops.
 *
 * The feed's images are 150x150 and opaque -- lossy WebP, no alpha -- framed
 * head-and-shoulders, so an untouched crop hands every circle a band of that
 * club's shirt along the bottom and no background colour can be put behind
 * them. 1.45 clears the shoulders and leaves the head on the plain studio
 * backdrop, which is the only thing all these photographs share.
 */
const PORTRAIT_ZOOM = 1.45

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
 * at dead bottom on any even count, and leaves both poles of the dial crowded.
 */
function angleFor(i: number, n: number): number {
  return ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2
}

/** Unrounded, these ship as left:71.75888827008401% on every portrait. */
const pct = (v: number) => Math.round(v * 100) / 100

/**
 * A portrait on the card's own background inside one flat league-coloured
 * ring.
 *
 * Deliberately not the club colour behind the player: every portrait then
 * carried a different coloured rim at a different apparent thickness, because
 * these are cut-outs and each one meets the circle's edge somewhere else. One
 * ring of one width, coloured by competition, is the only mark here -- and it
 * means the same thing on every face.
 */
function Portrait({
  m,
  size,
  ringWidth = 3,
}: {
  m: { player: string; league: string; player_id: number | null; slug: string }
  size: number
  ringWidth?: number
}) {
  const hue = LEAGUE_HUE[m.league]
  const ring = hue ? `oklch(${hue})` : "var(--border)"
  return (
    <span
      className="block"
      style={{
        borderRadius: 999,
        boxShadow: `0 0 0 ${ringWidth}px ${ring}`,
      }}
    >
      <PlayerAvatar
        playerId={m.player_id ?? m.slug}
        name={m.player}
        size={size}
        bg="var(--card)"
        // One value for every circle on the panel, centre included, so the
        // crop is identical on all of them.
        zoom={PORTRAIT_ZOOM}
      />
    </span>
  )
}

export type OrbitMiss = {
  slug: string
  player: string | null
  minutes: number | null
  role: string | null
}

export function PlayerOrbit({
  centre,
  pool,
  season,
  comp,
  missing = null,
  floor = 0,
}: {
  centre: Fingerprint | null
  pool: Fingerprint[]
  season: string
  comp: Competition
  /** Set when ?orbit= named someone the cohort does not hold. */
  missing?: OrbitMiss | null
  /** Lowest minutes in the cohort -- the bar a player has to clear. */
  floor?: number
}) {
  const scope = scopeQuery(season, comp)
  const surname = centre ? centre.player.split(" ").slice(-1)[0] : ""
  const roleLabel = centre ? ROLE_PLURAL[centre.role] ?? "players" : "players"

  const header = (
    <header className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
      <div className="min-w-0 flex-1">
        <h2
          className="text-base sm:text-lg font-semibold tracking-tight leading-tight"
          style={{ fontFamily: "var(--font-condensed)" }}
        >
          {centre ? `${surname}'s Orbit` : "Player Orbit"}
        </h2>
        <p className="stat-label text-[0.58rem] sm:text-[0.62rem] mt-0.5">
          {centre ? `Statistically similar ${roleLabel}` : "Statistically similar players"}
        </p>
      </div>
      {/* Labelled and boxed. Unlabelled in the corner it was a pale outline on
          a pale card -- the one control on the panel, and the easiest thing
          here to miss entirely. */}
      <div className="w-full sm:w-[20rem] shrink-0 rounded-xl p-2 bg-[var(--muted)]/60 border border-[var(--border)]">
        <span className="stat-label text-[0.55rem] block mb-1 px-1" style={{ color: "var(--pitch)" }}>
          Centre the orbit on anyone
        </span>
        <OrbitPicker />
      </div>
    </header>
  )

  if (!centre) {
    const named = missing?.player ?? missing?.slug.replace(/-/g, " ")
    return (
      <section id="orbit" className="surface rounded-2xl bg-card overflow-hidden scroll-mt-20">
        {header}
        <div className="px-4 sm:px-5 pb-5 text-sm text-muted-foreground">
          {missing ? (
            <p>
              <span className="text-foreground font-medium">{named}</span>{" "}
              {missing.role === "Goalkeeper"
                ? "keeps goal, and the orbit only compares outfielders."
                : missing.minutes != null
                  ? `has played ${missing.minutes} minutes this season. The orbit needs ${floor} before a per-90 profile is worth trusting, so there is no shape to match on yet.`
                  : "is not in this season's numbers."}{" "}
              {/* Without this the panel was a dead end: ?orbit= stays in the
                  URL, so every render came back empty. */}
              <Link href={`/signals${scope}#orbit`} className="underline underline-offset-2 hover:text-foreground">
                Back to the default
              </Link>
              , or search again above.
            </p>
          ) : (
            <p>Search above for any outfielder with enough minutes this season.</p>
          )}
        </div>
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
          an orbit — the nearest {roleLabel.replace(/s$/, "")} comes in under{" "}
          {FLOOR}% alike.
        </p>
      ) : (
        <>
          {/* The dial does not need the whole width, and the ranked list gives
              the empty half of the card a job: exact figures, in order. */}
          <div className="px-3 sm:px-5 pb-1 grid gap-4 lg:gap-8 lg:grid-cols-[minmax(0,1fr)_17rem] items-center">
            <div className="relative w-full max-w-[30rem] mx-auto aspect-square">
              {/* No tinted wash behind the rings. A green radial gradient
                  under the middle read as a smudge on the card rather than as
                  depth, and the rings carry the structure on their own. */}
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
                {RINGS.map((r, i) => (
                  <circle
                    key={r}
                    cx="50"
                    cy="50"
                    r={radiusFor(r)}
                    fill="none"
                    stroke="var(--chart-grid)"
                    strokeWidth={i === 0 ? 0.35 : 0.22}
                    // The innermost ring is the 90% mark and the one worth
                    // seeing; the rest recede so they read as a scale.
                    opacity={i === 0 ? 0.95 : 0.55}
                  />
                ))}

                {matches.map((m, i) => {
                  const a = angleFor(i, matches.length)
                  const r = radiusFor(m.similarity)
                  return (
                    <line
                      key={m.slug}
                      x1={50 + Math.cos(a) * (R_INNER - 9)}
                      y1={50 + Math.sin(a) * (R_INNER - 9)}
                      x2={50 + Math.cos(a) * r}
                      y2={50 + Math.sin(a) * r}
                      stroke="var(--chart-grid)"
                      strokeWidth="0.3"
                      strokeDasharray="1.2 1.8"
                      opacity="0.8"
                    />
                  )
                })}
              </svg>

              <Link
                href={`/player/${centre.slug}${scope}`}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 group"
                title={`${centre.player} — ${centre.team}`}
              >
                <span className="block transition-transform group-hover:scale-[1.04]">
                  {/* Same ring, a touch thicker: the centre is the one circle
                      allowed to look different, and only by weight. */}
                  <Portrait m={centre} size={96} ringWidth={4} />
                </span>
              </Link>

              {matches.map((m, i) => {
                const a = angleFor(i, matches.length)
                const r = radiusFor(m.similarity)
                // Text always on the far side of the portrait from the middle,
                // so it reads outward and never crosses the rings.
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
                    <span
                      className={`flex items-center gap-1.5 ${below ? "flex-col" : "flex-col-reverse"}`}
                    >
                      <span className="transition-transform group-hover:scale-110">
                        <Portrait m={m} size={46} />
                      </span>
                      {/* One fixed-size block for every satellite, so the six
                          labels line up instead of each sitting at its own
                          height and width. */}
                      <span className="w-[7.4rem] h-[3.1rem] flex flex-col justify-center text-center leading-tight">
                        <span className="block text-[0.73rem] font-semibold truncate">
                          {m.player}
                        </span>
                        <span
                          className="block text-[0.72rem] font-bold tabular-nums"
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

            {/* The figures, in order. The dial shows the shape; this says by
                exactly how much, which the rings alone never could. */}
            <ol className="space-y-1">
              {matches.map((m, i) => (
                <li key={m.slug}>
                  <Link
                    href={`/player/${m.slug}${scope}`}
                    className="row-item flex items-center gap-2.5 px-2 py-1.5 rounded-xl"
                  >
                    <span className="rank-badge shrink-0 !w-5 !h-5 !text-[0.62rem]" data-rank={i + 1}>
                      {i + 1}
                    </span>
                    <Portrait m={m} size={26} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[0.78rem] font-medium truncate leading-tight">
                        {m.player}
                      </span>
                      <span className="block text-[0.62rem] text-muted-foreground truncate">
                        {m.team}
                      </span>
                      <span className="mt-1 block h-[3px] rounded-full bg-foreground/[0.07] overflow-hidden">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            // Scaled across the drawn range, not from zero: at
                            // 50-100 every bar would sit past half and the gaps
                            // between them would vanish.
                            width: `${pct(((m.similarity - FLOOR) / (100 - FLOOR)) * 100)}%`,
                            background: "var(--pitch)",
                          }}
                        />
                      </span>
                    </span>
                    <span
                      className="stat-figure text-[0.82rem] shrink-0 tabular-nums"
                      style={{ color: "var(--pitch)" }}
                    >
                      {m.similarity}%
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>

          <p className="px-4 sm:px-5 pb-4 pt-3 text-[0.66rem] text-muted-foreground leading-relaxed">
            Closer in is more alike — the rings run from {RINGS[0]}% at the
            centre out to {FLOOR}%, ten points apart, and each portrait&apos;s
            ring is its competition. Similarity is the cosine between two
            players&apos; z-scored per-90 profiles this season, so it reads
            style rather than quality, and only {roleLabel} are compared.
          </p>
        </>
      )}
    </section>
  )
}

"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { PlayerSearch } from "@/components/player-search"

/**
 * Chooses whose orbit is drawn.
 *
 * The slug rides in ?orbit= rather than in component state so the chart is
 * part of the URL: it survives a reload, it can be sent to someone, and the
 * server renders the right player on the first paint instead of flashing a
 * default and swapping it.
 */
export function OrbitPicker() {
  const router = useRouter()
  const params = useSearchParams()

  return (
    <PlayerSearch
      placeholder="Search a player to centre the orbit..."
      onSelect={(p) => {
        const next = new URLSearchParams(params.toString())
        next.set("orbit", p.slug)
        // The orbit sits well down the page; scroll:false stops the push from
        // throwing the reader back to the top of it.
        router.push(`/signals?${next.toString()}`, { scroll: false })
      }}
    />
  )
}

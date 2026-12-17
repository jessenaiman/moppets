// Height samples for comparisons only. The approved Tabby stays 96 cm tall.
// Compute distances from the fitted pivots, and time from physical scale.
export const heights=[66,96,108] as const
export const pace=(heightCm:number)=>Math.sqrt(heightCm/96)

// Forward travel per complete two-paw cycle in the 96 cm rig.
export const crossing = { distance: .396, period: .6 }

export function shortLegs(thigh:number,shin:number,pawOffset:number){
 const leg=thigh+shin
 return {
  thigh,shin,stance:pawOffset*.89,reach:leg*.732, lift:leg*.105,
  shift:leg*.054, drop:leg*.010, rise:leg*.014,contact:.535,period:1.1
 }
}

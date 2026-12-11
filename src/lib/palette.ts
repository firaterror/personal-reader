// Colours for books without a cover image: [ink, paper], picked from the book id
// so a book always gets the same pair.
const palettes = [
  ['#7a4520', '#f6e9d8'], ['#2f4a3a', '#e7efe4'], ['#3a3f63', '#e8e9f4'], ['#6b2737', '#f6e4e7'],
  ['#4a3b2a', '#efe6d6'], ['#24525e', '#e1eff2'], ['#5b4a7a', '#ece6f5'], ['#2b2b2b', '#efede8'],
] as const

export const coverColors = (id: string) => palettes[parseInt(id.slice(0, 4), 16) % palettes.length]

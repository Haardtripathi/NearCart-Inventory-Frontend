import { useEffect, useState } from 'react'
import names from './placeNames.json'

// Countries, and the states and cities of India, are small enough to ship with the page. The
// full world list is 8.7 MB, so it is only fetched when somebody picks another country.
export type Place = { name: string; code: string }
type States = Array<Place & { cities: string[] }>

export const COUNTRIES: Place[] = (names.countries as string[][]).map(([name, code]) => ({ name: name!, code: code! }))
export const INDIA: States = (names.india as Array<[string, string, string[]]>).map(([name, code, cities]) => ({ name, code, cities }))

const world = new Map<string, States>([['IN', INDIA]])

async function loadStates(country: string) {
  const [{ default: State }, { default: City }] = await Promise.all([import('country-state-city/lib/state'), import('country-state-city/lib/city')])
  const states = State.getStatesOfCountry(country).map((state) => ({
    name: state.name,
    code: state.isoCode,
    cities: [...new Set(City.getCitiesOfState(country, state.isoCode).map((city) => city.name))],
  }))
  world.set(country, states)
  return states
}

/** Saved records hold either a name ("Gujarat") or, from older forms, a code ("GJ"). */
export function findPlace<T extends Place>(list: T[], value: string | null | undefined): T | undefined {
  const wanted = value?.trim().toLowerCase()
  return wanted ? (list.find((place) => place.name.toLowerCase() === wanted) ?? list.find((place) => place.code.toLowerCase() === wanted)) : undefined
}

/** The states of a country and the cities of a state. Both may be given by name or by code. */
export function usePlaces(country: string | null | undefined, state: string | null | undefined) {
  const code = findPlace(COUNTRIES, country)?.code
  const [, setLoaded] = useState('')

  useEffect(() => {
    if (!code || world.has(code)) return
    let live = true
    void loadStates(code).then(() => live && setLoaded(code), () => undefined)
    return () => {
      live = false
    }
  }, [code])

  const states = (code && world.get(code)) || []
  return { states, cities: findPlace(states, state)?.cities ?? [] }
}

const options = (list: string[], current: string | null | undefined) => {
  // A place from the map may be missing in the list. It must stay selected, not turn blank.
  const all = current && !list.includes(current) ? [current, ...list] : list
  return all.map((name) => ({ value: name, label: name }))
}

/** Choices for the country, state and city boxes. Names are saved, because customers read them. */
export function usePlaceOptions(country: string | undefined, state: string | undefined, city: string | undefined) {
  const { states, cities } = usePlaces(country, state)
  return {
    countries: options(COUNTRIES.map((place) => place.name), country),
    states: options(states.map((place) => place.name), state),
    cities: options(cities, city),
  }
}

/** "GJ", "IN" from an older record become "Gujarat", "India". */
export function placeNames(country: string | null | undefined, state: string | null | undefined) {
  const found = findPlace(COUNTRIES, country)
  return {
    country: found?.name ?? country ?? '',
    state: (found?.code === 'IN' ? findPlace(INDIA, state)?.name : undefined) ?? state ?? '',
  }
}

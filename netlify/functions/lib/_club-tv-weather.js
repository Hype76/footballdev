const weatherCache = new Map()
const pendingWeather = new Map()
const USER_AGENT = 'FootballPlayer-MatchdayTV/1.0 (https://footballplayer.online; support@footballplayer.online)'
const HOUR = 60 * 60000
const FORECAST_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'

export function normaliseWeatherPostcode(value) {
  const postcode = String(value ?? '').toUpperCase().replace(/\s/g, '')
  if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(postcode) || postcode.startsWith('BT')) throw Object.assign(new Error('Enter a Great Britain ground postcode.'), { statusCode: 400 })
  return postcode
}

function forecastReading(slot) {
  const details = slot?.data?.instant?.details
  if (!Number.isFinite(details?.air_temperature)) return null
  const symbol = slot.data.next_1_hours?.summary?.symbol_code || slot.data.next_6_hours?.summary?.symbol_code
  return {
    temperature: Math.round(details.air_temperature),
    windMph: Number.isFinite(details.wind_speed) ? Math.round(details.wind_speed * 2.23694) : null,
    condition: symbol?.replace(/_(day|night|polartwilight)$/, '').replace(/_/g, ' ') || null,
    time: slot.time,
  }
}

async function loadClubTvWeather(postcode, fetcher, now, hour) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  const options = { signal: controller.signal, headers: { 'User-Agent': USER_AGENT } }
  try {
    const locationResponse = await fetcher(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, options)
    if (!locationResponse.ok) throw new Error('Ground location unavailable')
    const location = (await locationResponse.json()).result
    if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) || Math.abs(location.latitude) > 90 || Math.abs(location.longitude) > 180 || location.country === 'Northern Ireland') throw new Error('Ground location unavailable')
    const response = await fetcher(`${FORECAST_URL}?lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}`, options)
    if (!response.ok) throw new Error('Weather unavailable')
    const model = (await response.json()).properties?.timeseries
    const byTime = new Map((Array.isArray(model) ? model : []).map(slot => [Date.parse(slot?.time), slot]))
    const hours = Array.from({ length: 6 }, (_, offset) => {
      const time = hour + offset * HOUR
      return forecastReading(byTime.get(time)) || { time: new Date(time).toISOString() }
    })
    const [current, ...forecast] = hours
    if (!hours.some(slot => Number.isFinite(slot.temperature))) throw new Error('Weather unavailable')
    const data = {
      ...current,
      condition: current.condition || 'Weather unavailable',
      postcode: location.postcode,
      location: location.parish || location.admin_district || location.postcode,
      hours,
      // Older Matchday TV tabs still read this forecast shape until refreshed.
      timeline: { earlier: [], current, forecast: forecast.slice(0, 3), station: null },
    }
    if (weatherCache.size >= 128) weatherCache.delete(weatherCache.keys().next().value)
    weatherCache.set(postcode, { hour, expires: Math.min(hour + HOUR, now() + (hours.every(slot => Number.isFinite(slot.temperature)) ? 10 : 3) * 60000), data })
    return data
  } finally {
    clearTimeout(timeout)
  }
}

export async function getClubTvWeather(value, { fetcher = fetch, now = Date.now } = {}) {
  const postcode = normaliseWeatherPostcode(value)
  const hour = Math.floor(now() / HOUR) * HOUR
  const cached = weatherCache.get(postcode)
  if (cached?.hour === hour && cached.expires > now()) return cached.data
  const key = `${postcode}:${hour}`
  if (pendingWeather.has(key)) return pendingWeather.get(key)
  const request = loadClubTvWeather(postcode, fetcher, now, hour).finally(() => pendingWeather.delete(key))
  pendingWeather.set(key, request)
  return request
}

const weatherCache = new Map()
const pendingWeather = new Map()
const USER_AGENT = 'FootballPlayer-MatchdayTV/1.0 (https://footballplayer.online; support@footballplayer.online)'
const HOUR = 60 * 60000
const STATION_RADIUS_KM = 45
const FORECAST_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'
const OBSERVATION_URL = 'https://aviationweather.gov/api/data/metar'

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

function observationCondition(report) {
  const weather = report.wxString || ''
  if (weather.includes('TS')) return 'Thunderstorm'
  if (/SN|SG|IC/.test(weather) && /RA|DZ|PL/.test(weather)) return 'Sleet'
  if (/SN|SG|IC/.test(weather)) return 'Snow'
  if (weather.includes('PL')) return 'Sleet'
  if (/RA|DZ/.test(weather)) return weather.startsWith('-') ? 'Light rain' : 'Rain'
  if (/GR|GS/.test(weather)) return 'Hail'
  if (/FG|BR|HZ/.test(weather)) return 'Fog or mist'
  const covers = (Array.isArray(report.clouds) ? report.clouds : []).map(cloud => cloud?.cover)
  if (covers.includes('VV')) return 'Sky obscured'
  if (covers.some(cover => cover === 'BKN' || cover === 'OVC')) return 'Cloudy'
  if (covers.some(cover => cover === 'FEW' || cover === 'SCT')) return 'Partly cloudy'
  if (covers.some(cover => ['CLR', 'SKC', 'NSC', 'NCD'].includes(cover)) || report.rawOb?.includes(' CAVOK ')) return 'Clear sky'
  return null
}

function stationDistanceKm(location, report) {
  const radians = Math.PI / 180
  const deltaLat = (report.lat - location.latitude) * radians
  const deltaLon = (report.lon - location.longitude) * radians
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(location.latitude * radians) * Math.cos(report.lat * radians) * Math.sin(deltaLon / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, a)))
}

function selectObservations(reports, location, earlierHours, now) {
  const stations = new Map()
  for (const report of Array.isArray(reports) ? reports : []) {
    if (!/^[A-Z0-9]{4}$/.test(report?.icaoId) || ![report.lat, report.lon, report.temp, report.obsTime].every(Number.isFinite)) continue
    const observedAt = report.obsTime * 1000
    if (observedAt > now) continue
    const hour = Math.floor((observedAt + HOUR / 2) / HOUR) * HOUR
    if (!earlierHours.includes(hour)) continue
    const distance = stationDistanceKm(location, report)
    if (distance > STATION_RADIUS_KM) continue
    if (!stations.has(report.icaoId)) stations.set(report.icaoId, { distance, slots: new Map(), id: report.icaoId })
    const { slots } = stations.get(report.icaoId)
    const previous = slots.get(hour)
    if (!previous || Math.abs(observedAt - hour) < Math.abs(previous.obsTime * 1000 - hour)) slots.set(hour, report)
  }
  const station = [...stations.values()].sort((a, b) => b.slots.size - a.slots.size || a.distance - b.distance)[0]
  return {
    station: station ? { id: station.id, distanceKm: Math.round(station.distance) } : null,
    earlier: earlierHours.map(hour => {
      const report = station?.slots.get(hour)
      return report ? {
        time: new Date(hour).toISOString(),
        observedAt: new Date(report.obsTime * 1000).toISOString(),
        temperature: Math.round(report.temp),
        condition: observationCondition(report),
      } : { time: new Date(hour).toISOString() }
    }),
  }
}

async function fetchObservations(location, fetcher, options) {
  const { latitude, longitude } = location
  const latSpan = STATION_RADIUS_KM / 110
  const lonSpan = STATION_RADIUS_KM / (110 * Math.cos(latitude * Math.PI / 180))
  const bbox = [latitude - latSpan, longitude - lonSpan, latitude + latSpan, longitude + lonSpan].map(value => value.toFixed(4)).join(',')
  const response = await fetcher(`${OBSERVATION_URL}?bbox=${bbox}&hours=5&format=json`, options)
  return response.ok && response.status !== 204 ? response.json() : []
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
    const [model, reports] = await Promise.all([
      fetcher(`${FORECAST_URL}?lat=${location.latitude.toFixed(4)}&lon=${location.longitude.toFixed(4)}`, options)
        .then(async response => response.ok ? (await response.json()).properties?.timeseries : null).catch(() => null),
      fetchObservations(location, fetcher, options).catch(() => []),
    ])
    const byTime = new Map((Array.isArray(model) ? model : []).map(slot => [Date.parse(slot?.time), slot]))
    const forecastAt = time => forecastReading(byTime.get(time)) || { time: new Date(time).toISOString() }
    const current = forecastAt(hour)
    const forecast = [1, 2, 3].map(offset => forecastAt(hour + offset * HOUR))
    const { earlier, station } = selectObservations(reports, location, [3, 2, 1].map(offset => hour - offset * HOUR), now())
    const hasModel = [current, ...forecast].some(slot => Number.isFinite(slot.temperature))
    if (!hasModel && !station) throw new Error('Weather unavailable')
    const data = {
      ...current,
      condition: current.condition || 'Weather unavailable',
      postcode: location.postcode,
      location: location.parish || location.admin_district || location.postcode,
      timeline: { earlier, current, forecast, station },
    }
    if (weatherCache.size >= 128) weatherCache.delete(weatherCache.keys().next().value)
    weatherCache.set(postcode, { hour, expires: Math.min(hour + HOUR, now() + (hasModel && station ? 10 : 3) * 60000), data })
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

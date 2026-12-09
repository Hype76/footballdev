import assert from 'node:assert/strict'
import test from 'node:test'
import { getClubTvWeather, normaliseWeatherPostcode } from '../netlify/functions/lib/_club-tv-weather.js'

const hour = 60 * 60000
const start = Date.parse('2026-10-21T10:00:00Z')
const iso = time => new Date(time).toISOString()
const ground = { postcode: 'CB23 6FY', latitude: 52.22, longitude: -0.07, parish: 'Cambourne', country: 'England' }
const model = Array.from({ length: 8 }, (_, index) => ({
  time: iso(start + (index - 1) * hour),
  data: { instant: { details: { air_temperature: 11.4 + index, wind_speed: 4 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' } } },
}))

function weatherFetcher(forecasts = model) {
  const calls = []
  return { calls, fetcher: async (url, options) => {
    calls.push({ url, options })
    if (url.includes('postcodes.io')) return { ok: true, json: async () => ({ result: ground }) }
    return { ok: true, json: async () => ({ properties: { timeseries: forecasts } }) }
  } }
}

test('weather caches by ground and returns the current hour and five upcoming forecasts', async () => {
  const { calls, fetcher } = weatherFetcher()
  let currentTime = start + 50 * 60000
  const opts = { fetcher, now: () => currentTime }
  const [result, cachedInFlight] = await Promise.all([getClubTvWeather('CB23 6FY', opts), getClubTvWeather('CB236FY', opts)])
  assert.deepEqual(cachedInFlight, result)
  assert.equal(result.location, 'Cambourne')
  assert.equal(result.temperature, 12)
  assert.equal(result.windMph, 9)
  assert.equal(result.condition, 'partlycloudy')
  assert.deepEqual(result.hours.map(slot => [slot.time, slot.temperature]),
    Array.from({ length: 6 }, (_, offset) => [iso(start + offset * hour), 12 + offset]))
  assert.deepEqual(result.timeline.earlier, [])
  assert.deepEqual(result.timeline.forecast, result.hours.slice(1, 4))
  assert.match(calls[1].url, /lat=52.2200&lon=-0.0700/)
  assert.match(calls[1].options.headers['User-Agent'], /FootballPlayer.*https/)
  assert.deepEqual(await getClubTvWeather('CB236FY', opts), result)
  assert.equal(calls.length, 2)
  currentTime += 10 * 60000
  const nextHour = await getClubTvWeather('CB236FY', opts)
  assert.equal(nextHour.hours[0].time, iso(start + hour))
  assert.equal(nextHour.hours[5].temperature, 18)
  assert.equal(calls.length, 4)
})

test('missing forecasts retain their hour without a fabricated reading', async () => {
  const { fetcher } = weatherFetcher([model[1], model[3]])
  const result = await getClubTvWeather('SW1A1AA', { fetcher, now: () => start })
  assert.deepEqual(result.hours.map(slot => slot.temperature), [12, undefined, 14, undefined, undefined, undefined])
})

test('invalid locations and unavailable forecasts fail without a fabricated weather reading', async () => {
  for (const postcode of ['', 'BT1 1AA', 'https://example.com', '123']) assert.throws(() => normaliseWeatherPostcode(postcode))
  await assert.rejects(getClubTvWeather('EC1A1BB', { fetcher: async () => ({ ok: false }) }), /location unavailable/)
  const { fetcher } = weatherFetcher([])
  await assert.rejects(getClubTvWeather('EC1A1BB', { fetcher, now: () => start }), /Weather unavailable/)
})

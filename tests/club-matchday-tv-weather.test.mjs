import assert from 'node:assert/strict'
import test from 'node:test'
import { getClubTvWeather, normaliseWeatherPostcode } from '../netlify/functions/lib/_club-tv-weather.js'

const hour = 60 * 60000
const start = Date.parse('2026-10-21T10:00:00Z')
const iso = time => new Date(time).toISOString()
const ground = { postcode: 'CB23 6FY', latitude: 52.22, longitude: -0.07, parish: 'Cambourne', country: 'England' }
const model = Array.from({ length: 5 }, (_, index) => ({
  time: iso(start + index * hour),
  data: { instant: { details: { air_temperature: 12.4 + index, wind_speed: 4 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' } } },
}))
function report(time, overrides = {}) {
  return { icaoId: 'EGSC', lat: 52.2, lon: 0.17, obsTime: time / 1000, temp: 9, wxString: '-RA', ...overrides }
}
function weatherFetcher({ reports = [], forecasts = model } = {}) {
  const calls = []
  return { calls, fetcher: async (url, options) => {
    calls.push({ url, options })
    if (url.includes('postcodes.io')) return { ok: true, json: async () => ({ result: ground }) }
    if (url.includes('aviationweather.gov')) {
      if (reports instanceof Error) throw reports
      return { ok: true, json: async () => reports }
    }
    return { ok: true, json: async () => ({ properties: { timeseries: forecasts } }) }
  } }
}

test('weather caches by ground and builds seven hours from nearby observations and local forecasts', async () => {
  const reports = [
    report(start - 3 * hour - 10 * 60000),
    report(start - 2 * hour - 10 * 60000, { temp: 10, wxString: '+SHSN' }),
    report(start - hour - 10 * 60000, { temp: 11, wxString: null, clouds: [{ cover: 'BKN' }] }),
    report(start - hour - 5 * 60000, { temp: 99, lon: 2 }),
    report(start - hour - 2 * 60000, { temp: 11, wxString: null, clouds: [{ cover: 'OVC' }] }),
    report(start - 2 * hour, { icaoId: 'EGXX', temp: 99, lon: -0.071 }),
  ]
  const { calls, fetcher } = weatherFetcher({ reports })
  let currentTime = start + 50 * 60000
  const opts = { fetcher, now: () => currentTime }
  const [result, cachedInFlight] = await Promise.all([getClubTvWeather('CB23 6FY', opts), getClubTvWeather('CB236FY', opts)])
  assert.deepEqual(cachedInFlight, result)
  assert.equal(result.location, 'Cambourne')
  assert.equal(result.temperature, 12)
  assert.equal(result.windMph, 9)
  assert.equal(result.condition, 'partlycloudy')
  assert.deepEqual(result.timeline.earlier.map(slot => [slot.time, slot.temperature, slot.condition]), [
    [iso(start - 3 * hour), 9, 'Light rain'],
    [iso(start - 2 * hour), 10, 'Snow'],
    [iso(start - hour), 11, 'Cloudy'],
  ])
  assert.equal(result.timeline.earlier[2].observedAt, iso(start - hour - 2 * 60000))
  assert.equal(result.timeline.station.id, 'EGSC')
  assert.equal(result.timeline.current.time, iso(start))
  assert.deepEqual(result.timeline.forecast.map(slot => slot.time), [1, 2, 3].map(offset => iso(start + offset * hour)))
  assert.match(calls[1].url, /lat=52.2200&lon=-0.0700/)
  assert.match(calls[1].options.headers['User-Agent'], /FootballPlayer.*https/)
  assert.match(calls[2].url, /aviationweather\.gov.*bbox=.*&hours=5&format=json/)
  assert.deepEqual(await getClubTvWeather('CB236FY', opts), result)
  assert.equal(calls.length, 3)
  currentTime += 10 * 60000
  const nextHour = await getClubTvWeather('CB236FY', opts)
  assert.equal(nextHour.timeline.current.time, iso(start + hour))
  assert.equal(nextHour.timeline.earlier[2].temperature, undefined)
  assert.equal(calls.length, 6)
})

test('forecast stays available when observations fail, and missing hours remain empty', async () => {
  const { fetcher } = weatherFetcher({ reports: new Error('Observations unavailable'), forecasts: [model[0], model[2]] })
  const result = await getClubTvWeather('SW1A1AA', { fetcher, now: () => start })
  assert.equal(result.timeline.station, null)
  assert.deepEqual(result.timeline.earlier, [3, 2, 1].map(offset => ({ time: iso(start - offset * hour) })))
  assert.deepEqual(result.timeline.forecast.map(slot => slot.temperature), [undefined, 14, undefined])
})

test('past observations can still be shown without an available model', async () => {
  const { fetcher } = weatherFetcher({ reports: [report(start - hour)], forecasts: [] })
  const result = await getClubTvWeather('SW1A2AA', { fetcher, now: () => start })
  assert.equal(result.timeline.earlier[2].temperature, 9)
  assert.equal(result.timeline.current.temperature, undefined)
})

test('invalid locations and unavailable forecasts fail without a fabricated weather reading', async () => {
  for (const postcode of ['', 'BT1 1AA', 'https://example.com', '123']) assert.throws(() => normaliseWeatherPostcode(postcode))
  await assert.rejects(getClubTvWeather('EC1A1BB', { fetcher: async () => ({ ok: false }) }), /location unavailable/)
  const { fetcher } = weatherFetcher({ forecasts: [] })
  await assert.rejects(getClubTvWeather('EC1A1BB', { fetcher, now: () => start }), /Weather unavailable/)
})

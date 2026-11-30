const ukSeasonDate = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: 'numeric',
  timeZone: 'Europe/London',
})

export function getCurrentFootballSeasonDateRange(today = new Date()) {
  const parts = ukSeasonDate.formatToParts(today)
  const year = Number(parts.find(part => part.type === 'year').value)
  const month = Number(parts.find(part => part.type === 'month').value)
  const startYear = month < 7 ? year - 1 : year
  return { startDate: `${startYear}-07-01`, endDate: `${startYear + 1}-06-30` }
}

export function formatFootballSeasonLabel({ startDate, endDate }) {
  return `Season ${startDate.slice(2, 4)}/${endDate.slice(2, 4)}`
}

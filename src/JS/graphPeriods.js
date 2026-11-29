const format = (options) =>
	new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', ...options})
const shortDate = format({month: 'short', day: 'numeric'})
const weekday = format({weekday: 'short'})
const fullDate = format({month: 'short', day: 'numeric', year: 'numeric'})

function sumForPeriod(valuesByDate, buckets) {
	if (!valuesByDate) return null

	return buckets.map((bucket) =>
		bucket.reduce((total, date) => total + (valuesByDate[date] || 0), 0)
	)
}

function sumAttendanceForPeriod(attendanceByDate, buckets, group) {
	if (!attendanceByDate) return null

	return buckets.map((bucket) =>
		bucket.reduce(
			(total, date) => total + (attendanceByDate[date]?.[group] || 0),
			0
		)
	)
}

export function graphPeriodData(week, period) {
	const dayCount = period === 'week' ? 6 : Number(period)
	const lastDate = new Date(week.dates[week.dates.length - 1] + 'T12:00:00Z')
	lastDate.setUTCDate(lastDate.getUTCDate() - dayCount + 1)

	const days = Array.from({length: dayCount}, (_, index) => {
		const date = new Date(lastDate)
		date.setUTCDate(date.getUTCDate() + index)
		return date.toISOString().slice(0, 10)
	})
	const buckets = []

	if (period === 'week') {
		buckets.push(...days.map((day) => [day]))
	} else {
		for (let index = 0; index < days.length; index += 7) {
			buckets.push(days.slice(index, index + 7))
		}
	}

	const labels =
		period === 'week'
			? days.map((date) => weekday.format(new Date(date + 'T12:00:00Z')))
			: buckets.map((bucket) => {
					const first = new Date(bucket[0] + 'T12:00:00Z')
					const last = new Date(bucket[bucket.length - 1] + 'T12:00:00Z')
					return `${shortDate.format(first)}–${shortDate.format(last)}`
				})

	const attendanceDays = week.attendanceByDate
		? days.filter((date) => week.attendanceByDate[date])
		: []

	return {
		dayCount,
		days,
		buckets,
		labels,
		rangeLabel: fullDate.formatRange(
			new Date(days[0] + 'T12:00:00Z'),
			new Date(days[days.length - 1] + 'T12:00:00Z')
		),
		attendance:
			attendanceDays.length > 0
				? {
						adult: sumAttendanceForPeriod(
							week.attendanceByDate,
							buckets,
							'adult'
						),
						youth: sumAttendanceForPeriod(
							week.attendanceByDate,
							buckets,
							'youth'
						)
					}
				: null,
		joined: sumForPeriod(week.joinedByDate, buckets)
	}
}

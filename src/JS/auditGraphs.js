import {graphPeriodData} from './graphPeriods.js'

const palette = {
	Adult: '#409bea',
	Youth: '#19618b',
	Active: '#3298eb',
	New: '#20856d',
	'Roster joins': '#20856d',
	Deactivated: '#c44b55'
}

// The prototype uses the last completed Monday–Saturday audit week.
// Use the gym's local date so staff in another timezone see the same week.
export function lastCompleteWeek(source, now = new Date()) {
	const localDate = new Intl.DateTimeFormat('sv-SE', {
		timeZone: 'America/New_York',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now)

	const day = new Date(localDate + 'T12:00:00Z')
	day.setUTCDate(day.getUTCDate() - day.getUTCDay() - 6)

	const dates = Array.from({length: 6}, () => {
		const iso = day.toISOString().slice(0, 10)
		day.setUTCDate(day.getUTCDate() + 1)
		return iso
	})

	// Use the report's account creation dates when supplied. Older handoffs
	// and demographics-only audits can still show the roster's join dates.
	const growth = source.growth
	const joins = growth?.createdByDate ?? source.joinsByDate
	const checkIns = source.attendance

	return {
		dates,
		attendanceByDate: checkIns,
		joinedByDate: joins,
		hasAttendanceReport: Boolean(checkIns),
		hasGrowthReport: Boolean(growth),
		lastActiveCount: growth?.lastActiveCount,
		undated: growth ? 0 : source.undated,
		activeAtExport: source.activeAtExport
	}
}

export function enableGraphView(week) {
	const get = (id) => document.getElementById(id)
	const toggle = get('viewToggle')
	const users = document.querySelector('.student-section')
	const panel = get('graphView')
	const title = get('page-title')
	const subtitle = document.querySelector('.page-description')
	const periodSelector = get('graphPeriod')
	const periodDescription = get('graphPeriodDescription')
	const userTitle = title.textContent
	const userSubtitle = subtitle.textContent
	const plots = []

	let period
	let labels

	const sum = (values) => values.reduce((total, value) => total + value, 0)
	const average = (values, divisor) => (sum(values) / divisor).toFixed(2)
	const metric = (label, value) =>
		`<div><dt>${label}</dt><dd>${value ?? '—'}</dd></div>`

	function updatePeriod() {
		period = graphPeriodData(week, periodSelector.value)
		labels = period.labels
		get('graphDates').textContent = period.rangeLabel
		periodDescription.textContent =
			periodSelector.value === 'week'
				? 'Last complete audit week'
				: periodSelector.value === '30'
					? 'Monthly · last 30 days · weekly totals'
					: periodSelector.value === '90'
						? 'Quarterly · last 90 days · weekly totals'
						: 'Yearly · last 365 days · weekly totals'
	}

	function showCanvasMessage(canvas, message) {
		canvas.hidden = Boolean(message)
		if (message) canvas.parentElement.dataset.empty = message
		else delete canvas.parentElement.dataset.empty
	}

	function draw(id, series, stacked) {
		const canvas = get(id)
		const available = series.filter((item) => Array.isArray(item.values))

		if (!available.length || !window.Chart) {
			showCanvasMessage(
				canvas,
				available.length
					? 'The chart library could not load.'
					: week.hasAttendanceReport
						? 'No check-ins recorded in the selected period.'
						: 'Choose an attendance CSV on the upload page to see this graph.'
			)
			return
		}
		showCanvasMessage(canvas, '')

		canvas.setAttribute(
			'aria-label',
			available
				.map(
					({label, values}) =>
						label +
						': ' +
						labels.map((day, i) => day + ' ' + values[i]).join(', ')
				)
				.join('. ')
		)

		// Display each day's total above its stacked attendance bar.
		const attendanceTotals = {
			id: 'attendanceTotals',
			afterDatasetsDraw(chart) {
				const {
					ctx,
					scales: {x, y}
				} = chart
				ctx.save()
				ctx.fillStyle = '#17191c'
				ctx.textAlign = 'center'
				ctx.font = '11px Arial'

				labels.forEach((_, i) => {
					const total = available.reduce(
						(count, item, index) =>
							count + (chart.isDatasetVisible(index) ? item.values[i] : 0),
						0
					)
					ctx.fillText(
						total,
						x.getPixelForValue(i),
						y.getPixelForValue(total) - 5
					)
				})

				ctx.restore()
			}
		}

		plots.push(
			new window.Chart(canvas, {
				type: 'bar',
				data: {
					labels,
					datasets: available.map(({label, values}) => ({
						label,
						data: values,
						type: label === 'Active' ? 'line' : 'bar',
						backgroundColor: palette[label],
						borderColor: palette[label],
						borderWidth: label === 'Active' ? 2 : 0,
						pointRadius: 3,
						maxBarThickness: 40,
						order: label === 'Active' ? 0 : 1
					}))
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					animation: false,
					scales: {
						x: {stacked, grid: {display: false}},
						y: {
							stacked,
							beginAtZero: true,
							grace: '12%',
							ticks: {precision: 0},
							grid: {color: '#e6ebf0'}
						}
					},
					plugins: {
						legend: {
							position: 'top',
							align: 'start',
							labels: {boxWidth: 9, boxHeight: 9, padding: 14}
						}
					}
				},
				plugins: stacked ? [attendanceTotals] : []
			})
		)
	}

	function render() {
		const attendance = period.attendance
		const totals =
			attendance &&
			attendance.adult.map((count, i) => count + attendance.youth[i])

		get('attendanceStats').innerHTML =
			metric('Daily average', totals && average(totals, period.dayCount)) +
			metric(
				'Adult average',
				attendance && average(attendance.adult, period.dayCount)
			) +
			metric(
				'Youth average',
				attendance && average(attendance.youth, period.dayCount)
			)

		get('membershipStats').innerHTML =
			metric(
				week.activeByDay ? 'Active at week end' : 'Marked active in export',
				week.activeByDay?.at(-1) ?? week.activeAtExport
			) +
			metric(
				week.hasGrowthReport ? 'New students' : 'Roster joins',
				period.joined && sum(period.joined)
			) +
			metric('Churn (full export)', week.lastActiveCount)

		get('attendanceNote').textContent = totals
			? `${sum(totals)} check-ins across ${period.dayCount} days.`
			: week.hasAttendanceReport
				? 'No check-ins recorded in the selected period.'
				: 'Upload an attendance CSV to see check-ins for the selected period.'

		get('membershipNote').textContent = [
			week.undated
				? `${week.undated} roster records lack a usable join date.`
				: '',
			week.hasGrowthReport
				? 'Churn counts the Last Active rows in the full growth export. Daily deactivation dates are unavailable.'
				: 'Upload a growth CSV for new accounts and the Last Active count.'
		]
			.filter(Boolean)
			.join(' ')

		draw(
			'attendanceChart',
			[
				{label: 'Adult', values: attendance?.adult},
				{label: 'Youth', values: attendance?.youth}
			],
			true
		)
		if (period.joined || week.activeByDay || week.deactivated) {
			draw(
				'membershipChart',
				[
					{label: 'Active', values: week.activeByDay},
					{
						label: week.hasGrowthReport ? 'New' : 'Roster joins',
						values: period.joined
					},
					{label: 'Deactivated', values: week.deactivated}
				],
				false
			)
		} else {
			showCanvasMessage(
				get('membershipChart'),
				'Dated membership activity is unavailable in this export.'
			)
		}
	}

	let rendered = false
	updatePeriod()

	function changePeriod() {
		updatePeriod()
		if (!rendered) return

		plots.forEach((chart) => chart.destroy())
		plots.length = 0
		render()
	}

	function switchView(event) {
		const button = event.target.closest('button[data-view]')
		if (!button || button.getAttribute('aria-pressed') === 'true') return

		const graphs = button.dataset.view === 'graphs'
		users.hidden = graphs
		get('auditSummary').hidden = graphs
		panel.hidden = !graphs

		get(graphs ? 'graphSwitchSlot' : 'userSwitchSlot').append(toggle)

		for (const item of toggle.querySelectorAll('button')) {
			item.setAttribute('aria-pressed', String(item === button))
		}

		title.textContent = graphs ? 'Audit graphs' : userTitle
		subtitle.textContent = graphs
			? 'Attendance and membership changes for the selected period.'
			: userSubtitle

		button.focus()

		// Chart.js needs a visible container to measure its initial size.
		if (graphs && !rendered) {
			render()
			rendered = true
		} else if (graphs) {
			plots.forEach((chart) => chart.resize())
		}
	}
	toggle.hidden = false
	toggle.addEventListener('click', switchView)
	periodSelector.addEventListener('change', changePeriod)

	document.addEventListener(
		'audit:clear',
		() => {
			toggle.removeEventListener('click', switchView)
			periodSelector.removeEventListener('change', changePeriod)
			toggle.hidden = true
			plots.forEach((chart) => chart.destroy())
			panel.hidden = true
			panel.replaceChildren()
		},
		{once: true}
	)
}

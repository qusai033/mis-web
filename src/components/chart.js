// SVG is derived only from actual samples collected during this demo session.
export function temperatureChart(history) {
  if (history.length < 2)
    return '<div class="chart-empty">Collecting samples… next reading in 5 seconds.</div>';
  const values = history.map((point) => point.value);
  const low = Math.floor(Math.min(...values) - 1);
  const high = Math.ceil(Math.max(...values) + 1);
  const points = values
    .map(
      (value, index) =>
        `${12 + (index / (values.length - 1)) * 336},${90 - ((value - low) / (high - low)) * 70}`,
    )
    .join(" ");
  return `<svg class="trend-chart" viewBox="0 0 360 112" role="img" aria-label="Temperature trend: ${values.length} simulated samples, ${low} to ${high} degrees Celsius">
    <path d="M12 20H348 M12 55H348 M12 90H348" class="chart-grid"/>
    <polygon points="12,90 ${points} 348,90" class="chart-fill"/>
    <polyline points="${points}" class="chart-line"/>
    <text x="12" y="109">${low}–${high}°C · ${values.length} samples</text><text x="348" y="109" text-anchor="end">Latest</text>
  </svg>`;
}

export function PanelLegend({ label, legend }: { label: string; legend: string }) {
  return (
    <span className="panel-legend">
      <span>{label}</span>
      <span className="panel-legend-secondary" lang="en" aria-hidden="true">{legend}</span>
    </span>
  );
}

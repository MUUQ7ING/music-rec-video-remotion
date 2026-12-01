export function PanelLegend({ label, legend, suffix, printLegend = false }: {
  label: string;
  legend: string;
  suffix?: string;
  printLegend?: boolean;
}) {
  return (
    <span className="panel-legend">
      <span>{label}</span>
      <span className="panel-legend-secondary" lang="en" aria-hidden="true">
        {printLegend ? <span className="print-legend">{legend}</span> : legend}{suffix}
      </span>
    </span>
  );
}

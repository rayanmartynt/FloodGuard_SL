import { RadioTower } from "lucide-react";

export function EmptyState({
  title = "No live sensor data available",
  message = "Connect a registered FLOODGUARD SL monitoring device to begin receiving readings. No sample or simulated measurements are shown in this environment.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="empty-panel">
      <div className="empty-panel-inner">
        <span className="empty-icon"><RadioTower size={23} /></span>
        <div className="empty-title">{title}</div>
        <div className="empty-copy">{message}</div>
      </div>
    </div>
  );
}

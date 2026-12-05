"use client";

import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export type ChartPoint = { recorded_at: string; water_depth_cm: number };

export function HistoryChart({ data }: { data: ChartPoint[] }) {
  if (!data.length) return null;
  const points = [...data].reverse().map((point) => ({
    ...point,
    time: new Date(point.recorded_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  }));
  return (
    <div style={{ width: "100%", height: 270 }}>
      <ResponsiveContainer>
        <AreaChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <defs><linearGradient id="depthFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22a6d5" stopOpacity={0.28} /><stop offset="95%" stopColor="#22a6d5" stopOpacity={0.02} /></linearGradient></defs>
          <CartesianGrid stroke="#edf1f5" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="time" tick={{ fontSize: 10, fill: "#8290a0" }} axisLine={false} tickLine={false} minTickGap={30} />
          <YAxis unit=" cm" tick={{ fontSize: 10, fill: "#8290a0" }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(value) => [`${value} cm`, "Water depth"]} labelStyle={{ color: "#0b1f33" }} />
          <Area type="monotone" dataKey="water_depth_cm" stroke="#1677d2" strokeWidth={2} fill="url(#depthFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// Thin wrappers around EvilCharts (shadcn + recharts) with the app palette.
import { ReferenceLine } from 'recharts'
import { EvilBarChart } from '@/components/evilcharts/charts/recharts-bar-chart'
import { EvilLineChart } from '@/components/evilcharts/charts/recharts-line-chart'
import { EvilAreaChart } from '@/components/evilcharts/charts/recharts-area-chart'
import type { ChartConfig } from '@/components/evilcharts/ui/recharts-chart'

const C = {
  move: { light: ['#fa114f'], dark: ['#ff2d55'] },
  fuel: { light: ['#65b300'], dark: ['#a3ff12'] },
  train: { light: ['#00a3c4'], dark: ['#19e3ff'] },
  violet: { light: ['#7c3aed'], dark: ['#a78bfa'] },
  gold: { light: ['#f59e0b'], dark: ['#ffb340'] },
  muted: { light: ['#c7c7cc'], dark: ['#3a3a3c'] },
}
export type Tone = keyof typeof C

export function KcalBars({ data, height = 180 }: { data: { day: string; eaten: number; target: number }[]; height?: number }) {
  const config = { eaten: { label: 'Eaten', colors: C.move }, target: { label: 'Target', colors: C.muted } } satisfies ChartConfig
  return (
    <div style={{ height }} className="w-full">
      <EvilBarChart data={data} config={config} className="h-full w-full" xDataKey="day">
        <EvilBarChart.XAxis dataKey="day" />
        <EvilBarChart.Tooltip />
        <EvilBarChart.Bar dataKey="target" variant="default" />
        <EvilBarChart.Bar dataKey="eaten" variant="default" />
      </EvilBarChart>
    </div>
  )
}
export function MinutesBars({ data, height = 160 }: { data: { day: string; minutes: number }[]; height?: number }) {
  const config = { minutes: { label: 'Minutes', colors: C.train } } satisfies ChartConfig
  return (
    <div style={{ height }} className="w-full">
      <EvilBarChart data={data} config={config} className="h-full w-full" xDataKey="day">
        <EvilBarChart.XAxis dataKey="day" />
        <EvilBarChart.Tooltip />
        <EvilBarChart.Bar dataKey="minutes" variant="default" />
      </EvilBarChart>
    </div>
  )
}
export function TrendLine({ data, tone = 'violet', label, height = 170, target }: { data: { day: string; value: number }[]; tone?: Tone; label: string; height?: number; target?: number }) {
  const config = { value: { label, colors: C[tone] } } satisfies ChartConfig
  const vals = [...data.map((d) => d.value), ...(target != null ? [target] : [])]
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const pad = Math.max(0.5, (hi - lo) * 0.35)
  const domain: [number, number] = [Math.floor((lo - pad) * 10) / 10, Math.ceil((hi + pad) * 10) / 10]
  return (
    <div style={{ height }} className="w-full">
      <EvilAreaChart data={data} config={config} className="h-full w-full" xDataKey="day" curveType="monotone">
        <EvilAreaChart.Grid />
        <EvilAreaChart.XAxis dataKey="day" />
        <EvilAreaChart.YAxis domain={domain} width={34} tickCount={4} allowDecimals />
        <EvilAreaChart.Tooltip />
        <EvilAreaChart.Area dataKey="value" variant="gradient">
          <EvilAreaChart.Dot variant="border" />
          <EvilAreaChart.ActiveDot variant="colored-border" />
        </EvilAreaChart.Area>
        {target != null && <ReferenceLine y={target} stroke="var(--gold)" strokeDasharray="4 4" ifOverflow="extendDomain" label={{ value: 'Target', fill: 'var(--gold)', fontSize: 11, position: 'insideTopRight' }} />}
      </EvilAreaChart>
    </div>
  )
}
export function SpendLine({ data, height = 170 }: { data: { day: string; spent: number; pace: number }[]; height?: number }) {
  const config = { spent: { label: 'Spent', colors: C.gold }, pace: { label: 'Budget pace', colors: C.muted } } satisfies ChartConfig
  return (
    <div style={{ height }} className="w-full">
      <EvilLineChart data={data} config={config} className="h-full w-full" xDataKey="day">
        <EvilLineChart.XAxis dataKey="day" />
        <EvilLineChart.Tooltip />
        <EvilLineChart.Line dataKey="pace" strokeVariant="dashed" />
        <EvilLineChart.Line dataKey="spent" strokeVariant="solid" />
      </EvilLineChart>
    </div>
  )
}

/** A value along a line, with its name before it. */
export function Slide({
  id,
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
}) {
  return (
    <label htmlFor={id} className="flex min-w-0 items-center gap-3 text-xs whitespace-nowrap">
      <span className="min-w-13">{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-default disabled:opacity-50"
      />
    </label>
  )
}

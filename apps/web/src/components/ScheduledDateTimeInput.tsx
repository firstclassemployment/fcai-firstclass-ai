"use client";
import { slWallParts, slWallToIso, fmtScheduled, type SlWallParts } from "@/lib/client";
import { TextInput, SelectInput, btnSecondary } from "@/components/ui";

/**
 * Interview scheduled date/time picker in Sri Lanka time (Asia/Colombo)
 * with a 12-hour AM/PM time selector. Defaults to the current Sri Lanka
 * time when no value is set. Value/onChange use a UTC ISO string ("" = unset).
 */
export default function ScheduledDateTimeInput({
  value, onChange,
}: {
  value: string;
  onChange: (iso: string) => void;
}) {
  const parts: SlWallParts = value && !isNaN(new Date(value).getTime())
    ? slWallParts(new Date(value))
    : slWallParts(new Date());

  const commit = (next: Pick<SlWallParts, "date" | "hour12" | "minute" | "ampm">) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(next.date)) return;
    onChange(slWallToIso(next.date, next.hour12, next.minute, next.ampm));
  };

  const minuteOptions = Array.from(new Set([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, parts.minute])).sort((a, b) => a - b);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <TextInput
          type="date"
          className="min-w-[150px] flex-1"
          value={parts.date}
          onChange={(e) => commit({ ...parts, date: e.target.value })}
          aria-label="Scheduled date (Sri Lanka time)"
        />
        <SelectInput
          className="w-20 shrink-0"
          value={String(parts.hour12)}
          onChange={(e) => commit({ ...parts, hour12: parseInt(e.target.value, 10) })}
          aria-label="Hour (12-hour)"
        >
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => <option key={h} value={h}>{h}</option>)}
        </SelectInput>
        <span className="font-semibold text-slate-400">:</span>
        <SelectInput
          className="w-20 shrink-0"
          value={String(parts.minute)}
          onChange={(e) => commit({ ...parts, minute: parseInt(e.target.value, 10) })}
          aria-label="Minutes"
        >
          {minuteOptions.map((m) => <option key={m} value={m}>{String(m).padStart(2, "0")}</option>)}
        </SelectInput>
        <SelectInput
          className="w-20 shrink-0"
          value={parts.ampm}
          onChange={(e) => commit({ ...parts, ampm: e.target.value === "PM" ? "PM" : "AM" })}
          aria-label="AM or PM"
        >
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </SelectInput>
        <button
          type="button"
          className={btnSecondary + " shrink-0 px-2.5 py-1.5 text-xs"}
          onClick={() => onChange(new Date().toISOString())}
          title="Set to the current Sri Lanka time"
        >
          🇱🇰 Now (SL)
        </button>
        {value && (
          <button
            type="button"
            className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100"
            onClick={() => onChange("")}
            title="Clear the scheduled time"
          >
            Clear
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {value
          ? <>{fmtScheduled(value)} · <strong className="font-semibold text-slate-500">Sri Lanka time</strong></>
          : <>Defaults to the current Sri Lanka time ({fmtScheduled(new Date().toISOString())}). Change the date or time to set the schedule.</>}
      </p>
    </div>
  );
}

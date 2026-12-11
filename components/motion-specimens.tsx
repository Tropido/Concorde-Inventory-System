"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { AnimatedNumber, Burst } from "@/components/motion";
import { Busy, Card, Steps, btn } from "@/components/ui";

/**
 * Design-system board: the motion pieces with local, made-up values (no data is read or written),
 * so each one can be seen and checked in a browser: M03 counter, M17 steps, M15 busy state, M24 burst.
 */
export function MotionSpecimens() {
  const t = useTranslations("ds");
  const c = useTranslations("common");
  const [n, setN] = useState(5417);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [op, setOp] = useState<string | null>(null);
  const labels = [t("m.step1"), t("m.step2"), t("m.step3"), t("m.step4")];
  return (
    <Card title={t("m.title")} action={<span className="text-[12px] text-faint">{t("m.hint")}</span>}>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <div data-specimen="counter">
          <div className="label">{t("m.counter")}</div>
          <div className="mt-2 text-kpi"><AnimatedNumber value={n} /></div>
          <div className="mt-2 flex gap-2">
            <button type="button" className={btn("secondary", "sm")} onClick={() => setN((v) => v + 128)}>+128</button>
            <button type="button" className={btn("secondary", "sm")} onClick={() => setN((v) => v - 1000)}>−1000</button>
          </div>
        </div>
        <div data-specimen="steps" className="md:col-span-1 xl:col-span-2">
          <div className="label">{t("m.steps")}</div>
          <Steps className="mt-3" size="sm" labels={labels} current={step} doneLabel={c("stepDone")} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={btn("secondary", "sm")} disabled={step === 0} onClick={() => setStep(step - 1)}>{c("back")}</button>
            <button type="button" className={btn("primary", "sm")} disabled={step === labels.length - 1} onClick={() => setStep(step + 1)}>{t("m.next")}</button>
          </div>
        </div>
        <div data-specimen="busy">
          <div className="label">{t("m.busy")}</div>
          <div className="mt-3 flex items-center gap-4">
            <button type="button" aria-busy={busy} className={btn("primary", "md")} onClick={() => setBusy((b) => !b)}>
              <Busy on={busy} />
              {t("m.toggle")}
            </button>
            <span className="relative grid size-11 place-items-center rounded-full bg-primary-soft text-primary">
              ✓
              <Burst id={op} />
            </span>
            <button type="button" className={btn("ghost", "sm")} onClick={() => setOp(crypto.randomUUID())}>{t("m.burst")}</button>
          </div>
        </div>
      </div>
    </Card>
  );
}

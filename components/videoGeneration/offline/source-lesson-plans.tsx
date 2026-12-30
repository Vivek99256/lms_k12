import { asText, humanise } from '@/lib/videoGeneration/offline/format';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel, SourceRef } from './parts';

function Field({ label, value }: { label: string; value: unknown }) {
  const text = asText(value);
  return text ? (
    <div>
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line text-foreground">{text}</dd>
    </div>
  ) : null;
}

/** Lesson plans the school already has for this chapter. */
export function SourceLessonPlans({ plans }: { plans: OfflineSourceData['lesson_plans'] }) {
  if (plans.periods.length === 0 && plans.chapter_plans.length === 0) return <Nothing>No lesson plan is stored for this chapter.</Nothing>;

  return (
    <div className="space-y-4">
      {plans.periods.map((period) => (
        <Panel
          key={`period-${period.source.id}`}
          title={[period.period_type ? humanise(period.period_type) : 'Period', period.concept].filter(Boolean).join(': ')}
          description={period.minutes ? `${period.minutes} minutes` : undefined}
        >
          <dl className="space-y-2 text-sm">
            <Field label="Learning objectives" value={period.learning_objectives} />
            {period.plan && typeof period.plan === 'object'
              ? Object.entries(period.plan as Record<string, unknown>).map(([key, value]) => <Field key={key} label={humanise(key)} value={value} />)
              : null}
          </dl>
          <p className="mt-2">
            <SourceRef source={period.source} />
          </p>
        </Panel>
      ))}
      {plans.chapter_plans.map((plan) => (
        <Panel key={`plan-${plan.source.id}`} title="Chapter lesson plan">
          <dl className="space-y-2 text-sm">
            {plan.fields.map((field) => (
              <Field key={field.label} label={field.label} value={field.text} />
            ))}
          </dl>
          <p className="mt-2">
            <SourceRef source={plan.source} />
          </p>
        </Panel>
      ))}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ApiRequestError, fetchScenarios } from '../../net/api';
import type { ScenarioSummary } from '../../net/contracts.generated';

export type ScenariosState =
  | { kind: 'loading' }
  | { kind: 'ok'; scenarios: ScenarioSummary[] }
  | { kind: 'error'; code: string };

/** Cenários do servidor (GET /api/scenarios). */
export function useScenarios(
  load: (signal: AbortSignal) => Promise<ScenarioSummary[]> = fetchScenarios,
): ScenariosState {
  const [state, setState] = useState<ScenariosState>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (scenarios) => setState({ kind: 'ok', scenarios }),
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            code: error instanceof ApiRequestError ? error.code : 'network',
          });
        }
      },
    );
    return () => controller.abort();
  }, [load]);
  return state;
}

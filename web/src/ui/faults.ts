import type { TFunction } from 'i18next';
import { AlarmSignals, type InstrumentFaultInfo } from '../net/contracts.generated';
import { translateDynamic } from './format';

/** Nome de uma falha de instrumento (D89), em minúsculas (ex.: "sensor aberto"). */
export function faultLabel(t: TFunction, fault: string): string {
  return translateDynamic(t, `faults.kinds.${fault}`, fault);
}

/** A falha de um transmissor, entre as que esta pessoa pode ver. */
export function faultOf(
  faults: readonly InstrumentFaultInfo[],
  signal: string,
): InstrumentFaultInfo | undefined {
  return faults.find((f) => f.signal === signal.replace(AlarmSignals.faultPrefix, ''));
}

/** Quem injetou a falha e a que horas (ex.: "sensor aberto, injetada por Rita às 14:32"). */
export function faultDetail(t: TFunction, language: string, fault: InstrumentFaultInfo): string {
  return t('faults.detail', {
    fault: faultLabel(t, fault.fault),
    author: fault.author ?? '',
    time: new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(
      new Date(fault.sinceUtc),
    ),
  });
}

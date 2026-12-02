// Componentes de processo do sistema de design (Etapa D2, parte C). Catálogo: npm run catalog.
export {
  AlarmBand,
  AlarmPriorityIcon,
  toAlarmPriority,
  type AlarmItem,
  type AlarmPriority,
} from './Alarms';
export { Faceplate, type FaceplateFact, type FaceplateForce } from './Faceplate';
export {
  ControlValveSymbol,
  DrumSymbol,
  InstrumentBalloonSymbol,
  PumpSymbol,
  SymbolFigure,
  symbolSize,
} from './Symbols';
export { maxTrendSeries, Trend, trendPolyline, type TrendPoint, type TrendSeries } from './Trend';
export { RangeBar, TagValue, ValueText, type ValueState } from './Values';

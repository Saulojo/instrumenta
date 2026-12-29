// Gerado por Instrumenta.Contracts.TypeScriptWriter a partir do contrato C# (D05, D40).
// Não edite à mão: rode `npm run contracts` na pasta web.

export interface AcceptPairingCommand {
  type: 'acceptPairing';
  requestId: string;
}

export interface AccountDetails {
  id: string;
  email: string;
  displayName: string;
  createdUtc: string;
  hasPassword: boolean;
  logins: string[];
}

export interface AccountExport {
  exportedUtc: string;
  account: AccountDetails;
  plants: ExportedPlant[];
  sharedPlants: ExportedSharedPlant[];
  sentInvites: PlantInviteInfo[];
  receivedInvites: ReceivedInvite[];
  classes: ExportedClass[];
  activityPlants: ExportedSharedPlant[];
}

export interface AccountSummary {
  id: string;
  email: string;
  displayName: string;
}

export const AccountsStatuses = {
  enabled: 'enabled',
  disabled: 'disabled',
  unavailable: 'unavailable',
} as const;

export interface ActiveAlarm {
  signal: string;
  sinceTime: number;
  sinceUtc: string;
  priority: number;
}

export interface ActivityInfo {
  id: string;
  name: string;
  scenarioId: string;
  perTeam: boolean;
  format: string;
  watchdogEnabled: boolean;
  diagnosticsEnabled: boolean;
  initialFault: FaultSpec | null;
  opensUtc: string | null;
  closesUtc: string | null;
  status: string;
  groups: number;
  plants: number;
  live: ActivityLiveCounts | null;
  plantId: string | null;
}

export interface ActivityLiveCounts {
  running: number;
  withMaster: number;
  withAlarm: number;
}

export interface ActivityLiveMessage {
  protocolVersion: number;
  className: string;
  activityName: string;
  scenarioId: string;
  perTeam: boolean;
  status: string;
  closesUtc: string | null;
  signals: LiveSignal[];
  groups: LiveGroup[];
}

export interface ActivityRequest {
  name: string | null;
  scenarioId: string | null;
  perTeam: boolean;
  format: string | null;
  watchdogEnabled: boolean;
  diagnosticsEnabled: boolean;
  initialFault: FaultSpec | null;
  opensUtc: string | null;
  closesUtc: string | null;
}

export const ActivityStatuses = {
  scheduled: 'scheduled',
  open: 'open',
  closed: 'closed',
} as const;

export const AlarmSignals = {
  watchdog: 'watchdog',
  faultPrefix: 'fault:',
} as const;

export interface AlarmsMessage {
  type: 'alarms';
  active: ActiveAlarm[];
}

export const AnalogFormats = {
  counts27648: 'counts27648',
  counts10000: 'counts10000',
  counts32767: 'counts32767',
  float32: 'float32',
} as const;

export interface ApiError {
  code: string;
}

export const ApiErrorCodes = {
  scenarioNotFound: 'scenario-not-found',
  plantNotFound: 'plant-not-found',
  instanceLimitReached: 'instance-limit-reached',
  recordingNotFound: 'recording-not-found',
  invalidRequest: 'invalid-request',
  modbusPortsExhausted: 'modbus-ports-exhausted',
  pairingRequestNotFound: 'pairing-request-not-found',
  masterNotFound: 'master-not-found',
  invalidSettings: 'invalid-settings',
  visitorPlantLimit: 'visitor-plant-limit',
  visitorAddressLimit: 'visitor-address-limit',
  accountPlantLimit: 'account-plant-limit',
  accountRunningLimit: 'account-running-limit',
  ownerRunningLimit: 'owner-running-limit',
  invalidPlantName: 'invalid-plant-name',
  plantNotSaved: 'plant-not-saved',
  plantStateMismatch: 'plant-state-mismatch',
  notPlantOwner: 'not-plant-owner',
  inviteNotFound: 'invite-not-found',
  plantFull: 'plant-full',
  inviteLimit: 'invite-limit',
  inviteOwnEmail: 'invite-own-email',
  personNotFound: 'person-not-found',
  classNotFound: 'class-not-found',
  activityNotFound: 'activity-not-found',
  notTeacher: 'not-teacher',
  activityPlant: 'activity-plant',
  invalidClass: 'invalid-class',
  invalidActivity: 'invalid-activity',
  invalidTeams: 'invalid-teams',
  classLimit: 'class-limit',
  classFull: 'class-full',
  activityLimit: 'activity-limit',
  teamHasPlants: 'team-has-plants',
  activityStarted: 'activity-started',
  activityScheduled: 'activity-scheduled',
  activityClosed: 'activity-closed',
  noTeam: 'no-team',
  invalidInjection: 'invalid-injection',
  trialsLocked: 'trials-locked',
  accountsUnavailable: 'accounts-unavailable',
  emailUnavailable: 'email-unavailable',
  notSignedIn: 'not-signed-in',
  invalidEmail: 'invalid-email',
  invalidDisplayName: 'invalid-display-name',
  weakPassword: 'weak-password',
  invalidCode: 'invalid-code',
  invalidCredentials: 'invalid-credentials',
  emailNotConfirmed: 'email-not-confirmed',
  tooManyAttempts: 'too-many-attempts',
  wrongPassword: 'wrong-password',
  wrongConfirmation: 'wrong-confirmation',
  externalLoginFailed: 'external-login-failed',
  externalEmailMissing: 'external-email-missing',
  externalEmailInUse: 'external-email-in-use',
  externalLoginInUse: 'external-login-in-use',
  lastLogin: 'last-login',
} as const;

export interface ChangePasswordRequest {
  currentPassword: string | null;
  newPassword: string | null;
}

export interface ClassDetails {
  id: string;
  name: string;
  term: string;
  teaching: boolean;
  teacherName: string;
  code: string | null;
  students: ClassStudentInfo[];
  teams: ClassTeamInfo[];
  activities: ActivityInfo[];
  maxStudents: number;
}

export interface ClassRequest {
  name: string | null;
  term: string | null;
}

export interface ClassStudentInfo {
  accountId: string;
  name: string;
  teamId: string | null;
  joinedUtc: string;
  you: boolean;
}

export interface ClassSummary {
  id: string;
  name: string;
  term: string;
  teacherName: string;
  students: number;
  activities: number;
  live: ActivityLiveCounts | null;
}

export interface ClassTeamInfo {
  id: string;
  name: string;
  hasPlants: boolean;
}

export interface ClassesResponse {
  teaching: ClassSummary[];
  learning: ClassSummary[];
}

export type ClientMessage =
  | HelloMessage
  | SetDisturbanceCommand
  | RestartCommand
  | AcceptPairingCommand
  | RefusePairingCommand
  | RevokeMasterCommand
  | UpdateSettingsCommand
  | ForceInputCommand
  | ReleaseInputCommand
  | PauseCommand
  | ResumeCommand
  | SubscribeMonitorCommand;

export interface ConfirmEmailRequest {
  accountId: string;
  code: string | null;
}

export interface ConflictsMessage {
  type: 'conflicts';
  conflicts: WriteConflictInfo[];
}

export interface CreateCodeRequest {
  singleUse: boolean;
  validity: string | null;
}

export interface DeleteAccountRequest {
  confirmation: string | null;
}

export interface DisturbanceInfo {
  input: string;
  min: number;
  max: number;
  unit: string;
  unitFactor: number;
}

export interface DurationStats {
  count: number;
  meanMs: number;
  p50Ms: number;
  p99Ms: number;
  maxMs: number;
}

export interface EmailRequest {
  email: string | null;
}

export interface ExportedClass {
  id: string;
  name: string;
  teaching: boolean;
  team: string | null;
  joinedUtc: string;
}

export interface ExportedPlant {
  id: string;
  name: string;
  scenarioId: string;
  createdUtc: string;
  lastActivityUtc: string;
  state: string | null;
  trials: TrialSummary[];
}

export interface ExportedSharedPlant {
  id: string;
  name: string;
  joinedUtc: string;
}

export interface FaultSpec {
  signal: string;
  fault: string;
  announced: boolean;
}

export interface FaultsMessage {
  type: 'faults';
  faults: InstrumentFaultInfo[];
}

export interface ForceInputCommand {
  type: 'forceInput';
  area: string;
  signal: string;
  value: number;
}

export interface ForcedInputInfo {
  area: string;
  signal: string;
  value: number;
}

export interface ForcedMessage {
  type: 'forced';
  inputs: ForcedInputInfo[];
}

export interface HealthResponse {
  version: string;
  serverTimeUtc: string;
}

export interface HelloMessage {
  type: 'hello';
  protocolVersion: number;
}

export interface HistoryMessage {
  type: 'history';
  run: number;
  times: number[];
  inputs: number[][];
  outputs: number[][];
}

export interface HostMetricsResponse {
  os: string;
  architecture: string;
  processorCount: number;
  processUptimeSeconds: number;
  processCpuSeconds: number;
  processWorkingSetBytes: number;
  machineMemoryTotalBytes: number | null;
  machineMemoryAvailableBytes: number | null;
}

export interface IncompatibleMessage {
  type: 'incompatible';
  serverProtocolVersion: number;
  clientProtocolVersion: number;
}

export interface InjectionRequest {
  plantId: string | null;
  signal: string | null;
  fault: string | null;
  durationSeconds: number | null;
  announced: boolean;
  input: string | null;
  value: number | null;
}

export interface InjectionResult {
  applied: number;
  waiting: number;
}

export interface InstrumentFaultInfo {
  signal: string;
  fault: string;
  announced: boolean;
  sinceUtc: string;
  author: string | null;
}

export const InstrumentFaults = {
  openSensor: 'openSensor',
  drift: 'drift',
  stuck: 'stuck',
  electronics: 'electronics',
} as const;

export const InviteValidities = {
  day: '24h',
  week: '7d',
  untilRevoked: 'revoked',
} as const;

export interface IoMapResponse {
  plantId: string;
  scenarioId: string;
  format: string;
  wordOrder: string;
  unitId: number;
  port: number;
  rows: IoMapRow[];
}

export interface IoMapRow {
  area: string;
  address: number;
  classicAddress: number;
  length: number;
  signal: string;
  kind: string;
  access: string;
  dataType: string;
  rawMin: number | null;
  rawMax: number | null;
  unit: string;
  lrv: number | null;
  urv: number | null;
}

export interface JoinedPlant {
  plantId: string;
  name: string;
}

export interface LiveAlarm {
  signal: string;
  priority: number;
}

export interface LiveGroup {
  key: string;
  name: string;
  members: string[];
  plantId: string | null;
  status: string;
  masters: string[];
  alarms: LiveAlarm[];
  values: number[];
  faults: InstrumentFaultInfo[];
  waiting: number;
  lastActivityUtc: string | null;
}

export interface LiveSignal {
  name: string;
  unit: string;
  lrv: number;
  urv: number;
}

export const LiveStatuses = {
  notOpened: 'not-opened',
} as const;

export interface LogArgumentInfo {
  name: string;
  value: string;
}

export interface LogEntryInfo {
  id: number;
  sequence: number;
  kind: string;
  firstUtc: string;
  timeUtc: string;
  count: number;
  arguments: LogArgumentInfo[];
}

export const LogEventKinds = {
  connectionAuthorized: 'connection-authorized',
  connectionRefused: 'connection-refused',
  connectionClosed: 'connection-closed',
  connectionLimit: 'connection-limit',
  pairingRequested: 'pairing-requested',
  pairingAccepted: 'pairing-accepted',
  pairingRefused: 'pairing-refused',
  pairingExpired: 'pairing-expired',
  masterAuthorized: 'master-authorized',
  masterRevoked: 'master-revoked',
  masterReplaced: 'master-replaced',
  modbusException: 'modbus-exception',
  settingChanged: 'setting-changed',
  inputForced: 'input-forced',
  inputReleased: 'input-released',
  paused: 'paused',
  resumed: 'resumed',
  restarted: 'restarted',
  startedOver: 'started-over',
  disturbanceChanged: 'disturbance-changed',
  writeConflict: 'write-conflict',
  plantRenamed: 'plant-renamed',
  inviteCreated: 'invite-created',
  inviteRevoked: 'invite-revoked',
  personJoined: 'person-joined',
  personLeft: 'person-left',
  personRemoved: 'person-removed',
  faultInjected: 'fault-injected',
  faultRemoved: 'fault-removed',
  faultEnded: 'fault-ended',
} as const;

export interface LogMessage {
  type: 'log';
  entries: LogEntryInfo[];
  reset: boolean;
}

export interface LoginRequest {
  email: string | null;
  password: string | null;
  remember: boolean;
}

export interface LoopLatenessResponse {
  bucketMs: number;
  counts: number[];
}

export interface LoopMetricsResponse {
  threadCount: number;
  plantCount: number;
  waiterKind: string;
  cycles: number;
  steps: number;
  lateCycles: number;
  droppedCycles: number;
  overruns: number;
  stepLateness: DurationStats;
  stepCost: DurationStats;
}

export interface MasterAuthorizeRequest {
  address: string;
}

export interface MasterConnectionInfo {
  id: number;
  address: string;
  port: number;
  connectedUtc: string;
  authorized: boolean;
}

export const MasterPolicies = {
  multiple: 'multiple',
  single: 'single',
} as const;

export const ModbusAreas = {
  coil: 'coil',
  discreteInput: 'discrete-input',
  holdingRegister: 'holding-register',
  inputRegister: 'input-register',
} as const;

export interface ModbusConnectionResponse {
  id: number;
  address: string;
  port: number;
  connectedUtc: string;
  authorized: boolean;
  requests: number;
}

export interface ModbusInfoResponse {
  port: number;
  unitId: number;
  authorizedMasters: string[];
  pendingRequests: PairingRequestResponse[];
  connections: ModbusConnectionResponse[];
  requests: number;
  exceptionResponses: number;
}

export interface ModbusPointInfo {
  area: string;
  address: number;
  classicAddress: number;
}

export interface ModbusStatusMessage {
  type: 'modbus';
  port: number;
  unitId: number;
  authorizedMasters: string[];
  pendingRequests: PairingRequestResponse[];
  connections: MasterConnectionInfo[];
  requestsPerSecond: number;
  requests: number;
  exceptionResponses: number;
}

export interface ModbusWriteResponse {
  area: string;
  address: number;
  classicAddress: number;
  author: string;
  timeUtc: string;
}

export interface MonitorLayoutMessage {
  type: 'monitorLayout';
  format: string;
  wordOrder: string;
  points: MonitorPointInfo[];
}

export interface MonitorMessage {
  type: 'monitor';
  step: number;
  raw: number[];
  values: number[];
  forced: number[];
  writes: MonitorWriteInfo[] | null;
}

export interface MonitorPointInfo {
  area: string;
  address: number;
  classicAddress: number;
  length: number;
  signal: string;
  unit: string;
  kind: string;
}

export const MonitorPointKinds = {
  digital: 'digital',
  analog: 'analog',
  diagnostic: 'diagnostic',
  heartbeat: 'heartbeat',
  watchdogStatus: 'watchdog-status',
} as const;

export interface MonitorWriteInfo {
  point: number;
  author: string;
  timeUtc: string;
}

export interface PairingRequestResponse {
  id: string;
  address: string;
  requestedUtc: string;
  expiresUtc: string;
  waitingConnections: number;
}

export interface PauseCommand {
  type: 'pause';
}

export interface PlantActivityInfo {
  classId: string;
  className: string;
  activityId: string;
  group: string;
  trialsLocked: boolean;
}

export interface PlantCreateRequest {
  scenarioId: string;
  noiseSeed: number | null;
  record: boolean;
  format: string | null;
  unitId: number | null;
  name: string | null;
}

export interface PlantInviteInfo {
  id: string;
  code: string | null;
  email: string | null;
  singleUse: boolean;
  createdBy: string;
  createdUtc: string;
  expiresUtc: string | null;
}

export interface PlantNameRequest {
  name: string | null;
}

export interface PlantOpenRequest {
  fromStart: boolean;
}

export interface PlantPerson {
  accountId: string;
  name: string;
  owner: boolean;
  you: boolean;
}

export interface PlantSettingsInfo {
  format: string;
  wordOrder: string;
  watchdogEnabled: boolean;
  watchdogTimeoutSeconds: number;
  diagnosticsEnabled: boolean;
  unitId: number;
  masterPolicy: string;
}

export const PlantSocketProtocol = {
  version: 7,
  path: '/api/plants/{id}/ws',
} as const;

export interface PlantStateResponse {
  plant: PlantSummary;
  stepCount: number;
  simulatedSeconds: number;
  watchdogTripped: boolean;
  faultMessage: string | null;
  inputs: SignalReading[];
  outputs: SignalReading[];
  realTime: RealTimeStats;
}

export const PlantStatuses = {
  running: 'running',
  paused: 'paused',
  faulted: 'faulted',
  ended: 'ended',
  hibernated: 'hibernated',
} as const;

export interface PlantSummary {
  id: string;
  scenarioId: string;
  noiseSeed: number;
  status: string;
  createdUtc: string;
  lastActivityUtc: string;
  clientCount: number;
  recording: boolean;
  modbusPort: number;
  name: string | null;
  saved: boolean;
  expiresUtc: string | null;
  masters: string[];
  mine: boolean;
  people: number;
  ownerName: string | null;
  activity: PlantActivityInfo | null;
}

export interface PresenceMessage {
  type: 'presence';
  people: PresentPersonInfo[];
}

export interface PresentPersonInfo {
  accountId: string | null;
  name: string | null;
  you: boolean;
  observing: boolean;
}

export interface RealTimeStats {
  loopThread: number;
  wallSeconds: number;
  simulatedSeconds: number;
  drift: number;
}

export interface ReceivedInvite {
  id: string;
  plantName: string;
  invitedBy: string;
  expiresUtc: string | null;
}

export interface RedeemCodeRequest {
  code: string | null;
}

export interface RedeemedCode {
  kind: string;
  id: string;
  name: string;
}

export const RedeemedKinds = {
  plant: 'plant',
  class: 'class',
} as const;

export interface RefusePairingCommand {
  type: 'refusePairing';
  requestId: string;
}

export interface RegisterRequest {
  email: string | null;
  displayName: string | null;
  password: string | null;
}

export interface ReleaseInputCommand {
  type: 'releaseInput';
  area: string;
  signal: string;
}

export interface ResetPasswordRequest {
  accountId: string;
  code: string | null;
  newPassword: string | null;
}

export interface RestartCommand {
  type: 'restart';
}

export interface ResumeCommand {
  type: 'resume';
}

export interface RevokeMasterCommand {
  type: 'revokeMaster';
  address: string;
}

export interface ScenarioIoSummary {
  coils: number;
  discreteInputs: number;
  holdingRegisters: number;
  inputRegisters: number;
  diagnosticRegisters: number;
}

export interface ScenarioModelInfo {
  url: string;
  bytes: number;
}

export interface ScenarioSummary {
  id: string;
  stepSeconds: number;
  noiseSeed: number;
  inputs: string[];
  outputs: string[];
  io: ScenarioIoSummary | null;
  transmitters: string[];
  disturbances: DisturbanceInfo[];
  model: ScenarioModelInfo | null;
}

export type ServerMessage =
  | WelcomeMessage
  | IncompatibleMessage
  | SocketErrorMessage
  | StateMessage
  | HistoryMessage
  | ModbusStatusMessage
  | AlarmsMessage
  | SettingsMessage
  | ForcedMessage
  | MonitorLayoutMessage
  | MonitorMessage
  | LogMessage
  | PresenceMessage
  | ConflictsMessage
  | FaultsMessage;

export interface SessionResponse {
  accounts: string;
  emailEnabled: boolean;
  providers: string[];
  account: AccountSummary | null;
}

export interface SetDisturbanceCommand {
  type: 'setDisturbance';
  input: string;
  value: number;
}

export interface SettingsMessage {
  type: 'settings';
  settings: PlantSettingsInfo;
  maxWatchdogTimeoutSeconds: number;
  diagnosticsLocked: boolean;
}

export interface SharingResponse {
  mine: boolean;
  people: PlantPerson[];
  invites: PlantInviteInfo[];
  maxPeople: number;
}

export interface SignalInfo {
  name: string;
  kind: string;
  unit: string;
  unitFactor: number;
  lrv: number | null;
  urv: number | null;
  modbus: ModbusPointInfo | null;
}

export const SignalKinds = {
  analog: 'analog',
  digital: 'digital',
} as const;

export interface SignalReading {
  name: string;
  value: number;
}

export const SocketErrorCodes = {
  plantNotFound: 'plant-not-found',
  plantEnded: 'plant-ended',
  helloExpected: 'hello-expected',
  invalidMessage: 'invalid-message',
  disturbanceNotFound: 'disturbance-not-found',
  pairingRequestNotFound: 'pairing-request-not-found',
  plantNotRunning: 'plant-not-running',
  plantNotPaused: 'plant-not-paused',
  invalidSettings: 'invalid-settings',
  severalMastersAuthorized: 'several-masters-authorized',
  inputNotFound: 'input-not-found',
  masterNotFound: 'master-not-found',
  visitorTimeOver: 'visitor-time-over',
  accessRemoved: 'access-removed',
  plantStateMismatch: 'plant-state-mismatch',
  accountRunningLimit: 'account-running-limit',
  ownerRunningLimit: 'owner-running-limit',
  instanceLimitReached: 'instance-limit-reached',
  modbusPortsExhausted: 'modbus-ports-exhausted',
  accountsUnavailable: 'accounts-unavailable',
  activityScheduled: 'activity-scheduled',
  activityClosed: 'activity-closed',
  diagnosticsLocked: 'diagnostics-locked',
  observing: 'observing',
  plantAsleep: 'plant-asleep',
} as const;

export interface SocketErrorMessage {
  type: 'error';
  code: string;
  fatal: boolean;
}

export interface StateMessage {
  type: 'state';
  step: number;
  time: number;
  run: number;
  status: string;
  watchdog: boolean;
  inputs: number[];
  outputs: number[];
}

export interface SubscribeMonitorCommand {
  type: 'subscribeMonitor';
  enabled: boolean;
}

export interface TeamAssignment {
  id: string | null;
  name: string | null;
  members: string[] | null;
}

export interface TeamsRequest {
  teams: TeamAssignment[] | null;
}

export interface TrialSummary {
  id: string;
  startedUtc: string;
  endedUtc: string | null;
  startSeconds: number;
  durationSeconds: number;
  sizeBytes: number;
}

export interface UnitIdRequest {
  unitId: number;
}

export interface UpdateAccountRequest {
  displayName: string | null;
}

export interface UpdateSettingsCommand {
  type: 'updateSettings';
  format: string | null;
  wordOrder: string | null;
  watchdogEnabled: boolean | null;
  watchdogTimeoutSeconds: number | null;
  diagnosticsEnabled: boolean | null;
  unitId: number | null;
  masterPolicy: string | null;
}

export interface WelcomeMessage {
  type: 'welcome';
  protocolVersion: number;
  serverVersion: string;
  plant: PlantSummary;
  stepSeconds: number;
  statePeriodSeconds: number;
  serverAddress: string | null;
  inputs: SignalInfo[];
  outputs: SignalInfo[];
  disturbances: DisturbanceInfo[];
  alarms: string[];
  remainingSeconds: number | null;
  previousPort: number | null;
  observer: boolean;
}

export const WordOrders = {
  highWordFirst: 'highWordFirst',
  lowWordFirst: 'lowWordFirst',
} as const;

export interface WriteConflictInfo {
  area: string;
  address: number;
  classicAddress: number;
  signal: string;
  writers: string[];
  sinceUtc: string;
}

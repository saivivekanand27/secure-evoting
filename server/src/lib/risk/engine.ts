export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskAction = 'ALLOW' | 'STEP_UP' | 'BLOCK';
export type RiskContribution = { name: string; value: number; points: number };

export type RiskResult = {
  score: number;
  level: RiskLevel;
  action: RiskAction;
  contributions: RiskContribution[];
};

export function scoreSignals(signals: RiskContribution[], config = {
  lowMax: 29,
  mediumMax: 59,
}): RiskResult {
  const score = Math.min(100, signals.reduce((total, signal) => total + Math.max(0, signal.points), 0));
  const level: RiskLevel = score <= config.lowMax ? 'LOW' : score <= config.mediumMax ? 'MEDIUM' : 'HIGH';
  const action: RiskAction = level === 'LOW' ? 'ALLOW' : level === 'MEDIUM' ? 'STEP_UP' : 'BLOCK';
  return { score, level, action, contributions: signals };
}

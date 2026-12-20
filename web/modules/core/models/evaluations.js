// Evaluations: 1-5 scores on the eight criteria the product spec names, with the
// coach and the date attached. Behaviour is its own column and stays out of the
// skills average. Weights are not defined by the product yet, so the average is an
// equal average and the screen says the weight is not set.
// Pure functions so the payload can be tested without a browser.

export const CRITERIA = [
  'shooting',
  'dribbling',
  'passing',
  'defense',
  'rebounding',
  'fitness',
  'decision_making',
  'discipline',
];

export const CRITERIA_LABEL = {
  shooting: 'evaluations.shooting',
  dribbling: 'evaluations.dribbling',
  passing: 'evaluations.passing',
  defense: 'evaluations.defense',
  rebounding: 'evaluations.rebounding',
  fitness: 'evaluations.fitness',
  decision_making: 'evaluations.decisionMaking',
  discipline: 'evaluations.discipline',
};

export const SCORE_MIN = 1;
export const SCORE_MAX = 5;

/** Weights are null until the product defines them; the average is equal. */
export const WEIGHTS = null;

export function isValidScore(value) {
  return Number.isInteger(value) && value >= SCORE_MIN && value <= SCORE_MAX;
}

/**
 * Build the POST /api/evaluations body.
 * - every skill score is an integer 1..5 (unscored criteria are omitted, not 0)
 * - behaviour is its own column (1..5 or omitted)
 * - coach_id and date are always attached
 */
export function buildEvaluation({ playerId, teamId, coachId, date, scores, behaviour, note }) {
  if (!playerId) throw new Error('player_id is required');
  if (!date) throw new Error('date is required');
  const body = { player_id: playerId, date };
  if (teamId) body.team_id = teamId;
  if (coachId) body.coach_id = coachId;

  for (const key of CRITERIA) {
    const value = scores ? scores[key] : null;
    if (value === null || value === undefined) continue;
    if (!isValidScore(value)) throw new Error(`invalid score for ${key}`);
    body[key] = value;
  }
  if (behaviour !== null && behaviour !== undefined && behaviour !== '') {
    if (!isValidScore(behaviour)) throw new Error('invalid score for behaviour');
    body.behaviour = behaviour;
  }
  body.note = note ? String(note).trim() : '';
  return body;
}

/** Equal average of the recorded criteria. Behaviour is not part of it. */
export function averageScore(row) {
  if (!row) return null;
  const values = CRITERIA.map((k) => row[k]).filter((v) => isValidScore(v));
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

/** Does a row have every criterion scored? */
export function isComplete(row) {
  return CRITERIA.every((k) => isValidScore(row[k]));
}

/** Default form state: nothing scored yet (null, not zero). */
export function emptyScores() {
  const scores = {};
  for (const key of CRITERIA) scores[key] = null;
  return scores;
}

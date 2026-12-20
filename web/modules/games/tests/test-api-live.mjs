// Live tests for the games and reports endpoints.
//
// Runs the dev harness (which mounts the same router the API service will
// mount) against the live development Supabase project, with fake academies
// named "Games Test ...". Proves the endpoints, the score check, the report
// numbers, the coach scoping through RLS, the audit gate, CSV and the audit
// trail. No real child data, no published app.

import { mkdirSync, writeFileSync } from 'node:fs';
import {
  rec, summary, signup, rest, api, startServer, adminToken, setPlan, makeAcademy, close,
} from './lib.mjs';

const OUT = '/tmp/games-reports';
mkdirSync(OUT, { recursive: true });

const run = { base: null, stop: () => {} };

async function main() {
  const srv = await startServer(8099);
  run.base = srv.base;
  run.stop = srv.stop;
  const base = srv.base;

  // ---------- setup ----------
  const ownerA = await signup('games-owner-a');
  const coach = await signup('games-coach');
  const ownerB = await signup('games-owner-b');
  const parent = await signup('games-parent');
  const admin = await adminToken();

  const acA = await makeAcademy(ownerA.token, ownerA.uid, 'Games Test Academy A', 'pro');
  const acB = await makeAcademy(ownerB.token, ownerB.uid, 'Games Test Academy B', 'pro');
  const aidA = acA.id;
  const aidB = acB.id;
  // A coach and a parent need a plan with more than one user. If the plan
  // cannot be set (the platform-admin row is not present in this environment)
  // the free plan allows one team and one user, so those checks are skipped
  // and said out loud instead of passing silently.
  const canMultiUser = acA.plan === 'pro';
  if (!canMultiUser) rec('SKIP coach and parent scoping: needs a multi-user plan (platform admin row missing in this environment)', true, 'skipped');
  rec('setup: two pro academies (fake fixtures)', Boolean(aidA && aidB), [aidA, aidB]);

  async function team(token, aid, name, age) {
    const r = await rest('teams', token, { method: 'POST', body: { academy_id: aid, name, age_group: age } });
    if (r.status >= 400) throw new Error('team: ' + JSON.stringify(r.data));
    return r.data[0].id;
  }
  async function player(token, aid, teamId, name, jersey, position) {
    const r = await rest('players', token, { method: 'POST', body: { academy_id: aid, team_id: teamId, name, jersey, position, birth_date: '2012-05-04' } });
    if (r.status >= 400) throw new Error('player: ' + JSON.stringify(r.data));
    return r.data[0].id;
  }
  async function session(token, aid, teamId, date, title) {
    const r = await rest('sessions', token, { method: 'POST', body: { academy_id: aid, team_id: teamId, date, title, kind: 'training' } });
    if (r.status >= 400) throw new Error('session: ' + JSON.stringify(r.data));
    return r.data[0].id;
  }
  async function attendance(token, aid, sessionId, playerId, status) {
    const r = await rest('attendance', token, { method: 'POST', body: { academy_id: aid, session_id: sessionId, player_id: playerId, status } });
    if (r.status >= 400) throw new Error('attendance: ' + JSON.stringify(r.data));
    return r.data[0].id;
  }

  const T1 = await team(ownerA.token, aidA, 'Games U14', '2012');
  const T3 = await team(ownerB.token, aidB, 'Games B U12', '2014');

  const P1 = await player(ownerA.token, aidA, T1, 'أحمد سيد', 7, 'PG');
  const P2 = await player(ownerA.token, aidA, T1, 'كريم فتحي', 9, 'C');
  const P4 = await player(ownerA.token, aidA, T1, 'يوسف عمر', 11, 'SG');
  const P3 = await player(ownerB.token, aidB, T3, 'لاعب فريق آخر', 4, 'SF');

  const memberCoach = canMultiUser ? await rest('members', ownerA.token, { method: 'POST', body: { academy_id: aidA, user_id: coach.uid, role: 'coach', display_name: 'كابتن تجريبي' } }) : { status: 0, data: null };
  const linkCoach = canMultiUser ? await rest('team_coaches', ownerA.token, { method: 'POST', body: { academy_id: aidA, team_id: T1, user_id: coach.uid } }) : { status: 0, data: null };
  const memberParent = canMultiUser ? await rest('members', ownerA.token, { method: 'POST', body: { academy_id: aidA, user_id: parent.uid, role: 'parent', display_name: 'ولي أمر تجريبي' } }) : { status: 0, data: null };
  const linkParent = canMultiUser ? await rest('player_guardians', ownerA.token, { method: 'POST', body: { academy_id: aidA, player_id: P1, user_id: parent.uid } }) : { status: 0, data: null };
  if (canMultiUser) rec('setup: coach and parent memberships', memberCoach.status < 400 && linkCoach.status < 400 && memberParent.status < 400 && linkParent.status < 400,
    [memberCoach.status, linkCoach.status, memberParent.status, linkParent.status]);

  const S1 = await session(ownerA.token, aidA, T1, '2026-12-05', 'حصة الأحد');
  const S2 = await session(ownerA.token, aidA, T1, '2026-12-12', 'حصة الجمعة');
  const S3 = await session(ownerA.token, aidA, T1, '2026-12-19', 'حصة بدون تسجيل');

  await attendance(ownerA.token, aidA, S1, P1, 'present');
  await attendance(ownerA.token, aidA, S1, P2, 'absent');
  await attendance(ownerA.token, aidA, S1, P4, 'present');
  await attendance(ownerA.token, aidA, S2, P1, 'late');
  await attendance(ownerA.token, aidA, S2, P2, 'present');

  await rest('evaluations', ownerA.token, {
    method: 'POST',
    body: { academy_id: aidA, player_id: P1, team_id: T1, coach_id: coach.uid, date: '2026-12-01', shooting: 4, dribbling: 3, passing: 4, defense: 3, rebounding: 2, fitness: 4, decision_making: 3, discipline: 5, note: 'تقييم أول' },
  });
  await rest('evaluations', ownerA.token, {
    method: 'POST',
    body: { academy_id: aidA, player_id: P1, team_id: T1, coach_id: coach.uid, date: '2026-12-15', shooting: 5, dribbling: 4, passing: null, defense: 3, rebounding: 2, fitness: 4, decision_making: 3, discipline: 5, note: 'تقييم ثانٍ' },
  });

  async function match(token, body) {
    const r = await api(base, '/api/matches', { method: 'POST', token, body });
    if (r.status !== 201) throw new Error('match: ' + r.status + ' ' + JSON.stringify(r.data));
    return r.data.id;
  }
  async function line(token, gameId, playerId, values) {
    const r = await api(base, '/api/match_stats', { method: 'POST', token, body: { game_id: gameId, player_id: playerId, ...values } });
    if (r.status !== 201) throw new Error('line: ' + r.status + ' ' + JSON.stringify(r.data));
    return r.data.id;
  }

  const M1 = await match(ownerA.token, { team_id: T1, date: '2026-12-10', opponent: 'الزمالك', our_score: 27, their_score: 24, status: 'scheduled' });
  const M2 = await match(ownerA.token, { team_id: T1, date: '2026-12-17', opponent: 'الأهلي', our_score: 28, their_score: 30, status: 'finished' });
  const M3 = await match(ownerA.token, { team_id: T1, date: '2026-12-18', opponent: 'سبورتنج', our_score: 60, their_score: 58, status: 'scheduled' });
  const M5 = await match(ownerA.token, { team_id: T1, date: '2026-12-20', opponent: 'ملغاة', our_score: 0, their_score: 0, status: 'cancelled' });
  const MB = await match(ownerB.token, { team_id: T3, date: '2026-12-19', opponent: 'B opponent', our_score: 10, their_score: 12, status: 'scheduled' });
  rec('setup: matches created', Boolean(M1 && M2 && M3 && M5 && MB));

  const aliasCheck = await api(base, `/api/matches/${M2}`, { token: ownerA.token });
  rec("status alias: 'finished' is stored as the database value 'final'", aliasCheck.status === 200 && aliasCheck.data.status === 'final', aliasCheck.data.status);

  const badStatus = await api(base, '/api/matches', { method: 'POST', token: ownerA.token, body: { team_id: T1, date: '2026-12-21', opponent: 'x', our_score: 0, their_score: 0, status: 'weird' } });
  rec('status: an unknown status is rejected with 400 invalid_status', badStatus.status === 400 && badStatus.data.error === 'invalid_status', badStatus);

  const l1 = await line(ownerA.token, M1, P1, { minutes: 28, fgm: 5, fga: 11, three_pm: 2, three_pa: 5, ftm: 3, fta: 4, off_reb: 1, def_reb: 4, assists: 3, steals: 2, blocks: 0, turnovers: 2, fouls: 1 });
  await line(ownerA.token, M1, P2, { minutes: 30, fgm: 6, fga: 8, three_pm: 0, three_pa: 0, ftm: 0, fta: 0, off_reb: 4, def_reb: 6, assists: 1, steals: 0, blocks: 3, turnovers: 1, fouls: 3 });
  await line(ownerA.token, M2, P1, { minutes: 32, fgm: 6, fga: 14, three_pm: 3, three_pa: 7, ftm: 4, fta: 5, off_reb: 2, def_reb: 3, assists: 2, steals: 1, blocks: 0, turnovers: 4, fouls: 2 });
  await line(ownerA.token, M2, P2, { minutes: 25, fgm: 4, fga: 7, three_pm: 0, three_pa: 1, ftm: 1, fta: 2, off_reb: 3, def_reb: 4, assists: 0, steals: 1, blocks: 1, turnovers: 1, fouls: 4 });
  await line(ownerA.token, M3, P1, { minutes: 20, fgm: 5, fga: 12, three_pm: 1, three_pa: 4, ftm: 3, fta: 6, off_reb: 0, def_reb: 2, assists: 1, steals: 0, blocks: 0, turnovers: 3, fouls: 2 });
  rec('setup: box score lines', Boolean(l1));

  const badLine = await api(base, '/api/match_stats', { method: 'POST', token: ownerA.token, body: { game_id: M1, player_id: P4, fgm: 5, fga: 3 } });
  rec('line validation: fgm > fga is a 400 with the field named', badLine.status === 400 && badLine.data.error === 'invalid_stat_line' && (badLine.data.details || []).some((d) => d.field === 'fgm'), badLine.data);

  // ---------- finalize ----------
  // quarters: a wrong sum is refused, the right one is accepted
  const perBad = await api(base, '/api/game_periods', { method: 'POST', token: ownerA.token, body: { game_id: M1, period: 1, our_score: 5, their_score: 4 } });
  rec('periods: a first quarter is accepted while the match is not final', perBad.status === 201, perBad.status);
  const perSum = await api(base, `/api/game_periods?select=*&game_id=eq.${M1}`, { token: ownerA.token });
  const p1id = (perSum.data || [])[0] && (perSum.data || [])[0].id;
  await api(base, `/api/game_periods/${p1id}`, { method: 'PATCH', token: ownerA.token, body: { our_score: 15, their_score: 12 } });
  await api(base, '/api/game_periods', { method: 'POST', token: ownerA.token, body: { game_id: M1, period: 2, our_score: 12, their_score: 12 } });

  const f1 = await api(base, `/api/matches/${M1}/finalize`, { method: 'POST', token: ownerA.token });
  rec('finalize: matching total (27 = 15 + 12) and quarters 27-24 set the match final', f1.status === 200 && f1.data.match.status === 'final' && f1.data.box_total === 27, f1.data);

  const perAfterFinal = await api(base, '/api/game_periods', { method: 'POST', token: ownerA.token, body: { game_id: M1, period: 3, our_score: 4, their_score: 4 } });
  rec('periods: adding a quarter that breaks a final match total is refused', perAfterFinal.status === 400 && perAfterFinal.data.error === 'period_total_mismatch', perAfterFinal);

  const perFixed = await api(base, '/api/game_periods', { method: 'POST', token: ownerA.token, body: { game_id: M1, period: 3, our_score: 0, their_score: 0 } });
  rec('periods: a zero quarter keeps the total right and is accepted', perFixed.status === 201, perFixed);

  const perDelete = await api(base, `/api/game_periods/${perFixed.data.id}`, { method: 'DELETE', token: ownerA.token });
  rec('periods: a quarter can be deleted', perDelete.status === 204, perDelete.status);

  const starter = await api(base, `/api/match_stats/${l1}`, { method: 'PATCH', token: ownerA.token, body: { is_starter: true } });
  rec('starters: is_starter travels with the box score line', starter.status === 200 && starter.data.is_starter === true, starter.data && starter.data.is_starter);

  const f2 = await api(base, `/api/matches/${M2}/finalize`, { method: 'POST', token: ownerA.token });
  rec('finalize: a match created as finished is consistent and stays final', f2.status === 200 && f2.data.already_final === true && f2.data.box_total === 28, f2.data);

  const f3 = await api(base, `/api/matches/${M3}/finalize`, { method: 'POST', token: ownerA.token });
  rec('finalize: a wrong team total is rejected with score_mismatch and the two numbers',
    f3.status === 400 && f3.data.error === 'score_mismatch' && f3.data.details.our_score === 60 && f3.data.details.box_total === 14 && f3.data.details.difference === 46, f3.data);
  const m3after = await api(base, `/api/matches/${M3}`, { token: ownerA.token });
  rec('finalize: the rejected match is still scheduled', m3after.data.status === 'scheduled');

  // remove the mismatched line so the report assertions below count two games
  const m3lines = await api(base, `/api/match_stats?select=id&game_id=eq.${M3}`, { token: ownerA.token });
  for (const l of m3lines.data || []) await api(base, `/api/match_stats/${l.id}`, { method: 'DELETE', token: ownerA.token });

  const f5 = await api(base, `/api/matches/${M5}/finalize`, { method: 'POST', token: ownerA.token });
  rec('finalize: a cancelled match is 409 match_cancelled', f5.status === 409 && f5.data.error === 'match_cancelled', f5);

  const fMissing = await api(base, '/api/matches/00000000-0000-4000-8000-000000000000/finalize', { method: 'POST', token: ownerA.token });
  rec('finalize: an unknown match is 404', fMissing.status === 404, fMissing.status);

  const fAgain = await api(base, `/api/matches/${M1}/finalize`, { method: 'POST', token: ownerA.token });
  rec('finalize: running it twice is idempotent', fAgain.status === 200 && fAgain.data.already_final === true);

  // ---------- reports ----------
  const rp1 = await api(base, `/api/reports/player/${P1}`, { token: ownerA.token });
  const p1 = rp1.data;
  writeFileSync(OUT + '/player-P1.json', JSON.stringify(p1, null, 2));
  rec('player report: 200 with the player and the academy', rp1.status === 200 && p1.subject.name === 'أحمد سيد' && p1.academy.name === 'Games Test Academy A', rp1.status);
  rec('player report: played 2 games', p1.averages.played === 2, p1.averages.played);
  rec('player report: PTS total 34 (15 + 19)', p1.totals.pts === 34, p1.totals && p1.totals.pts);
  rec('player report: REB total 10 (5 + 5)', p1.totals.reb === 10, p1.totals && p1.totals.reb);
  rec('player report: FG% from summed makes and attempts (11/25 = 44.0)', p1.totals.fg_pct === 44, p1.totals && p1.totals.fg_pct);
  rec('player report: PTS average 17.0 over 2 games', p1.averages.pts === 17, p1.averages);
  rec('player report: one start is counted', p1.starts === 1 && p1.games.some((g) => g.stats.is_starter === true), p1.starts);
  rec('player report: per-game line carries PTS and FG%', p1.games.every((l) => typeof l.pts === 'number' && (l.fg_pct === null || typeof l.fg_pct === 'number')));
  rec('player report: attendance 2 recorded, rate 100 (present + late)', p1.attendance.recorded === 2 && p1.attendance.present === 1 && p1.attendance.late === 1 && p1.attendance.pct === 100, p1.attendance);
  rec('player report: evaluations average 4.5 shooting, behaviour not available', p1.evaluation_summary.averages.shooting === 4.5 && p1.evaluation_summary.averages.behaviour === null, p1.evaluation_summary.averages);
  rec('player report: missing criteria are listed, not zeroed', p1.evaluation_summary.criteria_without_scores.includes('behaviour'));

  const rp4 = await api(base, `/api/reports/player/${P4}`, { token: ownerA.token });
  const p4 = rp4.data;
  writeFileSync(OUT + '/player-P4.json', JSON.stringify(p4, null, 2));
  rec('player report: a player with no line has null totals, not zeros', p4.averages.played === 0 && p4.totals === null && p4.averages.pts === null, p4.totals);
  rec('player report: his two finished matches count as missing lines', p4.missing.games_without_line === 2, p4.missing.games_without_line);
  rec('player report: FG% is null (not available) when he never shot', p4.averages.pts === null && p4.missing.has_any_game_data === false && p4.derived.fg_pct === null, p4.derived);

  const rp1range = await api(base, `/api/reports/player/${P1}?from=2026-12-15&to=2026-12-20`, { token: ownerA.token });
  rec('player report: date range keeps only the 17 Dec match', rp1range.data.averages.played === 1 && rp1range.data.totals.pts === 19, rp1range.data.averages.played);

  const rt = await api(base, `/api/reports/team/${T1}`, { token: ownerA.token });
  const teamRep = rt.data;
  writeFileSync(OUT + '/team-T1.json', JSON.stringify(teamRep, null, 2));
  rec('team report: 200 with the team', rt.status === 200 && teamRep.subject.name === 'Games U14');
  rec('team report: record 1W 1L 0D over the two finished matches', teamRep.matches.played === 2 && teamRep.matches.wins === 1 && teamRep.matches.losses === 1 && teamRep.matches.draws === 0, teamRep.matches);
  rec('team report: points for 55, against 54', teamRep.matches.points_for === 55 && teamRep.matches.points_against === 54);
  rec('team report: match results list opponent, score and W/L/D', teamRep.games.some((r) => r.opponent === 'الزمالك' && r.result === 'W' && r.our_score === 27));
  rec('team report: quarter scores come back per match', teamRep.games.some((g) => Array.isArray(g.periods) && g.periods.length === 2 && g.periods_match_score === true), teamRep.games.map((g) => [g.date, g.periods && g.periods.length]));
  rec('team report: starter counts per player', teamRep.players.find((p) => p.name === 'أحمد سيد').starts === 1, teamRep.players.map((p) => [p.name, p.starts]));
  rec('team report: P1 averages 17 points, P4 null (did not play)', teamRep.players.find((p) => p.name === 'أحمد سيد').pts_avg === 17 && teamRep.players.find((p) => p.name === 'يوسف عمر').pts_avg === null, teamRep.players);
  rec('team report: players without lines are named', teamRep.missing.players_without_lines.includes('يوسف عمر'));
  rec('team report: one session without attendance is missing, not zero', teamRep.missing.sessions_without_attendance === 1, teamRep.missing);
  rec('team report: attendance rate 80 (present 3 + late 1 of 5 records)', teamRep.attendance.pct === 80 && teamRep.attendance.recorded === 5, teamRep.attendance);
  rec('team report: team totals 55 points, 27 rebounds', teamRep.totals.pts === 55 && teamRep.totals.reb === 27, teamRep.totals);

  const ra = await api(base, `/api/reports/attendance?team_id=${T1}`, { token: ownerA.token });
  const att = ra.data;
  writeFileSync(OUT + '/attendance-T1.json', JSON.stringify(att, null, 2));
  rec('attendance report: 3 sessions, 1 without records', att.sessions.length === 3 && att.missing.sessions_without_records === 1, att.missing);
  rec('attendance report: per-player rates 100 / 50 / 100', att.players.map((p) => p.rate_pct).join(',') === '100,50,100', att.players.map((p) => [p.name, p.rate_pct]));
  rec('attendance report: a player with no rows has a null rate, not 0', att.players.every((p) => p.recorded > 0 || p.rate_pct === null));

  if (canMultiUser) {
    // ---------- scoping (enforced by the database, not the UI) ----------
    const coachMatches = await api(base, '/api/matches', { token: coach.token });
    const coachTeamIds = new Set((coachMatches.data || []).map((m) => m.team_id));
    rec('coach: the matches list contains only his team', coachMatches.status === 200 && coachMatches.data.length === 4 && coachTeamIds.size === 1 && coachTeamIds.has(T1), [coachMatches.data.length, [...coachTeamIds]]);
    const coachOther = await api(base, `/api/reports/team/${T3}`, { token: coach.token });
    rec("coach: another team's report is not readable (404 through RLS)", coachOther.status === 404, coachOther.status);
    const coachPlayer = await api(base, `/api/reports/player/${P3}`, { token: coach.token });
    rec("coach: another team's player report is not readable", coachPlayer.status === 404, coachPlayer.status);
    const coachOwn = await api(base, `/api/reports/player/${P1}`, { token: coach.token });
    rec('coach: his own team player report works', coachOwn.status === 200 && coachOwn.data.averages.played === 2);
    const coachCreate = await api(base, '/api/matches', { method: 'POST', token: coach.token, body: { team_id: T3, date: '2026-12-22', opponent: 'x', our_score: 0, their_score: 0 } });
    rec('coach: cannot create a match for another team (RLS 403)', coachCreate.status === 403, coachCreate);
    const coachAudit = await api(base, '/api/audit', { token: coach.token });
    rec('coach: the audit log is refused with 403', coachAudit.status === 403 && coachAudit.data.error === 'forbidden', coachAudit.status);

    const bFinalize = await api(base, `/api/matches/${M1}/finalize`, { method: 'POST', token: ownerB.token });
    rec("other academy: cannot finalize A's match (404)", bFinalize.status === 404, bFinalize.status);
    const bTeam = await api(base, `/api/reports/team/${T1}`, { token: ownerB.token });
    rec("other academy: cannot read A's team report", bTeam.status === 404, bTeam.status);
    const bPlayer = await api(base, `/api/reports/player/${P1}`, { token: ownerB.token });
    rec("other academy: cannot read A's player report", bPlayer.status === 404, bPlayer.status);
    const bAttendance = await api(base, `/api/reports/attendance?team_id=${T1}`, { token: ownerB.token });
    rec("other academy: attendance report for A's team is refused", bAttendance.status === 404, bAttendance.status);

    const parentReport = await api(base, `/api/reports/player/${P1}`, { token: parent.token });
    rec('parent: can read his own child report', parentReport.status === 200 && parentReport.data.subject.id === P1, parentReport.status);
    const parentTeam = await api(base, `/api/reports/team/${T1}`, { token: parent.token });
    rec("parent: reads the team report, but only his own child is in it", parentTeam.status === 200 && (parentTeam.data.players || []).every((p) => p.id === P1), [parentTeam.status, (parentTeam.data.players || []).map((p) => p.name)]);
    const parentSibling = await api(base, `/api/reports/player/${P2}`, { token: parent.token });
    rec("parent: cannot read another child's report", parentSibling.status === 404, parentSibling.status);


  }

  // ---------- audit ----------
  const audit = await api(base, '/api/audit?limit=100', { token: ownerA.token });
  const entities = new Set((audit.data.rows || []).map((r) => r.entity));
  rec('audit: owner reads the log', audit.status === 200 && audit.data.rows.length > 0, audit.status);
  rec('audit: contains the match and box score writes', entities.has('games') && entities.has('game_stats'), [...entities]);
  const auditFiltered = await api(base, '/api/audit?entity=game_stats&limit=10', { token: ownerA.token });
  rec('audit: entity filter works', auditFiltered.status === 200 && auditFiltered.data.rows.every((r) => r.entity === 'game_stats'), auditFiltered.data.rows && auditFiltered.data.rows.length);
  if (canMultiUser) {
    const auditBad = await api(base, '/api/audit', { token: parent.token });
    rec('audit: a parent is refused', auditBad.status === 403, auditBad.status);
  }

  // ---------- cleanup of the mismatched match, then the final state ----------
  const del = await api(base, `/api/matches/${M3}`, { method: 'DELETE', token: ownerA.token });
  rec('delete: owner deletes a match (204)', del.status === 204, del.status);
  if (canMultiUser) {
    const delCoach = await api(base, `/api/matches/${MB}`, { method: 'DELETE', token: coach.token });
    rec('delete: a coach cannot delete a match of another academy (404, and it survives)', delCoach.status === 404 && (await api(base, `/api/matches/${MB}`, { token: ownerB.token })).status === 200, delCoach);
    const delCoachOwn = await api(base, `/api/matches/${M1}`, { method: 'DELETE', token: coach.token });
    rec('delete: a coach cannot delete a match of his own team either (403)', delCoachOwn.status === 403, delCoachOwn);
  }

  // keep a fixture of ids for the PDF test and for manual inspection
  writeFileSync(OUT + '/fixture.json', JSON.stringify({ aidA, aidB, T1, T3, P1, P2, P3, P4, M1, M2, M5, MB, emails: { ownerA: ownerA.email, coach: coach.email, parent: parent.email } }, null, 2));
  console.log('\nfixture written to ' + OUT + '/fixture.json');
}

try {
  await main();
} catch (e) {
  console.error('FATAL', e && e.stack ? e.stack : e);
  rec('test run completed without an exception', false, e && e.message);
} finally {
  run.stop();
}
const ok = summary();
process.exit(ok.ok ? 0 : 1);

// Reads for the parent portal. Every query goes to the database with the
// caller's own JWT, so row level security decides what comes back. Nothing
// here filters by role or by id on the client's word.

const inList = (ids) => `in.(${ids.join(',')})`;

async function getUser(supa, token) {
  const u = await supa('/auth/v1/user', { token });
  if (u.status >= 400 || !u.data || !u.data.id) return null;
  return u.data;
}

// the players this signed-in user is a guardian of; the policy on
// player_guardians allows a user to read their own links and nothing else
async function childIds(supa, token) {
  const u = await getUser(supa, token);
  if (!u) return null;
  const g = await supa(
    `/rest/v1/player_guardians?select=player_id,relationship&user_id=eq.${encodeURIComponent(u.id)}`,
    { token },
  );
  if (g.status >= 400) return { error: g };
  const rows = Array.isArray(g.data) ? g.data : [];
  return { userId: u.id, ids: rows.map((r) => r.player_id), links: rows };
}

async function list(supa, token, path) {
  const r = await supa(path, { token });
  if (r.status >= 400) return { error: r, data: [] };
  return { data: Array.isArray(r.data) ? r.data : [], status: r.status };
}

async function children(supa, token) {
  const own = await childIds(supa, token);
  if (own === null) return { error: { status: 401, data: { message: 'unauthorized' } } };
  if (own.error) return { error: own.error };
  if (!own.ids.length) return { data: [] };

  const players = await list(
    supa, token,
    `/rest/v1/players?select=id,name,birth_date,position,jersey,team_id,active&id=${inList(own.ids)}&order=name`,
  );
  if (players.error) return { error: players.error };

  const teamIds = [...new Set(players.data.map((p) => p.team_id).filter(Boolean))];
  const teams = teamIds.length
    ? await list(supa, token, `/rest/v1/teams?select=id,name,age_group&id=${inList(teamIds)}`)
    : { data: [] };
  const byTeam = new Map(teams.data.map((t) => [t.id, t]));

  return {
    data: players.data.map((p) => ({
      id: p.id,
      name: p.name,
      birth_date: p.birth_date,
      position: p.position,
      jersey: p.jersey,
      active: p.active,
      team: p.team_id ? (byTeam.get(p.team_id) || { id: p.team_id, name: null, age_group: null }) : null,
    })),
  };
}

async function child(supa, token, id) {
  const own = await childIds(supa, token);
  if (own === null) return { error: { status: 401, data: { message: 'unauthorized' } } };
  if (own.error) return { error: own.error };
  // not this guardian's child: indistinguishable from a child that does not exist
  if (!own.ids.includes(id)) return { notFound: true };

  const player = await list(
    supa, token,
    `/rest/v1/players?select=id,name,birth_date,position,jersey,team_id,active&id=eq.${encodeURIComponent(id)}`,
  );
  if (player.error) return { error: player.error };
  if (!player.data.length) return { notFound: true };
  const p = player.data[0];

  const attendance = await list(
    supa, token,
    `/rest/v1/attendance?select=id,session_id,status,note,created_at&player_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=120`,
  );
  const sessionIds = [...new Set(attendance.data.map((a) => a.session_id))];
  const attSessions = sessionIds.length
    ? await list(supa, token, `/rest/v1/sessions?select=id,date,title,kind&id=${inList(sessionIds)}`)
    : { data: [] };
  const sessionById = new Map(attSessions.data.map((s) => [s.id, s]));

  const evaluations = await list(
    supa, token,
    `/rest/v1/evaluations?select=id,date,shooting,dribbling,passing,defense,rebounding,fitness,decision_making,discipline,behaviour,note&player_id=eq.${encodeURIComponent(id)}&order=date.desc&limit=60`,
  );

  let trainings = [];
  let matches = [];
  let team = null;
  if (p.team_id) {
    const teamRow = await list(supa, token, `/rest/v1/teams?select=id,name,age_group&id=eq.${encodeURIComponent(p.team_id)}`);
    team = teamRow.data[0] || null;

    const sessions = await list(
      supa, token,
      `/rest/v1/sessions?select=id,date,start_at,end_at,title,kind,court_id&team_id=eq.${encodeURIComponent(p.team_id)}&order=date.desc&limit=40`,
    );
    const ids = sessions.data.map((s) => s.id);
    const parts = ids.length
      ? await list(supa, token, `/rest/v1/session_parts?select=session_id,name,minutes,position&session_id=${inList(ids)}&order=position`)
      : { data: [] };
    const courts = await list(supa, token, '/rest/v1/courts?select=id,name');
    const courtById = new Map(courts.data.map((c) => [c.id, c.name]));
    const partsBy = new Map();
    for (const part of parts.data) {
      if (!partsBy.has(part.session_id)) partsBy.set(part.session_id, []);
      partsBy.get(part.session_id).push({ name: part.name, minutes: part.minutes });
    }
    trainings = sessions.data.map((s) => ({
      id: s.id,
      date: s.date,
      start_at: s.start_at,
      end_at: s.end_at,
      title: s.title,
      kind: s.kind,
      court: s.court_id ? (courtById.get(s.court_id) || null) : null,
      parts: partsBy.get(s.id) || [],
    }));

    const games = await list(
      supa, token,
      `/rest/v1/games?select=id,date,opponent,our_score,their_score,status&team_id=eq.${encodeURIComponent(p.team_id)}&order=date.desc&limit=40`,
    );
    const stats = await list(
      supa, token,
      `/rest/v1/game_stats?select=game_id,minutes,fgm,fga,three_pm,three_pa,ftm,fta,off_reb,def_reb,assists,steals,blocks,turnovers,fouls&player_id=eq.${encodeURIComponent(id)}`,
    );
    const statBy = new Map(stats.data.map((s) => [s.game_id, s]));
    matches = games.data.map((g) => {
      const s = statBy.get(g.id);
      return {
        id: g.id,
        date: g.date,
        opponent: g.opponent,
        our_score: g.our_score,
        their_score: g.their_score,
        status: g.status,
        my_stats: s ? {
          minutes: s.minutes, fgm: s.fgm, fga: s.fga, three_pm: s.three_pm, three_pa: s.three_pa,
          ftm: s.ftm, fta: s.fta, off_reb: s.off_reb, def_reb: s.def_reb,
          assists: s.assists, steals: s.steals, blocks: s.blocks, turnovers: s.turnovers, fouls: s.fouls,
        } : null,
      };
    });
  }

  const summary = { sessions: attendance.data.length, present: 0, absent: 0, late: 0, excused: 0 };
  for (const a of attendance.data) {
    if (summary[a.status] !== undefined) summary[a.status] += 1;
  }

  return {
    data: {
      child: {
        id: p.id, name: p.name, birth_date: p.birth_date, position: p.position,
        jersey: p.jersey, active: p.active,
        team: team ? { id: team.id, name: team.name, age_group: team.age_group } : null,
      },
      summary,
      attendance: attendance.data.map((a) => {
        const s = sessionById.get(a.session_id);
        return {
          session_id: a.session_id,
          date: s ? s.date : null,
          title: s ? s.title : null,
          kind: s ? s.kind : null,
          status: a.status,
          note: a.note,
        };
      }),
      evaluations: evaluations.data,
      trainings,
      matches,
    },
  };
}

async function invoices(supa, token) {
  const own = await childIds(supa, token);
  if (own === null) return { error: { status: 401, data: { message: 'unauthorized' } } };
  if (own.error) return { error: own.error };
  if (!own.ids.length) return { data: [], totals: { invoiced_piasters: 0, paid_piasters: 0, balance_piasters: 0 } };

  const rows = await list(
    supa, token,
    `/rest/v1/invoice_balances?select=id,player_id,month,amount_piasters,paid_piasters,balance_piasters&player_id=${inList(own.ids)}&order=month.desc`,
  );
  if (rows.error) return { error: rows.error };

  const players = await list(supa, token, `/rest/v1/players?select=id,name&id=${inList(own.ids)}`);
  const nameById = new Map(players.data.map((p) => [p.id, p.name]));

  let invoiced = 0, paid = 0, balance = 0;
  for (const r of rows.data) {
    invoiced += r.amount_piasters;
    paid += r.paid_piasters;
    balance += r.balance_piasters;
  }
  return {
    data: rows.data.map((r) => ({ ...r, player_name: nameById.get(r.player_id) || null })),
    totals: { invoiced_piasters: invoiced, paid_piasters: paid, balance_piasters: balance },
  };
}

async function payments(supa, token) {
  const own = await childIds(supa, token);
  if (own === null) return { error: { status: 401, data: { message: 'unauthorized' } } };
  if (own.error) return { error: own.error };
  if (!own.ids.length) return { data: [] };

  const inv = await list(
    supa, token,
    `/rest/v1/invoices?select=id,player_id,month&player_id=${inList(own.ids)}`,
  );
  const ids = inv.data.map((i) => i.id);
  if (!ids.length) return { data: [] };

  const rows = await list(
    supa, token,
    `/rest/v1/payments?select=id,invoice_id,date,amount_piasters,method,reference&invoice_id=${inList(ids)}&order=date.desc&limit=200`,
  );
  if (rows.error) return { error: rows.error };

  const meta = new Map(inv.data.map((i) => [i.id, i]));
  return {
    data: rows.data.map((r) => {
      const i = meta.get(r.invoice_id) || {};
      return { ...r, month: i.month || null, player_id: i.player_id || null };
    }),
  };
}

module.exports = { children, child, invoices, payments, childIds };

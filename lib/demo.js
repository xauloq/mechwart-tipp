// Demó adatok – csak akkor használja az oldal, ha nincs Supabase beállítva. Minden időpont a mostanihoz képest van megadva.
const now = Date.now();
const soon = (min) => new Date(now + min * 60000).toISOString();
const m = (id, game, round, format, team1, team2, kickoff, rest = {}) => ({ id, game, round, format, team1, team2, kickoff, winner: null, points: 1, exact_bonus: 0, ...rest });

export const demoMatches = [
  m('cs-r2-201', 'cs2', 'Svájci 2. kör', 'Bo1', 'Musor drop', 'Tel-Aviv ESL', soon(-3 * 1440), { winner: 2, score1: 6, score2: 13 }),
  m('cs-r2-204', 'cs2', 'Svájci 2. kör', 'Bo1', 'MC Isti Fan Club', 'ANF', soon(-2 * 1440), { winner: 1, score1: 13, score2: 5 }),
  m('cs-r2-206', 'cs2', 'Svájci 2. kör', 'Bo1', 'Rumogló FC', 'Spray & Pray (S&P)', soon(-1440), { winner: 1, score1: 13, score2: 6 }),
  m('demo-live', 'cs2', 'Svájci 3. kör', 'Bo1', 'drift', 'Tel-Aviv ESL', soon(-20)),
  m('demo-1', 'cs2', 'Svájci 3. kör', 'Bo1', 'NSG', 'Perui pánsíposok', soon(55)),
  m('demo-2', 'cs2', 'Svájci 3. kör', 'Bo1', 'Spray & Pray (S&P)', 'ANF', soon(130)),
  m('demo-3', 'cs2', 'Svájci 3. kör', 'Bo1', 'PatyiShock', 'One Tooth Team', soon(6 * 1440)),
  m('demo-4', 'cs2', 'Svájci 3. kör', 'Bo1', 'CCNA Certified Fraggers', 'MC Isti Fan Club', soon(6 * 1440 + 75)),
  m('demo-5', 'lol', 'B csoport · 3. forduló', 'Bo1', 'konzolkábel', 'L9', soon(8 * 1440)),
  m('demo-6', 'lol', 'Elődöntő', 'Bo3', 'Elo Inflated', 'runitdown', soon(13 * 1440), { points: 2, exact_bonus: 1 }),
];

export const demoStats = [
  { match_id: 'cs-r2-201', total: 53, pick1: 22, pick2: 31 },
  { match_id: 'cs-r2-204', total: 63, pick1: 46, pick2: 17 },
  { match_id: 'cs-r2-206', total: 65, pick1: 38, pick2: 27 },
  { match_id: 'demo-live', total: 37, pick1: 22, pick2: 15 },
  { match_id: 'demo-1', total: 61, pick1: null, pick2: null },
  { match_id: 'demo-2', total: 48, pick1: null, pick2: null },
  { match_id: 'demo-3', total: 18, pick1: null, pick2: null },
]

const names = ['Tippkirály', 'nokvad', 'Zsolvi56', 'bigamer69', 'Libero', 'eaGL18', 'keem', 'Szergely', 'Kuki', 'Botond', 'Fernc', 'Pisti28', 'robeey', 'Andris', 'Pala', 'koti', 'Dóri', 'Nebula', 'z3tike', 'Boldee', 'Roli', 'makyo222', 'Yoshiki', 'L7V1', 'flakon', 'Mertyy', 'Pityesz', 'ago', 'bonyee', 'Snickers', 'Szabi', 'Galu', 'Milan', 'Krumple', 'Matyi', 'Shadow'];
const pts = [3, 3, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
export const demoBoard = names.map((name, i) => ({ user_id: i === 4 ? 'me' : `u${i}`, name: i === 4 ? 'Te' : name, points: pts[i], correct: pts[i], decided: 3, tips: 7 }));

export const demoUser = { id: 'me', name: 'Te (demó)', avatar: null };
export const demoTips = [{ match_id: 'cs-r2-201', pick: 2 }, { match_id: 'cs-r2-204', pick: 1 }, { match_id: 'cs-r2-206', pick: 1 }, { match_id: 'demo-live', pick: 1 }, { match_id: 'demo-2', pick: 1 }];

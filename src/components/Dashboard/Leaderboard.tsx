import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw, Search, Trophy } from 'lucide-react';
import './podium.css';
import { Link } from 'react-router-dom';
import { auth, collection, db, getDocs, limit, orderBy, query, where } from '../../lib/local';

type LeaderboardUser = {
  id: string;
  uid?: string;
  name?: string;
  username?: string;
  grade?: string;
  photoUrl?: string;
  xp?: number;
  totalQuizzesPlayed?: number;
  totalQuestionsAttended?: number;
  achievements?: string[];
  isBanned?: boolean;
};

type SortMode = 'xp' | 'quizzes' | 'name';

const numberFormatter = new Intl.NumberFormat('en-US');

const getDisplayName = (user: LeaderboardUser) => user.name || user.username || 'Acadex learner';

const getInitials = (user: LeaderboardUser) =>
  getDisplayName(user)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

const getLevel = (xp = 0) => Math.floor(xp / 100) + 1;
// Progress toward the next level: levels are every 100 XP.
const getLevelProgress = (xp = 0) => Math.min(99, Math.max(0, Math.floor(xp % 100)));

const Avatar = ({ user }: { user: LeaderboardUser }) => <span className="ranks-avatar" aria-hidden="true">
  {user.photoUrl ? <img alt="" src={user.photoUrl} /> : getInitials(user)}
</span>;

function ProgressRing({ percent }: { percent: number }) {
  const radius = 15.5;
  const circumference = 2 * Math.PI * radius;
  return <span className="rank-ring" role="img" aria-label={`${percent}% of the way to the next level`}>
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle className="rank-ring-track" cx="18" cy="18" r={radius} />
      <circle
        className="rank-ring-fill"
        cx="18"
        cy="18"
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - percent / 100)}
      />
    </svg>
    <span className="rank-ring-label">{percent}%</span>
  </span>;
}

function Podium({ leaders }: { leaders: LeaderboardUser[] }) {
  // Display order: 2nd place, 1st place, 3rd place.
  const order = [1, 0, 2];
  return <ol className="podium" aria-label="Top three learners by XP">
    {order.map((index) => {
      const user = leaders[index];
      const place = index + 1;
      const figure = <>
        {place === 1 && <Trophy className="podium-trophy" size={30} fill="currentColor" aria-hidden="true" />}
        {user
          ? <Link className="podium-avatar" to={`/profile/${user.id}`} aria-label={`Rank ${place}: ${getDisplayName(user)}, ${numberFormatter.format(user.xp || 0)} XP. View profile.`}><Avatar user={user} /></Link>
          : <span className="podium-avatar podium-avatar--empty" aria-hidden="true">?</span>}
        <strong className="podium-name">{user ? getDisplayName(user) : 'Unclaimed'}</strong>
        <span className="podium-pill">{user ? `${numberFormatter.format(user.xp || 0)} XP` : 'Open place'}</span>
      </>;
      return <li key={place} className="podium-slot" data-place={place} data-empty={!user}>
        <div className="podium-figure">{figure}</div>
        <div className="podium-block" aria-hidden="true"><span>{place}</span></div>
      </li>;
    })}
  </ol>;
}

export default function Leaderboard() {
  const [overallRanking, setUsers] = useState<LeaderboardUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [grade, setGrade] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('xp');

  const loadLeaderboard = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');

    try {
      const usersQuery = query(collection(db, 'users'), where('isBanned', '==', false), orderBy('xp', 'desc'), orderBy('name'), limit(100));
      const snapshot = await getDocs(usersQuery);
      const nextUsers = snapshot.docs
        .map((document) => ({ id: document.id, ...document.data() }) as LeaderboardUser);
      setUsers(nextUsers);
    } catch (loadError) {
      console.error('Unable to load leaderboard:', loadError);
      setError('The leaderboard could not be loaded. Try refreshing it.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  const rankById = useMemo(
    () => new Map(overallRanking.map((user, index) => [user.id, index + 1])),
    [overallRanking],
  );

  const grades = useMemo(
    () =>
      Array.from(new Set(overallRanking.map((user) => user.grade).filter(Boolean) as string[])).sort(
        (a, b) => a.localeCompare(b, undefined, { numeric: true }),
      ),
    [overallRanking],
  );

  const visibleUsers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const filtered = overallRanking.filter((user) => {
      const matchesSearch =
        !normalizedSearch ||
        getDisplayName(user).toLowerCase().includes(normalizedSearch) ||
        (user.username || '').toLowerCase().includes(normalizedSearch);
      const matchesGrade = grade === 'all' || user.grade === grade;
      return matchesSearch && matchesGrade;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'quizzes') {
        return (b.totalQuizzesPlayed || 0) - (a.totalQuizzesPlayed || 0) || (b.xp || 0) - (a.xp || 0);
      }
      if (sortMode === 'name') {
        return getDisplayName(a).localeCompare(getDisplayName(b));
      }
      return (b.xp || 0) - (a.xp || 0);
    });
  }, [grade, overallRanking, search, sortMode]);

  const topThree = overallRanking.slice(0, 3);
  const podiumIds = useMemo(() => new Set(topThree.map((user) => user.id)), [topThree]);
  // The podium already shows the top three; the list continues from 4th place.
  const listedUsers = visibleUsers.filter((user) => !podiumIds.has(user.id));
  const totalQuestions = overallRanking.reduce((sum, user) => sum + (user.totalQuestionsAttended || 0), 0);
  const hasFilters = Boolean(search.trim()) || grade !== 'all' || sortMode !== 'xp';
  const currentUserId = auth.currentUser?.uid;

  const clearFilters = () => {
    setSearch('');
    setGrade('all');
    setSortMode('xp');
  };

  const self = overallRanking.find(user => (user.uid || user.id) === currentUserId);
  const myRank = self ? rankById.get(self.id)! : null;
  const ahead = myRank && myRank > 1 ? overallRanking[myRank - 2] : null;
  const num = (value = 0) => numberFormatter.format(value);

  if (loading) return <p className="ranks-status" role="status">Reading the league standings…</p>;

  return <div className="ranks-board">
    {(!error || overallRanking.length > 0) && <section className="ranks-panel" aria-labelledby="ranks-title">
      <header className="ranks-head">
        <div>
          <p className="ranks-kicker">Acadex honours · All-time XP</p>
          <h1 id="ranks-title">Ranks</h1>
        </div>
        <button className="ranks-refresh" disabled={refreshing} onClick={() => void loadLeaderboard(true)}>
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />{refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {overallRanking.length > 0 && <Podium leaders={topThree} />}

      <div className="ranks-tools">
        <label className="ranks-search"><Search size={17} /><input type="search" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search learners" placeholder="Name or username" /></label>
        <select value={grade} onChange={e => setGrade(e.target.value)} aria-label="Filter by grade"><option value="all">All grades</option>{grades.map(g => <option key={g} value={g}>Grade {g}</option>)}</select>
        <div className="ranks-segment" role="group" aria-label="Sort standings">
          {([['xp', 'XP'], ['quizzes', 'Quizzes'], ['name', 'Name']] as const).map(([mode, label]) => (
            <button key={mode} type="button" aria-pressed={sortMode === mode} onClick={() => setSortMode(mode)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="ranks-count">
        <span role="status">Showing {listedUsers.length} of {overallRanking.length} ranked</span>
        <span>{num(totalQuestions)} answers logged</span>
        {hasFilters && <button onClick={clearFilters}>Reset filters</button>}
      </div>

      {listedUsers.length ? <ol className="rank-list">
        {listedUsers.map(u => <li key={u.id} className="rank-row" data-self={u.id === self?.id}>
          <span className="rank-number" aria-label={`Rank ${rankById.get(u.id)}`}>{rankById.get(u.id)}.</span>
          <Avatar user={u} />
          <span className="rank-identity">
            <strong>{getDisplayName(u)}{u.id === self?.id && <small> · You</small>}</strong>
            <span>@{u.username || 'learner'}{u.grade ? ` · Grade ${u.grade}` : ''} · Level {getLevel(u.xp)}</span>
          </span>
          <span className="rank-xp">{num(u.xp)} XP</span>
          <ProgressRing percent={getLevelProgress(u.xp)} />
          <Link className="rank-open" to={`/profile/${u.id}`} aria-label={`View ${getDisplayName(u)}'s profile`}><ArrowUpRight size={18} /></Link>
        </li>)}
      </ol> : <p className="ranks-empty">{overallRanking.length === 0 ? 'No standings yet — be the first to earn XP.' : hasFilters ? 'No learners match these filters.' : 'Everyone is on the podium.'}</p>}
    </section>}
    {error && <div className="ranks-status" role="alert">{error} <button disabled={refreshing} onClick={() => void loadLeaderboard(true)}>Retry</button></div>}
    {(!error || overallRanking.length > 0) && <section className="podium-personal" aria-labelledby="personal-place">
      <div><h2 id="personal-place" className="ranks-kicker">Your standing</h2><strong>{myRank ? `#${myRank}` : 'Unranked'}</strong></div>
      <div>{self && <b>Level {getLevel(self.xp)} · {num(self.xp)} XP</b>}
        <p>{ahead && self ? `${num((ahead.xp || 0) - (self.xp || 0) + 1)} more XP to beat ${getDisplayName(ahead)}’s score.` : myRank === 1 ? 'You hold first place.' : 'The board lists up to 100 ranked profiles.'}</p></div>
      {self && <Link to={`/profile/${self.id}`} aria-label="Open my record"><ArrowUpRight size={20} /></Link>}
    </section>}
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:5000';
const DELIVERY_INTERVAL_SECONDS = 2;

export function useLiveMatch(initialSnapshot) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [status, setStatus] = useState('reconnecting');
  const [recentBalls, setRecentBalls] = useState(initialSnapshot?.recentBalls || []);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [commentary, setCommentary] = useState([]);
  const [celebration, setCelebration] = useState(null);
  const [nextDeliverySeconds, setNextDeliverySeconds] = useState(DELIVERY_INTERVAL_SECONDS);
  const lastSeq = useRef(initialSnapshot?.lastSeq || 100);
  const retry = useRef(0);

  useEffect(() => {
    if (!initialSnapshot) return;
    setSnapshot((old) => ({ ...(old || {}), ...initialSnapshot }));
    if (initialSnapshot.recentBalls?.length) setRecentBalls(initialSnapshot.recentBalls);
    if (initialSnapshot.lastSeq) lastSeq.current = initialSnapshot.lastSeq;
  }, [initialSnapshot]);

  useEffect(() => {
    api.get('/api/matches/demo/balls?since=0')
      .then(({ data }) => {
        const balls = data.balls || [];
        if (!balls.length) return;
        setRecentBalls(balls.slice(-120));
        lastSeq.current = Math.max(lastSeq.current, balls.at(-1).seq);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNextDeliverySeconds((seconds) => (seconds <= 1 ? DELIVERY_INTERVAL_SECONDS : seconds - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let socket;
    let stopped = false;
    let timer;
    function connect() {
      socket = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${lastSeq.current}`);
      socket.onopen = () => { setStatus('connected'); retry.current = 0; };
      socket.onclose = () => {
        setStatus('reconnecting');
        if (!stopped) {
          const delay = Math.min(15000, 500 * 2 ** retry.current++) + Math.random() * 300;
          timer = setTimeout(connect, delay);
        }
      };
      socket.onerror = () => setStatus('offline');
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === 'ball') {
          if (message.seq <= lastSeq.current) return;
          if (message.seq > lastSeq.current + 1) {
            socket.close();
            return;
          }
          lastSeq.current = message.seq;
          setNextDeliverySeconds(DELIVERY_INTERVAL_SECONDS);
          setRecentBalls((balls) => [...balls.filter((b) => b.seq !== message.seq), message].slice(-120));
          setSnapshot((old) => old ? {
            ...old,
            totalRuns: message.totalRuns,
            wickets: message.totalWickets,
            legalBalls: message.legalBalls,
            innings: message.innings,
            cycleId: message.cycleId,
            target: message.target ?? old.target,
            battingTeam: message.battingTeam || old.battingTeam,
            bowlingTeam: message.bowlingTeam || old.bowlingTeam,
            striker: message.striker || old.striker,
            nonStriker: message.nonStriker || old.nonStriker,
            bowler: message.bowlerStats || old.bowler,
            partnership: message.partnership || old.partnership,
            batters: message.batters || old.batters,
            bowlers: message.bowlers || old.bowlers,
            fallOfWickets: message.fallOfWickets || old.fallOfWickets,
            overRuns: message.overRuns || old.overRuns,
            recentBalls: [...(old.recentBalls || []).filter((b) => b.seq !== message.seq), message].slice(-120)
          } : old);
          if (message.target && message.totalRuns >= message.target) {
            setCelebration({
              title: `${message.battingTeam || 'Australia'} win!`,
              detail: `Target reached: ${message.totalRuns}/${message.totalWickets}`
            });
          }
        } else if (message.type === 'chat') setChat((old) => [...old, message]);
        else if (message.type === 'leaderboard') {
          api.get('/api/matches/demo/leaderboard').then(({ data }) => setLeaderboard(data.leaderboard)).catch(() => {});
        }
        else if (message.type === 'commentary') setCommentary((old) => [...old.filter((item) => item.seq !== message.seq), message].slice(-20));
        else if (message.type === 'innings_end') {
          setCelebration(null);
          setSnapshot((old) => old ? {
          ...old,
          innings: message.nextInnings,
          target: message.target,
          battingTeam: message.battingTeam,
          recentBalls: [],
          striker: null,
          nonStriker: null,
          bowler: null,
          totalRuns: 0,
          wickets: 0,
          legalBalls: 0,
          partnership: { runs: 0, balls: 0 }
          } : old);
        }
        else if (message.type === 'match_end') setCelebration({
          title: message.result?.winner ? `${message.result.winner} win!` : 'Match complete!',
          detail: message.result?.margin || 'The match has finished'
        });
        else if (message.type === 'match_reset') {
          setRecentBalls([]);
          setCelebration(null);
          setSnapshot((old) => old ? { ...old, innings: 1, target: null, battingTeam: 'India', totalRuns: 0, wickets: 0, legalBalls: 0, partnership: { runs: 0, balls: 0 } } : old);
        }
      };
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); socket?.close(); };
  }, []);

  return { snapshot, status, recentBalls, chat, leaderboard, commentary, celebration, nextDeliverySeconds };
}

"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

const artist = song => song?.artist?.name || song?.artists?.[0]?.name || "Artist unavailable";
const time = value => value > 0 ? Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0") : "";

export default function MusicPlayer() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("idle");
  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(-1);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(null);
  const host = useRef(null);
  const current = queue[index];
  const video = current?.videoId;
  const latestQueue = useRef(queue);
  useEffect(() => { latestQueue.current = queue; }, [queue]);

  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  // Keep the provider controls visible and keep player side effects outside state updates.
  useEffect(() => {
    if (!video) return;
    const container = host.current;
    let active = true;
    let player;
    const fail = () => { if (active) setFailed(true); };
    const timeout = setTimeout(fail, 12000);
    const start = () => {
      if (!active || player) return;
      const target = document.createElement("div");
      container.replaceChildren(target);
      try {
        player = new window.YT.Player(target, {
          width: "100%", height: "100%", videoId: video,
          playerVars: { autoplay: 1, controls: 1, origin: window.location.origin },
          events: {
            onReady() {
              clearTimeout(timeout);
              if (active) setFailed(false);
            },
            onError: fail,
            onStateChange(event) {
              if (active && event.data === window.YT.PlayerState.ENDED && index + 1 < latestQueue.current.length) {
                setFailed(false);
                setIndex(index + 1);
              }
            }
          }
        });
      } catch { fail(); }
    };
    let script;
    let owned = false;
    const previous = window.onYouTubeIframeAPIReady;
    const ready = () => {
      try { previous?.(); } finally { start(); }
    };
    if (window.YT?.Player) start();
    else {
      window.onYouTubeIframeAPIReady = ready;
      script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!script) {
        owned = true;
        script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(script);
      }
      script.addEventListener("error", fail);
    }
    return () => {
      active = false;
      clearTimeout(timeout);
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
      if (script) {
        script.removeEventListener("error", fail);
        if (owned && !window.YT?.Player) script.remove();
      }
      player?.destroy?.();
      container.replaceChildren();
    };
  }, [video, index, attempt]);

  async function search(input) {
    const text = input.trim();
    if (!text) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setTerm(text);
    setStatus("loading");
    setResults([]);
    try {
      const res = await fetch("/api/stream?query=" + encodeURIComponent(text), { signal: controller.signal });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!Array.isArray(data) || controller.signal.aborted) throw new Error();
      setResults(data);
      setStatus("ready");
    } catch {
      if (pending.current === controller) setStatus("error");
    } finally {
      clearTimeout(timer);
    }
  }

  function select(next) {
    setFailed(false);
    if (next === index) setAttempt(n => n + 1);
    setIndex(next);
  }

  return (
    <main className={styles.app}>
      <header><span className={styles.mark} aria-hidden="true" />Stable Stream</header>
      <form role="search" onSubmit={e => { e.preventDefault(); search(query); }}>
        <input type="search" value={query} maxLength={200} aria-label="Search songs and artists"
          placeholder="Search songs and artists" onChange={e => setQuery(e.target.value)} />
        <button disabled={!query.trim()}>Search</button>
      </form>
      <div className={styles.columns}>
        <section>
          <h1>{term ? "Results for “" + term + "”" : "Find a song"}</h1>
          <div role="status">
            {status === "idle" && <p>Search by title or artist to start your queue.</p>}
            {status === "loading" && <p>Searching…</p>}
            {status === "ready" && !results.length && <p>No matches. Try another title or artist.</p>}
            {status === "error" && <p>Search is unavailable. <button onClick={() => search(term)}>Try again</button></p>}
          </div>
          <ul>{results.map((song, i) => (
            <li key={song.videoId + "-" + i}>
              <button className={styles.song} aria-label={"Play " + song.name + " by " + artist(song)}
                onClick={() => { setQueue([song]); select(0); }}>
                {song.thumbnails?.[0]?.url && <img src={song.thumbnails[0].url} alt="" width="50" height="50" />}
                <span><b>{song.name}</b><small>{artist(song)}</small></span>
              </button>
              <small>{time(song.duration)}</small>
              <button aria-label={"Add " + song.name + " to queue"} onClick={() => {
                setQueue(existing => [...existing, song]);
                if (!current) select(0);
              }}>+ Queue</button>
            </li>
          ))}</ul>
        </section>
        <aside>
          <h2>Queue <span aria-live="polite">{queue.length}</span></h2>
          {!current ? <p>Queued tracks will appear here.</p> : <>
            <p className={styles.current} aria-live="polite">{current.name} · {artist(current)}</p>
            <div className={styles.player} ref={host} />
            {failed && <p role="alert">This track could not play. <button onClick={() => select(index)}>Retry</button></p>}
            <div className={styles.controls}>
              <button disabled={index < 1} onClick={() => select(index - 1)}>Previous</button>
              <button disabled={index + 1 >= queue.length} onClick={() => select(index + 1)}>Next</button>
              <button onClick={() => { setQueue([]); select(-1); }}>Clear</button>
            </div>
            <ol>{queue.map((song, i) => (
              <li key={song.videoId + "-" + i}>
                <button className={styles.song} aria-current={i === index ? "true" : undefined}
                  onClick={() => select(i)}>{i + 1}<span><b>{song.name}</b><small>{artist(song)}</small></span></button>
              </li>
            ))}</ol>
          </>}
        </aside>
      </div>
    </main>
  );
}

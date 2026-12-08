/* ==========================================================================
   AeroCat MP3 Player — Core Audio, Seeking, Ratings, Recursive Folders & UI
   ========================================================================== */

(() => {
  'use strict';

  const isElectron = Boolean(window.electronAPI && window.electronAPI.isElectron);
  if (isElectron) {
    document.body.classList.add('is-electron');
  }

  const AUDIO_EXT_RE = /\.(mp3|flac|wav|ogg|m4a|aac)$/i;
  const COVER_EXT_RE = /^(cover|folder|front|album)\.(jpg|jpeg|png|webp)$/i;
  const naturalSort = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const RATINGS_STORAGE_KEY = 'aerocat_ratings_v1';

  const STAR_SVG =
    '<svg viewBox="0 0 16 16" width="100%" height="100%" aria-hidden="true"><path d="M8 1.3 10 5.4l4.5.65-3.25 3.16.77 4.48L8 11.58l-4.02 2.11.77-4.48L1.5 6.05 6 5.4 8 1.3Z" fill="currentColor"/></svg>';

  const SPEED_STEPS = [
    { rate: 1.0, label: '1.0×' },
    { rate: 0.85, label: '0.85× Chill' },
    { rate: 0.7, label: '0.70× Turtle' },
    { rate: 1.15, label: '1.15× Peppy' },
  ];

  // Multi-stage "Playing in Another Room" acoustic presets (like the Turtle button!):
  // 0 = Off
  // 1 = Doorway (original open-doorway / next-room TV setting)
  // 2 = Closed Door (24 dB/oct dual low-pass + deeper vocal scoop + diffused hallway reverb)
  // 3 = Through Wall (heavy 24 dB/oct wall crush @ ~420 Hz + -12 dB vocal formant cut — vocals muffled & indistinct!)
  const ROOM_STEPS = [
    {
      name: 'Off',
      tooltip: 'Other Room Acoustics: Off (Click or R → Doorway)',
    },
    {
      name: 'Doorway',
      tooltip: 'Other Room [1/3]: Open Doorway (Click or R → Closed Door)',
      hpfFreq: 300,
      hpfQ: 0.58,
      midFreq: 1850,
      midQ: 0.85,
      midGainDb: -1.8,
      lpf1Freq: 3450,
      lpf1Q: 0.58,
      lpf2Freq: 20000, // Wide open so Stage 1 preserves the exact 12 dB/oct Doorway curve
      lpf2Q: 0.5,
      directGain: 0.68,
      wetGain: 0.25,
      reverbDampFreq: 2650,
    },
    {
      name: 'Closed Door',
      tooltip: 'Other Room [2/3]: Closed Door Down the Hall (Click or R → Through Wall)',
      hpfFreq: 235,
      hpfQ: 0.6,
      midFreq: 1550,
      midQ: 0.75,
      midGainDb: -6.5,
      lpf1Freq: 980,
      lpf1Q: 0.6,
      lpf2Freq: 1120,
      lpf2Q: 0.6,
      directGain: 0.54,
      wetGain: 0.48,
      reverbDampFreq: 1050,
    },
    {
      name: 'Through Wall',
      tooltip: 'Other Room [3/3]: Muffled Through Wall — Crushed Vocals (Click or R → Off)',
      hpfFreq: 140,
      hpfQ: 0.0,
      midFreq: 1450,
      midQ: 0.7,
      midGainDb: -9.5,
      lpf1Freq: 550,
      lpf1Q: -1.2,
      lpf2Freq: 640,
      lpf2Q: -1.2,
      directGain: 0.52,
      wetGain: 0.64,
      reverbDampFreq: 580,
    },
  ];

  const SHELL_THEMES = [
    'shell-pearl',
    'shell-bubble',
    'shell-bondi',
    'shell-grape',
    'shell-mint',
  ];

  const SORT_LABELS = {
    folder: 'Sort: Folder',
    'rating-desc': 'Sort: ★ High',
    'rating-asc': 'Sort: ☆ Low',
    'title-asc': 'Sort: A–Z',
  };

  // -------------------- DOM References --------------------
  const dom = {
    assembly: document.getElementById('player-assembly'),
    catUnit: document.getElementById('cat-unit'),
    catSilhouette: document.getElementById('cat-silhouette-path'),
    catTail: document.getElementById('cat-tail'),
    noseBtn: document.getElementById('cat-nose-btn'),
    eyesOpen: document.getElementById('cat-eyes-open'),
    eyesHappy: document.getElementById('cat-eyes-happy'),
    couplerTab: document.getElementById('coupler-tab'),

    bellyScreen: document.getElementById('belly-screen'),
    screenFolderBadge: document.getElementById('screen-folder-badge'),
    screenFolderText: document.getElementById('screen-folder-text'),
    screenRecursiveTag: document.getElementById('screen-recursive-tag'),
    roomBadge: document.getElementById('room-badge'),
    roomBadgeText: document.getElementById('room-badge-text'),
    speedBadge: document.getElementById('speed-badge'),
    trackIndexBadge: document.getElementById('track-index-badge'),
    screenStage: document.getElementById('screen-stage'),
    viewVisualizer: document.getElementById('view-visualizer'),
    viewCover: document.getElementById('view-cover'),
    visCanvas: document.getElementById('visualizer-canvas'),
    visTrackTitle: document.getElementById('vis-track-title'),
    visTrackMeta: document.getElementById('vis-track-meta'),
    visRatingBar: document.getElementById('vis-rating-bar'),
    coverImg: document.getElementById('cover-art-img'),
    coverTitle: document.getElementById('cover-track-title'),
    coverArtist: document.getElementById('cover-track-artist'),
    coverPath: document.getElementById('cover-track-path'),
    coverRatingBar: document.getElementById('cover-rating-bar'),
    pawModeBtn: document.getElementById('paw-mode-btn'),

    timeCurrent: document.getElementById('time-current'),
    timeTotal: document.getElementById('time-total'),
    seekWrap: document.querySelector('.aero-seek-wrap'),
    seekSlider: document.getElementById('seek-slider'),
    seekFill: document.getElementById('seek-fill'),

    btnMute: document.getElementById('btn-mute'),
    volWave1: document.getElementById('vol-wave-1'),
    volWave2: document.getElementById('vol-wave-2'),
    volumeSlider: document.getElementById('volume-slider'),
    volFill: document.getElementById('vol-fill'),

    btnPrev: document.getElementById('btn-prev'),
    btnPlay: document.getElementById('btn-play'),
    btnPause: document.getElementById('btn-pause'),
    btnStop: document.getElementById('btn-stop'),
    btnNext: document.getElementById('btn-next'),
    btnTurtle: document.getElementById('btn-turtle'),
    btnOtherRoom: document.getElementById('btn-other-room'),

    playlistDeck: document.getElementById('playlist-deck'),
    btnOpenFolder: document.getElementById('btn-open-folder'),
    btnAddFolder: document.getElementById('btn-add-folder'),
    btnShuffle: document.getElementById('btn-shuffle'),
    btnRepeat: document.getElementById('btn-repeat'),
    repeatOneDot: document.getElementById('repeat-one-dot'),
    btnSortMenu: document.getElementById('btn-sort-menu'),
    sortModeLabel: document.getElementById('sort-mode-label'),
    sortPopover: document.getElementById('sort-popover'),
    minRatingPills: document.getElementById('min-rating-pills'),
    btnDemoReset: document.getElementById('btn-demo-reset'),
    btnCloseDeck: document.getElementById('btn-close-deck'),

    btnFolderTree: document.getElementById('btn-folder-tree'),
    activeFolderLabel: document.getElementById('active-folder-label'),
    activeFolderCount: document.getElementById('active-folder-count'),
    btnRecursiveToggle: document.getElementById('btn-recursive-toggle'),
    folderBreadcrumbs: document.getElementById('folder-breadcrumbs'),
    folderTreePopover: document.getElementById('folder-tree-popover'),
    trackList: document.getElementById('track-list'),
    deckFooterHint: document.getElementById('deck-footer-hint'),

    dirPickerReplace: document.getElementById('dir-picker-replace'),
    dirPickerAppend: document.getElementById('dir-picker-append'),
    dropOverlay: document.getElementById('drop-overlay'),

    shellSelect: document.getElementById('shell-select'),
    backdropSelect: document.getElementById('backdrop-select'),
    btnShellCycle: document.getElementById('btn-shell-cycle'),
    btnWinHelp: document.getElementById('btn-win-help'),
    winGuideModal: document.getElementById('win-guide-modal'),
    btnCloseGuide: document.getElementById('btn-close-guide'),

    btnWinPin: document.getElementById('btn-win-pin'),
    btnWinMin: document.getElementById('btn-win-min'),
    btnWinClose: document.getElementById('btn-win-close'),

    audio: document.getElementById('audio-el'),
  };

  // -------------------- Application State --------------------
  const state = {
    allTracks: [],           // Master list of all loaded track objects
    folderNodes: new Map(),  // folderPath -> { path, name, depth, directCount, recursiveCount }
    rootFolders: [],         // Top-level folder names
    selectedFolder: '',      // '' means All Loaded Roots, otherwise 'Root' or 'Root/Sub'
    includeSubfolders: true, // Recursive inclusion from higher folder levels (ON by default)

    ratings: {},             // ratingKey -> integer 1..5
    sortMode: 'folder',      // 'folder' | 'rating-desc' | 'rating-asc' | 'title-asc'
    minRatingFilter: 0,      // 0 | 1 | 3 | 4 | 5

    filteredTracks: [],      // Active playlist matching selectedFolder + rating filter, sorted
    currentTrackId: null,
    isPlaying: false,
    isPaused: false,

    shuffle: false,
    shuffleOrder: [],
    repeatMode: 'all',       // 'off' | 'all' | 'one'
    speedIdx: 0,
    roomIdx: 0,              // 0: Off | 1: Doorway | 2: Closed Door | 3: Through Wall

    screenMode: 'visualizer', // 'visualizer' | 'cover'
    showRemainingTime: false,
    isSeeking: false,
    pendingSeekRatio: null,

    volume: 0.82,
    muted: false,
    deckOpen: true,
    usingDemoLibrary: true,
    shellIndex: 0,
  };

  let nextTrackUid = 1;
  let activeLoadToken = 0;
  const generatedFallbacks = new Map();

  // -------------------- Utility Formatting --------------------
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function cleanTitleFromFilename(fileName) {
    return fileName
      .replace(AUDIO_EXT_RE, '')
      .replace(/^\d+\s*[-._)]\s*/, '')
      .trim() || fileName;
  }

  function splitRelPath(relPath) {
    const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/').filter(Boolean);
    const fileName = parts.pop() || 'Track.mp3';
    const folderPath = parts.join('/');
    return { folderPath, folderParts: parts, fileName };
  }

  // -------------------- Persistent 5-Star Ratings System --------------------
  function getTrackRatingKey(track) {
    if (track.absPath) {
      return `abs:${String(track.absPath).replace(/\\/g, '/').toLowerCase()}`;
    }
    return `rel:${String(track.relPath || track.fileName).toLowerCase()}`;
  }

  function getTrackRating(track) {
    if (!track) return 0;
    const val = state.ratings[track.ratingKey];
    return Number.isInteger(val) && val >= 1 && val <= 5 ? val : 0;
  }

  async function loadPersistedRatings() {
    let combined = {};
    try {
      const localRaw = localStorage.getItem(RATINGS_STORAGE_KEY);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (parsed && typeof parsed === 'object') combined = { ...parsed };
      }
    } catch {
      // ignore storage errors
    }

    if (isElectron && window.electronAPI.loadRatings) {
      try {
        const diskRatings = await window.electronAPI.loadRatings();
        if (diskRatings && typeof diskRatings === 'object') {
          combined = { ...combined, ...diskRatings };
        }
      } catch {
        // ignore ipc errors
      }
    }

    state.ratings = combined;
  }

  function persistRatings() {
    try {
      localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(state.ratings));
    } catch {
      // ignore
    }
    if (isElectron && window.electronAPI.saveRatings) {
      window.electronAPI.saveRatings(state.ratings).catch(() => {});
    }
  }

  function setTrackRating(track, stars) {
    if (!track) return;
    const current = getTrackRating(track);
    // Clicking the exact same star count again toggles/clears rating to 0
    const nextStars = current === stars ? 0 : Math.max(0, Math.min(5, stars));
    if (nextStars === 0) {
      delete state.ratings[track.ratingKey];
    } else {
      state.ratings[track.ratingKey] = nextStars;
    }
    persistRatings();
    playStarChime(nextStars);

    // If sorted or filtered by rating, re-sort/filter immediately; otherwise update stars in-place
    if (state.sortMode.startsWith('rating-') || state.minRatingFilter > 0) {
      recomputeActivePlaylist({ preserveCurrent: true, autoSelectFirst: false });
    } else {
      updateTrackRowInDom(track);
    }

    if (track.id === state.currentTrackId) {
      syncScreenRatingWidgets(track);
    }
  }

  function buildScreenRatingButtons(container) {
    container.innerHTML = '';
    // Stop propagation so clicking stars on the screen doesn't toggle Visualizer/Cover view!
    container.addEventListener('click', (ev) => ev.stopPropagation());

    for (let i = 1; i <= 5; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'star-btn';
      btn.dataset.star = String(i);
      btn.title = `Rate ${i} star${i > 1 ? 's' : ''} (click again to clear)`;
      btn.setAttribute('aria-label', `Rate ${i} star${i > 1 ? 's' : ''}`);
      btn.innerHTML = STAR_SVG;

      btn.addEventListener('mouseenter', () => {
        previewStars(container, '.star-btn', i);
      });
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const current = getCurrentTrack();
        if (current) setTrackRating(current, i);
      });
      container.appendChild(btn);
    }

    container.addEventListener('mouseleave', () => {
      clearStarPreview(container, '.star-btn');
    });
  }

  function syncScreenRatingWidgets(track) {
    const stars = getTrackRating(track);
    for (const container of [dom.visRatingBar, dom.coverRatingBar]) {
      if (!container) continue;
      const btns = container.querySelectorAll('.star-btn');
      btns.forEach((btn, idx) => {
        btn.classList.toggle('lit', idx + 1 <= stars);
      });
    }
  }

  function createRowStarsWidget(track) {
    const rating = getTrackRating(track);
    const wrap = document.createElement('span');
    wrap.className = `row-stars${rating > 0 ? ' has-rating' : ''}`;
    wrap.addEventListener('click', (ev) => ev.stopPropagation());

    for (let i = 1; i <= 5; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `row-star-btn${i <= rating ? ' lit' : ''}`;
      btn.title = `Rate "${track.title}" ${i}★`;
      btn.innerHTML = STAR_SVG;

      btn.addEventListener('mouseenter', () => {
        previewStars(wrap, '.row-star-btn', i);
      });
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setTrackRating(track, i);
      });
      wrap.appendChild(btn);
    }

    wrap.addEventListener('mouseleave', () => {
      clearStarPreview(wrap, '.row-star-btn');
    });

    return wrap;
  }

  function previewStars(container, selector, hoverStar) {
    container.querySelectorAll(selector).forEach((btn, idx) => {
      btn.classList.toggle('preview-lit', idx + 1 <= hoverStar);
    });
  }

  function clearStarPreview(container, selector) {
    container.querySelectorAll(selector).forEach((btn) => {
      btn.classList.remove('preview-lit');
    });
  }

  // -------------------- Procedural Glossy Fallback Cover Art --------------------
  function getProceduralCover(seedText) {
    if (generatedFallbacks.has(seedText)) return generatedFallbacks.get(seedText);
    let hash = 0;
    for (let i = 0; i < seedText.length; i++) {
      hash = (hash * 31 + seedText.charCodeAt(i)) | 0;
    }
    const hue1 = Math.abs(hash) % 360;
    const hue2 = (hue1 + 52) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="hsl(${hue1}, 88%, 78%)"/>
          <stop offset="100%" stop-color="hsl(${hue2}, 78%, 56%)"/>
        </linearGradient>
        <radialGradient id="orb" cx="38%" cy="32%" r="60%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
          <stop offset="45%" stop-color="hsl(${(hue1 + 180) % 360}, 90%, 82%)" stop-opacity="0.65"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0.15"/>
        </radialGradient>
      </defs>
      <rect width="160" height="160" fill="url(#g)"/>
      <circle cx="80" cy="84" r="46" fill="url(#orb)" stroke="rgba(255,255,255,0.7)" stroke-width="2"/>
      <text x="80" y="95" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="38" fill="rgba(45,33,77,0.72)">♪</text>
    </svg>`;
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    generatedFallbacks.set(seedText, url);
    return url;
  }

  // -------------------- Pure-JS ID3v2.2 / v2.3 / v2.4 Parser --------------------
  function readSyncSafeInt(bytes, offset) {
    return (
      ((bytes[offset] & 0x7f) << 21) |
      ((bytes[offset + 1] & 0x7f) << 14) |
      ((bytes[offset + 2] & 0x7f) << 7) |
      (bytes[offset + 3] & 0x7f)
    );
  }

  function readUInt32BE(bytes, offset) {
    return (
      bytes[offset] * 0x1000000 +
      ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
    );
  }

  function decodeId3Text(bytes) {
    if (!bytes || bytes.length === 0) return '';
    const enc = bytes[0];
    const body = bytes.subarray(1);
    let str = '';
    try {
      if (enc === 0) {
        str = new TextDecoder('iso-8859-1').decode(body);
      } else if (enc === 1) {
        str = new TextDecoder('utf-16').decode(body);
      } else if (enc === 2) {
        str = new TextDecoder('utf-16be').decode(body);
      } else {
        str = new TextDecoder('utf-8').decode(body);
      }
    } catch {
      str = new TextDecoder('utf-8', { fatal: false }).decode(body);
    }
    return str.replace(/\0+/g, '').trim();
  }

  function parseApicFrame(bytes, isV22) {
    if (!bytes || bytes.length < 6) return null;
    const enc = bytes[0];
    let pos = 1;
    let mime = 'image/jpeg';

    if (isV22) {
      const fmt = String.fromCharCode(bytes[1], bytes[2], bytes[3]).toLowerCase();
      mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
      pos = 4;
    } else {
      let mimeEnd = pos;
      while (mimeEnd < bytes.length && bytes[mimeEnd] !== 0) mimeEnd++;
      const rawMime = new TextDecoder('iso-8859-1').decode(bytes.subarray(pos, mimeEnd)).trim();
      if (rawMime) mime = rawMime.includes('/') ? rawMime : `image/${rawMime}`;
      pos = mimeEnd + 1;
    }

    pos += 1;
    if (pos >= bytes.length) return null;

    if (enc === 1 || enc === 2) {
      while (pos + 1 < bytes.length && !(bytes[pos] === 0 && bytes[pos + 1] === 0)) {
        pos += 2;
      }
      pos += 2;
    } else {
      while (pos < bytes.length && bytes[pos] !== 0) {
        pos += 1;
      }
      pos += 1;
    }

    if (pos >= bytes.length) return null;
    const imgBytes = bytes.subarray(pos);
    if (imgBytes.length < 16) return null;
    const blob = new Blob([imgBytes], { type: mime });
    return URL.createObjectURL(blob);
  }

  function parseId3TagFromBuffer(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (bytes.length < 10) return null;
    if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return null;
    }

    const version = bytes[3];
    const flags = bytes[5];
    const tagSize = readSyncSafeInt(bytes, 6);
    const limit = Math.min(bytes.length, 10 + tagSize);

    let offset = 10;
    if ((flags & 0x40) !== 0 && offset + 4 < limit) {
      const extSize = version === 4 ? readSyncSafeInt(bytes, offset) : readUInt32BE(bytes, offset);
      offset += extSize;
    }

    const meta = {};
    const isV22 = version === 2;

    while (offset + (isV22 ? 6 : 10) <= limit) {
      if (bytes[offset] === 0) break;

      let frameId;
      let frameSize;
      let headerLen;

      if (isV22) {
        frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2]);
        frameSize = (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5];
        headerLen = 6;
      } else {
        frameId = String.fromCharCode(
          bytes[offset],
          bytes[offset + 1],
          bytes[offset + 2],
          bytes[offset + 3]
        );
        frameSize = version === 4
          ? readSyncSafeInt(bytes, offset + 4)
          : readUInt32BE(bytes, offset + 4);
        headerLen = 10;
      }

      if (frameSize <= 0 || offset + headerLen + frameSize > limit) break;
      const payload = bytes.subarray(offset + headerLen, offset + headerLen + frameSize);

      if (frameId === 'TIT2' || frameId === 'TT2') {
        meta.title = decodeId3Text(payload);
      } else if (frameId === 'TPE1' || frameId === 'TP1') {
        meta.artist = decodeId3Text(payload);
      } else if (frameId === 'TALB' || frameId === 'TAL') {
        meta.album = decodeId3Text(payload);
      } else if ((frameId === 'APIC' || frameId === 'PIC') && !meta.coverUrl) {
        meta.coverUrl = parseApicFrame(payload, isV22);
      }

      offset += headerLen + frameSize;
    }

    return meta;
  }

  async function hydrateTrackMetadata(track) {
    if (track.metaLoaded) return track;
    track.metaLoaded = true;

    try {
      let rawBytes = null;
      if (track.fileObj) {
        const slice = track.fileObj.slice(0, 262144);
        rawBytes = new Uint8Array(await slice.arrayBuffer());
      } else if (isElectron && track.absPath) {
        const buf = await window.electronAPI.readId3Slice(track.absPath, 262144);
        if (buf) rawBytes = new Uint8Array(buf);
      } else if (track.url) {
        const res = await fetch(track.url, {
          headers: { Range: 'bytes=0-262143' },
        });
        if (res.ok) {
          rawBytes = new Uint8Array(await res.arrayBuffer());
        }
      }

      if (rawBytes) {
        const parsed = parseId3TagFromBuffer(rawBytes);
        if (parsed) {
          if (parsed.title) track.title = parsed.title;
          if (parsed.artist) track.artist = parsed.artist;
          if (parsed.album) track.album = parsed.album;
          if (parsed.coverUrl) {
            track.coverUrl = parsed.coverUrl;
            track.ownsCoverBlob = true;
          }
        }
      }
    } catch {
      // Keep clean filename fallback
    }

    if (!track.coverUrl) {
      track.coverUrl = track.folderCoverUrl || getProceduralCover(track.folderPath || track.title);
    }

    updateTrackRowInDom(track);
    if (track.id === state.currentTrackId) {
      renderNowPlayingMeta(track);
    }
    return track;
  }

  // -------------------- Folder Hierarchy, Sorting & Recursive Playlist Builder --------------------
  function createTrackRecord(raw) {
    const { folderPath, folderParts, fileName } = splitRelPath(raw.relPath || raw.fileName);
    const leafFolder = folderParts[folderParts.length - 1] || 'Music';
    const relFull = folderPath ? `${folderPath}/${fileName}` : fileName;
    const rec = {
      id: `trk-${nextTrackUid++}`,
      relPath: relFull,
      folderPath,
      folderParts,
      fileName,
      title: raw.title || cleanTitleFromFilename(fileName),
      artist: raw.artist || '',
      album: raw.album || leafFolder,
      duration: Number.isFinite(raw.durationHint) ? raw.durationHint : 0,
      url: raw.url || (raw.fileObj ? URL.createObjectURL(raw.fileObj) : ''),
      blobAudioUrl: null,
      ownsAudioBlob: Boolean(!raw.url && raw.fileObj),
      fileObj: raw.fileObj || null,
      absPath: raw.absPath || null,
      folderCoverUrl: raw.folderCoverUrl || null,
      coverUrl: null,
      ownsCoverBlob: false,
      metaLoaded: false,
      ratingKey: '',
    };
    rec.ratingKey = getTrackRatingKey(rec);
    return rec;
  }

  function disposeTrackResources(tracks) {
    for (const t of tracks) {
      if (t.ownsAudioBlob && t.url) URL.revokeObjectURL(t.url);
      if (t.blobAudioUrl) URL.revokeObjectURL(t.blobAudioUrl);
      if (t.ownsCoverBlob && t.coverUrl) URL.revokeObjectURL(t.coverUrl);
    }
  }

  function compareFolderOrder(a, b) {
    const fCmp = naturalSort.compare(a.folderPath, b.folderPath);
    if (fCmp !== 0) return fCmp;
    return naturalSort.compare(a.fileName, b.fileName);
  }

  function sortPlaylistTracks(tracks) {
    const copy = tracks.slice();
    if (state.sortMode === 'rating-desc') {
      copy.sort((a, b) => {
        const diff = getTrackRating(b) - getTrackRating(a);
        return diff !== 0 ? diff : compareFolderOrder(a, b);
      });
    } else if (state.sortMode === 'rating-asc') {
      copy.sort((a, b) => {
        const diff = getTrackRating(a) - getTrackRating(b);
        return diff !== 0 ? diff : compareFolderOrder(a, b);
      });
    } else if (state.sortMode === 'title-asc') {
      copy.sort((a, b) => {
        const tCmp = naturalSort.compare(a.title, b.title);
        return tCmp !== 0 ? tCmp : compareFolderOrder(a, b);
      });
    } else {
      copy.sort(compareFolderOrder);
    }
    return copy;
  }

  function rebuildFolderTree() {
    state.folderNodes.clear();
    const rootsSet = new Set();

    state.allTracks.sort(compareFolderOrder);

    for (const track of state.allTracks) {
      const parts = track.folderParts;
      if (parts.length > 0) {
        rootsSet.add(parts[0]);
      }

      let accum = '';
      for (let i = 0; i < parts.length; i++) {
        accum = i === 0 ? parts[0] : `${accum}/${parts[i]}`;
        if (!state.folderNodes.has(accum)) {
          state.folderNodes.set(accum, {
            path: accum,
            name: parts[i],
            depth: i,
            directCount: 0,
            recursiveCount: 0,
          });
        }
        const node = state.folderNodes.get(accum);
        node.recursiveCount += 1;
        if (i === parts.length - 1) {
          node.directCount += 1;
        }
      }
    }

    state.rootFolders = Array.from(rootsSet).sort(naturalSort.compare);

    if (state.selectedFolder && !state.folderNodes.has(state.selectedFolder)) {
      state.selectedFolder = state.rootFolders.length === 1 ? state.rootFolders[0] : '';
    } else if (!state.selectedFolder && state.rootFolders.length === 1) {
      state.selectedFolder = state.rootFolders[0];
    }
  }

  function trackMatchesFolderScope(track, folderScope, recursive) {
    if (!folderScope) {
      return recursive ? true : track.folderParts.length <= 1;
    }
    if (track.folderPath === folderScope) {
      return true;
    }
    if (recursive && track.folderPath.startsWith(`${folderScope}/`)) {
      return true;
    }
    return false;
  }

  function recomputeActivePlaylist({ preserveCurrent = true, autoSelectFirst = false } = {}) {
    const folderScoped = state.allTracks.filter(
      (t) =>
        trackMatchesFolderScope(t, state.selectedFolder, state.includeSubfolders) &&
        getTrackRating(t) >= state.minRatingFilter
    );

    state.filteredTracks = sortPlaylistTracks(folderScoped);

    rebuildShuffleOrder();

    const stillHasCurrent = preserveCurrent && state.filteredTracks.some((t) => t.id === state.currentTrackId);
    if (!stillHasCurrent && (autoSelectFirst || !state.currentTrackId)) {
      state.currentTrackId = state.filteredTracks[0] ? state.filteredTracks[0].id : null;
    }

    renderSortControls();
    renderFolderNavigation();
    renderTrackList();
    updateScreenBadges();

    const current = getCurrentTrack();
    if (current) {
      renderNowPlayingMeta(current);
    } else if (state.filteredTracks.length === 0) {
      renderEmptyScreen();
    }

    hydratePlaylistBatch(state.filteredTracks);
  }

  async function hydratePlaylistBatch(tracks) {
    for (const t of tracks.slice(0, 40)) {
      if (!t.metaLoaded) {
        await hydrateTrackMetadata(t);
      }
    }
  }

  function rebuildShuffleOrder() {
    const ids = state.filteredTracks.map((t) => t.id);
    if (state.shuffle && ids.length > 1) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      if (state.currentTrackId) {
        const idx = ids.indexOf(state.currentTrackId);
        if (idx > 0) {
          ids.splice(idx, 1);
          ids.unshift(state.currentTrackId);
        }
      }
    }
    state.shuffleOrder = ids;
  }

  function getCurrentTrack() {
    return state.allTracks.find((t) => t.id === state.currentTrackId) || null;
  }

  function renderSortControls() {
    const baseLabel = SORT_LABELS[state.sortMode] || 'Sort: Folder';
    const filterSuffix = state.minRatingFilter > 0 ? ` (${state.minRatingFilter}★+)` : '';
    dom.sortModeLabel.textContent = `${baseLabel}${filterSuffix}`;

    const isCustom = state.sortMode !== 'folder' || state.minRatingFilter > 0;
    dom.btnSortMenu.classList.toggle('sort-active', isCustom);

    dom.sortPopover.querySelectorAll('.sort-opt-btn').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.sort === state.sortMode);
    });

    dom.minRatingPills.querySelectorAll('.min-star-pill').forEach((pill) => {
      pill.classList.toggle('active', Number(pill.dataset.minStars) === state.minRatingFilter);
    });
  }

  // -------------------- Rendering Folder UI & Lined Track List --------------------
  function renderFolderNavigation() {
    const scope = state.selectedFolder;
    const node = scope ? state.folderNodes.get(scope) : null;
    const activeCount = state.filteredTracks.length;

    dom.activeFolderLabel.textContent = node ? node.name : (state.rootFolders[0] || 'All Music Folders');
    dom.activeFolderCount.textContent = String(activeCount);

    dom.btnRecursiveToggle.classList.toggle('active', state.includeSubfolders);
    dom.btnRecursiveToggle.setAttribute('aria-pressed', String(state.includeSubfolders));

    dom.btnDemoReset.classList.toggle('hidden', state.usingDemoLibrary);

    dom.folderBreadcrumbs.innerHTML = '';
    const showAllRoot = state.rootFolders.length > 1;
    const segments = scope ? scope.split('/') : [];

    if (showAllRoot || segments.length > 1) {
      if (showAllRoot) {
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = `crumb-btn${scope === '' ? ' current' : ''}`;
        allBtn.textContent = `All (${state.allTracks.length})`;
        allBtn.addEventListener('click', () => selectFolderLevel(''));
        dom.folderBreadcrumbs.appendChild(allBtn);
      }

      let pathSoFar = '';
      segments.forEach((seg, idx) => {
        pathSoFar = idx === 0 ? seg : `${pathSoFar}/${seg}`;
        if (idx > 0 || showAllRoot) {
          const sep = document.createElement('span');
          sep.className = 'crumb-sep';
          sep.textContent = '▸';
          dom.folderBreadcrumbs.appendChild(sep);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        const targetPath = pathSoFar;
        const isLast = idx === segments.length - 1;
        btn.className = `crumb-btn${isLast ? ' current' : ''}`;
        const n = state.folderNodes.get(targetPath);
        btn.textContent = n && !isLast ? `${seg} (${n.recursiveCount})` : seg;
        btn.title = isLast
          ? `Current folder: ${targetPath}`
          : `Go up to "${targetPath}" (recursively includes ${n ? n.recursiveCount : ''} tracks)`;
        btn.addEventListener('click', () => selectFolderLevel(targetPath));
        dom.folderBreadcrumbs.appendChild(btn);
      });
    }

    dom.folderTreePopover.innerHTML = '';
    if (state.rootFolders.length > 1) {
      dom.folderTreePopover.appendChild(
        buildTreeOption({
          path: '',
          label: 'All Loaded Folders',
          depth: 0,
          countLabel: `${state.allTracks.length} total`,
        })
      );
    }

    const sortedNodes = Array.from(state.folderNodes.values()).sort((a, b) =>
      naturalSort.compare(a.path, b.path)
    );
    for (const item of sortedNodes) {
      const subDiff = item.recursiveCount - item.directCount;
      const countLabel = state.includeSubfolders
        ? (subDiff > 0 ? `${item.recursiveCount} (${item.directCount}+${subDiff} sub)` : `${item.recursiveCount}`)
        : `${item.directCount} direct`;
      dom.folderTreePopover.appendChild(
        buildTreeOption({
          path: item.path,
          label: item.name,
          depth: state.rootFolders.length > 1 ? item.depth + 1 : item.depth,
          countLabel,
        })
      );
    }

    const folderCount = state.folderNodes.size;
    const filterNote = state.minRatingFilter > 0 ? ` • Filter ${state.minRatingFilter}★+` : '';
    dom.deckFooterHint.textContent = state.includeSubfolders
      ? `${activeCount} MP3${activeCount === 1 ? '' : 's'} across ${Math.max(1, folderCount)} folder level${folderCount === 1 ? '' : 's'}${filterNote}`
      : `${activeCount} MP3${activeCount === 1 ? '' : 's'} in direct folder${filterNote}`;
  }

  function buildTreeOption({ path, label, depth, countLabel }) {
    const btn = document.createElement('button');
    const isSel = state.selectedFolder === path;
    btn.type = 'button';
    btn.className = `tree-node-btn${isSel ? ' selected' : ''}`;
    btn.style.paddingLeft = `${8 + depth * 14}px`;

    const left = document.createElement('span');
    left.className = 'tree-node-left';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'svg-folder-mini';
    iconWrap.style.display = 'inline-flex';
    iconWrap.innerHTML = isSel
      ? '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M1.4 4.2A1.4 1.4 0 0 1 2.8 2.8h3l1.3 1.4h5.6a1.4 1.4 0 0 1 1.4 1.4v1.1H2.8L1.4 12V4.2Zm1.9 3.6h11.3l-1.4 5.3a1.3 1.3 0 0 1-1.3 1H2.7a1.1 1.1 0 0 1-1.1-1.4l1.7-4.9Z" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M1.5 4.2A1.5 1.5 0 0 1 3 2.7h3.1l1.4 1.5h5.5a1.5 1.5 0 0 1 1.5 1.5v6a1.6 1.6 0 0 1-1.6 1.6H3.1a1.6 1.6 0 0 1-1.6-1.6V4.2Z" fill="currentColor"/></svg>';

    const name = document.createElement('span');
    name.className = 'tree-node-name';
    name.textContent = label;

    left.append(iconWrap, name);

    const meta = document.createElement('span');
    meta.className = 'tree-node-meta';
    meta.textContent = countLabel;

    btn.append(left, meta);
    btn.addEventListener('click', () => {
      selectFolderLevel(path);
      dom.folderTreePopover.classList.add('hidden');
    });
    return btn;
  }

  function selectFolderLevel(folderPath) {
    state.selectedFolder = folderPath;
    recomputeActivePlaylist({ preserveCurrent: true, autoSelectFirst: false });
  }

  function renderTrackList() {
    dom.trackList.innerHTML = '';
    const scopePrefix = state.selectedFolder ? `${state.selectedFolder}/` : '';

    state.filteredTracks.forEach((track) => {
      const li = document.createElement('li');
      li.className = `track-row${track.id === state.currentTrackId ? ' active' : ''}`;
      li.dataset.trackId = track.id;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(track.id === state.currentTrackId));

      const note = document.createElement('span');
      note.className = 'track-note';
      note.textContent = track.id === state.currentTrackId && state.isPlaying ? '♫' : '♪';

      const nameWrap = document.createElement('span');
      nameWrap.className = 'track-name-wrap';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'track-title-span';
      titleSpan.textContent = track.artist ? `${track.title} — ${track.artist}` : track.title;
      nameWrap.appendChild(titleSpan);

      let relSub = '';
      if (state.selectedFolder && track.folderPath.startsWith(scopePrefix)) {
        relSub = track.folderPath.slice(scopePrefix.length);
      } else if (!state.selectedFolder && track.folderPath) {
        relSub = track.folderPath;
      }

      if (relSub) {
        const chip = document.createElement('span');
        chip.className = 'track-subfolder-chip';
        chip.textContent = relSub;
        chip.title = `Subfolder: ${track.folderPath} (click to filter to this subfolder)`;
        chip.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectFolderLevel(track.folderPath);
        });
        nameWrap.appendChild(chip);
      }

      const starsEl = createRowStarsWidget(track);

      const dur = document.createElement('span');
      dur.className = 'track-dur';
      dur.textContent = track.duration > 0 ? formatTime(track.duration) : '';

      li.append(note, nameWrap, starsEl, dur);
      li.addEventListener('click', () => {
        playTrackById(track.id);
      });

      dom.trackList.appendChild(li);
    });

    const minRows = 8;
    const padCount = Math.max(0, minRows - state.filteredTracks.length);
    for (let i = 0; i < padCount; i++) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'track-row empty-line';
      emptyLi.setAttribute('aria-hidden', 'true');
      const note = document.createElement('span');
      note.className = 'track-note';
      note.textContent = '♪';
      const msg = document.createElement('span');
      msg.className = 'track-title-span';
      if (state.filteredTracks.length === 0 && i === 0) {
        msg.textContent =
          state.minRatingFilter > 0
            ? `No ${state.minRatingFilter}★+ tracks in this folder — lower star filter`
            : 'No MP3s in direct folder — enable Subfolders or open folder';
      }
      emptyLi.append(note, msg);
      dom.trackList.appendChild(emptyLi);
    }
  }

  function updateTrackRowInDom(track) {
    const row = dom.trackList.querySelector(`[data-track-id="${track.id}"]`);
    if (!row) return;
    const titleSpan = row.querySelector('.track-title-span');
    if (titleSpan) {
      titleSpan.textContent = track.artist ? `${track.title} — ${track.artist}` : track.title;
    }
    const durSpan = row.querySelector('.track-dur');
    if (durSpan && track.duration > 0) {
      durSpan.textContent = formatTime(track.duration);
    }
    const starsWrap = row.querySelector('.row-stars');
    if (starsWrap) {
      const rating = getTrackRating(track);
      starsWrap.classList.toggle('has-rating', rating > 0);
      starsWrap.querySelectorAll('.row-star-btn').forEach((btn, idx) => {
        btn.classList.toggle('lit', idx + 1 <= rating);
      });
    }
  }

  function highlightActiveRow() {
    const rows = dom.trackList.querySelectorAll('.track-row[data-track-id]');
    rows.forEach((row) => {
      const active = row.dataset.trackId === state.currentTrackId;
      row.classList.toggle('active', active);
      row.setAttribute('aria-selected', String(active));
      const note = row.querySelector('.track-note');
      if (note) {
        note.textContent = active && state.isPlaying ? '♫' : '♪';
      }
      if (active) {
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  // -------------------- Belly Screen Rendering --------------------
  function updateScreenBadges() {
    const scopeName = state.selectedFolder
      ? state.selectedFolder.split('/').slice(-2).join(' ▸ ')
      : (state.rootFolders[0] || 'All Folders');
    dom.screenFolderText.textContent = scopeName;
    dom.screenRecursiveTag.classList.toggle('hidden', !state.includeSubfolders);

    const idx = state.filteredTracks.findIndex((t) => t.id === state.currentTrackId);
    const total = state.filteredTracks.length;
    dom.trackIndexBadge.textContent = total > 0 ? `${idx >= 0 ? idx + 1 : 1} / ${total}` : '0 / 0';

    const speedObj = SPEED_STEPS[state.speedIdx];
    dom.speedBadge.textContent = speedObj.label;
    dom.speedBadge.classList.toggle('hidden', speedObj.rate === 1.0);

    if (dom.roomBadge) {
      const roomObj = ROOM_STEPS[state.roomIdx];
      dom.roomBadge.classList.toggle('hidden', state.roomIdx === 0);
      dom.roomBadge.dataset.level = String(state.roomIdx);
      if (dom.roomBadgeText && state.roomIdx > 0) {
        dom.roomBadgeText.textContent = roomObj.name;
      }
    }
  }

  function renderNowPlayingMeta(track) {
    dom.visTrackTitle.textContent = track.title || 'Untitled Track';
    const subParts = [];
    if (track.artist) subParts.push(track.artist);
    if (track.album) subParts.push(track.album);
    else if (track.folderPath) subParts.push(track.folderPath);
    dom.visTrackMeta.textContent = subParts.join(' • ') || track.relPath;

    dom.coverTitle.textContent = track.title || 'Untitled Track';
    dom.coverArtist.textContent = track.artist
      ? (track.album ? `${track.artist} • ${track.album}` : track.artist)
      : (track.album || 'Folder Track');
    dom.coverPath.textContent = track.folderPath || 'Root';
    dom.coverImg.src = track.coverUrl || getProceduralCover(track.folderPath || track.title);

    syncScreenRatingWidgets(track);
    updateScreenBadges();
  }

  function renderEmptyScreen() {
    dom.visTrackTitle.textContent = state.minRatingFilter > 0 ? 'No Matching Rated Songs' : 'Open an MP3 Folder';
    dom.visTrackMeta.textContent = state.minRatingFilter > 0
      ? `No ${state.minRatingFilter}★+ songs in this folder`
      : 'Click folder icon or drop any folder onto AeroCat';
    dom.coverTitle.textContent = 'No Tracks in Scope';
    dom.coverArtist.textContent = 'Adjust star filter or select a higher folder';
    dom.coverPath.textContent = 'Empty Scope';
    syncScreenRatingWidgets(null);
  }

  function toggleScreenMode() {
    state.screenMode = state.screenMode === 'visualizer' ? 'cover' : 'visualizer';
    dom.viewVisualizer.classList.toggle('active', state.screenMode === 'visualizer');
    dom.viewCover.classList.toggle('active', state.screenMode === 'cover');
    dom.bellyScreen.classList.toggle('cover-mode-active', state.screenMode === 'cover');
  }

  // -------------------- Audio Engine, Multi-Stage "Other Room" DSP & Visualizer --------------------
  let audioCtx = null;
  let analyser = null;
  let roomNodes = null;
  let freqData = null;
  let timeData = null;
  let mediaSourceConnected = false;

  // Synthesize a warm, natural domestic room + open doorway stereo Impulse Response
  // (~12ms travel pre-delay, realistic early wall/frame reflections, soft 0.44s damped tail)
  function createDoorwayRoomImpulse(ctx) {
    const sampleRate = ctx.sampleRate;
    const duration = 0.45;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    // Discrete early reflections through doorway & hallway walls (timeSec, gainL, gainR)
    const earlyReflections = [
      [0.0125, 0.34, 0.28],
      [0.0188, -0.22, 0.31],
      [0.0264, 0.25, -0.19],
      [0.0348, -0.16, -0.21],
      [0.0455, 0.13, 0.15],
    ];

    for (const [sec, gL, gR] of earlyReflections) {
      const idx = Math.floor(sec * sampleRate);
      if (idx + 2 < length) {
        // Soft 3-sample triangular tap so early reflections sound warm, never clicky
        left[idx - 1] += gL * 0.25;
        left[idx] += gL * 0.5;
        left[idx + 1] += gL * 0.25;

        right[idx - 1] += gR * 0.25;
        right[idx] += gR * 0.5;
        right[idx + 1] += gR * 0.25;
      }
    }

    // Diffuse damped domestic room tail starting after 13ms pre-delay
    const preDelaySamples = Math.floor(0.013 * sampleRate);
    let lpStateL = 0;
    let lpStateR = 0;
    // Deterministic PRNG so room character is consistent every session
    let seed = 0x51f3a9d1;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (let i = preDelaySamples; i < length; i++) {
      const relT = (i - preDelaySamples) / (length - preDelaySamples);
      const decay = Math.exp(-relT * 6.8) * (1 - relT);
      // Progressive high-frequency absorption (carpet/furniture absorb treble faster)
      const damp = 0.54 + 0.32 * relT;
      lpStateL = lpStateL * damp + rand() * (1 - damp);
      lpStateR = lpStateR * damp + rand() * (1 - damp);

      left[i] += lpStateL * decay * 0.42;
      right[i] += lpStateR * decay * 0.42;
    }

    return impulse;
  }

  function syncOtherRoomNodes(immediate = false) {
    if (!audioCtx || !roomNodes) return;
    const now = audioCtx.currentTime;
    const active = state.roomIdx > 0;
    const preset = ROOM_STEPS[state.roomIdx > 0 ? state.roomIdx : 1];
    const tau = 0.028; // Smooth 28ms parameter glide — zero clicks when stepping room distance!

    const setParam = (param, val) => {
      param.cancelScheduledValues(now);
      if (immediate) {
        param.setValueAtTime(val, now);
      } else {
        param.setTargetAtTime(val, now, tau);
      }
    };

    setParam(roomNodes.cleanGain.gain, active ? 0.0 : 1.0);
    setParam(roomNodes.roomOutGain.gain, active ? 1.0 : 0.0);

    if (active) {
      setParam(roomNodes.hpf.frequency, preset.hpfFreq);
      setParam(roomNodes.hpf.Q, preset.hpfQ);
      setParam(roomNodes.midEq.frequency, preset.midFreq);
      setParam(roomNodes.midEq.Q, preset.midQ);
      setParam(roomNodes.midEq.gain, preset.midGainDb);
      setParam(roomNodes.lpf1.frequency, preset.lpf1Freq);
      setParam(roomNodes.lpf1.Q, preset.lpf1Q);
      setParam(roomNodes.lpf2.frequency, preset.lpf2Freq);
      setParam(roomNodes.lpf2.Q, preset.lpf2Q);
      setParam(roomNodes.directGain.gain, preset.directGain);
      setParam(roomNodes.wetGain.gain, preset.wetGain);
      setParam(roomNodes.reverbDamp.frequency, preset.reverbDampFreq);
    }
  }

  function ensureAudioGraph() {
    if (mediaSourceConnected) {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const srcNode = audioCtx.createMediaElementSource(dom.audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;

      // Path A: Direct clean bypass
      const cleanGain = audioCtx.createGain();
      srcNode.connect(cleanGain);
      cleanGain.connect(analyser);

      // Path B: Multi-Stage Architectural Muffling Chain (Doorway → Closed Door → Through Wall)
      const hpf = audioCtx.createBiquadFilter();
      hpf.type = 'highpass';

      const midEq = audioCtx.createBiquadFilter();
      midEq.type = 'peaking';

      // Cascaded 2-stage low-pass (up to 24 dB/oct wall/door absorption)
      const lpf1 = audioCtx.createBiquadFilter();
      lpf1.type = 'lowpass';

      const lpf2 = audioCtx.createBiquadFilter();
      lpf2.type = 'lowpass';

      const directGain = audioCtx.createGain();

      const roomConvolver = audioCtx.createConvolver();
      roomConvolver.buffer = createDoorwayRoomImpulse(audioCtx);

      const reverbDamp = audioCtx.createBiquadFilter();
      reverbDamp.type = 'lowpass';
      reverbDamp.Q.value = 0.6;

      const wetGain = audioCtx.createGain();
      const roomOutGain = audioCtx.createGain();

      srcNode.connect(hpf);
      hpf.connect(midEq);
      midEq.connect(lpf1);
      lpf1.connect(lpf2);

      lpf2.connect(directGain);
      directGain.connect(roomOutGain);

      lpf2.connect(roomConvolver);
      roomConvolver.connect(reverbDamp);
      reverbDamp.connect(wetGain);
      wetGain.connect(roomOutGain);

      roomOutGain.connect(analyser);
      analyser.connect(audioCtx.destination);

      roomNodes = {
        cleanGain,
        roomOutGain,
        hpf,
        midEq,
        lpf1,
        lpf2,
        directGain,
        wetGain,
        reverbDamp,
      };

      freqData = new Uint8Array(analyser.frequencyBinCount);
      timeData = new Uint8Array(analyser.frequencyBinCount);
      mediaSourceConnected = true;

      syncOtherRoomNodes(true);
    } catch {
      // Audio playback continues cleanly even if WebAudio source cannot attach
    }
  }

  function playNoseBoopChime(opening) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      const startFreq = opening ? 587.33 : 783.99;
      const endFreq = opening ? 880.0 : 523.25;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(state.muted ? 0.001 : 0.07, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // ignore
    }
  }

  function playStarChime(stars) {
    if (stars <= 0) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
      const freq = notes[Math.min(4, stars - 1)];
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(state.muted ? 0.001 : 0.055, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // ignore
    }
  }

  // Ensure HTTP/HTTPS preview streams become in-memory Blob URLs so reverse proxies
  // can never interfere with random-access scrubbing/seeking!
  async function resolveSeekableUrl(track) {
    if (!track || !track.url) return '';
    if (track.blobAudioUrl) return track.blobAudioUrl;
    if (track.url.startsWith('blob:') || track.url.startsWith('aero-file:')) {
      return track.url;
    }
    try {
      const res = await fetch(track.url);
      if (res.ok) {
        const blob = await res.blob();
        track.blobAudioUrl = URL.createObjectURL(blob);
        return track.blobAudioUrl;
      }
    } catch {
      // Fallback to direct URL
    }
    return track.url;
  }

  function getEffectiveDuration() {
    if (Number.isFinite(dom.audio.duration) && dom.audio.duration > 0) {
      return dom.audio.duration;
    }
    const current = getCurrentTrack();
    if (current && Number.isFinite(current.duration) && current.duration > 0) {
      return current.duration;
    }
    return 0;
  }

  function applyAudioSeek(ratio) {
    const clamped = Math.min(1, Math.max(0, ratio));
    const dur = Number.isFinite(dom.audio.duration) && dom.audio.duration > 0 ? dom.audio.duration : 0;

    if (dur > 0 && dom.audio.readyState >= 1) {
      const targetTime = clamped * Math.max(0, dur - 0.02);
      try {
        dom.audio.currentTime = targetTime;
        state.pendingSeekRatio = null;
      } catch {
        state.pendingSeekRatio = clamped;
      }
    } else {
      // Remember requested seek position until audio metadata finishes loading!
      state.pendingSeekRatio = clamped;
      const current = getCurrentTrack();
      if (current && !dom.audio.src) {
        loadTrackIntoAudio(current, false);
      }
    }
  }

  async function loadTrackIntoAudio(track, autoPlay = false) {
    if (!track) return;
    const token = ++activeLoadToken;
    state.currentTrackId = track.id;
    state.pendingSeekRatio = null;

    hydrateTrackMetadata(track);
    renderNowPlayingMeta(track);
    highlightActiveRow();
    updateSeekUI(0, track.duration || 0);

    const playableUrl = await resolveSeekableUrl(track);
    if (token !== activeLoadToken) return; // Superseded by another track switch

    if (playableUrl.startsWith('aero-file:')) {
      dom.audio.crossOrigin = 'anonymous';
    } else {
      dom.audio.removeAttribute('crossorigin');
    }
    dom.audio.src = playableUrl;
    dom.audio.load();
    dom.audio.playbackRate = SPEED_STEPS[state.speedIdx].rate;
    dom.audio.volume = state.muted ? 0 : state.volume;

    if (autoPlay) {
      ensureAudioGraph();
      try {
        await dom.audio.play();
      } catch {
        // User can press play
      }
    } else {
      updateTransportButtons();
    }
  }

  function playTrackById(trackId) {
    const track = state.allTracks.find((t) => t.id === trackId);
    if (!track) return;
    loadTrackIntoAudio(track, true);
  }

  async function handlePlay() {
    if (!state.currentTrackId && state.filteredTracks.length > 0) {
      state.currentTrackId = state.filteredTracks[0].id;
    }
    const current = getCurrentTrack();
    if (!current) return;

    ensureAudioGraph();
    if (!dom.audio.src) {
      await loadTrackIntoAudio(current, true);
      return;
    }
    try {
      await dom.audio.play();
    } catch {
      await loadTrackIntoAudio(current, true);
    }
  }

  function handlePause() {
    if (!dom.audio.src) return;
    if (!dom.audio.paused) {
      dom.audio.pause();
      state.isPaused = true;
      state.isPlaying = false;
      updateTransportButtons();
    } else {
      handlePlay();
    }
  }

  function handleStop() {
    dom.audio.pause();
    state.pendingSeekRatio = null;
    try {
      if (dom.audio.readyState >= 1) {
        dom.audio.currentTime = 0;
      }
    } catch {
      // ignore
    }
    state.isPlaying = false;
    state.isPaused = false;
    updateSeekUI(0, getEffectiveDuration());
    updateTransportButtons();
  }

  function getOrderedPlaylistIds() {
    if (state.shuffle) {
      if (state.shuffleOrder.length !== state.filteredTracks.length) {
        rebuildShuffleOrder();
      }
      return state.shuffleOrder;
    }
    return state.filteredTracks.map((t) => t.id);
  }

  function handlePrev() {
    if (dom.audio.currentTime > 3.0) {
      dom.audio.currentTime = 0;
      updateSeekUI(0, getEffectiveDuration());
      return;
    }
    const order = getOrderedPlaylistIds();
    if (!order.length) return;
    const idx = order.indexOf(state.currentTrackId);
    const prevIdx = idx <= 0 ? order.length - 1 : idx - 1;
    playTrackById(order[prevIdx]);
  }

  function handleNext(fromAutoEnd = false) {
    const order = getOrderedPlaylistIds();
    if (!order.length) return;

    if (fromAutoEnd && state.repeatMode === 'one' && state.currentTrackId) {
      dom.audio.currentTime = 0;
      handlePlay();
      return;
    }

    const idx = order.indexOf(state.currentTrackId);
    if (idx === order.length - 1 && fromAutoEnd && state.repeatMode === 'off') {
      handleStop();
      return;
    }

    const nextIdx = idx < 0 || idx >= order.length - 1 ? 0 : idx + 1;
    playTrackById(order[nextIdx]);
  }

  function cycleTurtleSpeed() {
    state.speedIdx = (state.speedIdx + 1) % SPEED_STEPS.length;
    const step = SPEED_STEPS[state.speedIdx];
    dom.audio.playbackRate = step.rate;
    dom.btnTurtle.classList.toggle('active-turtle', step.rate !== 1.0);
    updateScreenBadges();
  }

  function toggleOtherRoomMode() {
    state.roomIdx = (state.roomIdx + 1) % ROOM_STEPS.length;
    ensureAudioGraph();
    syncOtherRoomNodes(false);

    const step = ROOM_STEPS[state.roomIdx];
    dom.btnOtherRoom.classList.toggle('active-room', state.roomIdx > 0);
    dom.btnOtherRoom.dataset.level = String(state.roomIdx);
    dom.btnOtherRoom.title = step.tooltip;
    updateScreenBadges();
  }

  function toggleShuffle() {
    state.shuffle = !state.shuffle;
    dom.btnShuffle.classList.toggle('active', state.shuffle);
    dom.btnShuffle.setAttribute('aria-pressed', String(state.shuffle));
    rebuildShuffleOrder();
  }

  function cycleRepeatMode() {
    const order = ['all', 'one', 'off'];
    const next = order[(order.indexOf(state.repeatMode) + 1) % order.length];
    state.repeatMode = next;
    dom.btnRepeat.dataset.mode = next;
    dom.btnRepeat.classList.toggle('active', next !== 'off');
    dom.repeatOneDot.classList.toggle('hidden', next !== 'one');
    const labels = {
      all: 'Repeat Mode: Repeat Folder',
      one: 'Repeat Mode: Repeat Current Track (1)',
      off: 'Repeat Mode: Off',
    };
    dom.btnRepeat.title = labels[next];
  }

  function setVolume(val) {
    state.volume = Math.min(1, Math.max(0, val));
    if (state.volume > 0 && state.muted) {
      state.muted = false;
    }
    dom.audio.volume = state.muted ? 0 : state.volume;
    const pct = Math.round((state.muted ? 0 : state.volume) * 100);
    dom.volumeSlider.value = String(pct);
    dom.volFill.style.width = `${pct}%`;

    const effective = state.muted ? 0 : state.volume;
    dom.volWave1.style.opacity = effective > 0.02 ? '1' : '0.18';
    dom.volWave2.style.opacity = effective > 0.48 ? '1' : '0.18';

    try {
      localStorage.setItem('aerocat_volume', String(state.volume));
    } catch {
      // ignore
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    dom.audio.volume = state.muted ? 0 : state.volume;
    const pct = Math.round((state.muted ? 0 : state.volume) * 100);
    dom.volFill.style.width = `${pct}%`;
    const effective = state.muted ? 0 : state.volume;
    dom.volWave1.style.opacity = effective > 0.02 ? '1' : '0.18';
    dom.volWave2.style.opacity = effective > 0.48 ? '1' : '0.18';
  }

  function updateTransportButtons() {
    document.body.classList.toggle('is-playing', state.isPlaying);
    dom.btnPlay.classList.toggle('active-play', state.isPlaying);
    dom.btnPause.classList.toggle('active-pause', state.isPaused && !state.isPlaying);
    highlightActiveRow();
  }

  function updateSeekUI(currentSec, durationSec) {
    dom.timeCurrent.textContent = formatTime(currentSec);
    if (Number.isFinite(durationSec) && durationSec > 0) {
      dom.timeTotal.textContent = state.showRemainingTime
        ? `-${formatTime(Math.max(0, durationSec - currentSec))}`
        : formatTime(durationSec);
      const ratio = Math.min(1, Math.max(0, currentSec / durationSec));
      if (!state.isSeeking) {
        dom.seekSlider.value = String(Math.round(ratio * 1000));
        dom.seekFill.style.width = `${(ratio * 100).toFixed(2)}%`;
      }
    } else {
      dom.timeTotal.textContent = '0:00';
      if (!state.isSeeking) {
        dom.seekSlider.value = '0';
        dom.seekFill.style.width = '0%';
      }
    }
  }

  // -------------------- Canvas Frutiger Aero Visualizer Loop --------------------
  const visCtx = dom.visCanvas.getContext('2d');
  const microBubbles = Array.from({ length: 14 }, (_, i) => ({
    x: (i / 14) * 356 + Math.random() * 20,
    y: Math.random() * 110,
    r: 2.2 + Math.random() * 4.5,
    speed: 0.25 + Math.random() * 0.55,
    wobble: Math.random() * Math.PI * 2,
  }));

  function renderVisualizerFrame(ts) {
    const w = dom.visCanvas.width;
    const h = dom.visCanvas.height;
    visCtx.clearRect(0, 0, w, h);

    const t = ts * 0.001;
    let hasLiveSpectrum = false;
    if (analyser && freqData && state.isPlaying) {
      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);
      for (let i = 0; i < 16; i++) {
        if (freqData[i] > 2) {
          hasLiveSpectrum = true;
          break;
        }
      }
    }

    visCtx.save();
    visCtx.beginPath();
    visCtx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) {
      const nx = x / w;
      let waveAmp = state.isPlaying ? 10 : 3.5;
      if (hasLiveSpectrum && timeData) {
        const idx = Math.min(timeData.length - 1, Math.floor(nx * timeData.length));
        waveAmp += ((timeData[idx] - 128) / 128) * 16;
      }
      const y =
        h * 0.74 +
        Math.sin(nx * 5.8 + t * 2.2) * waveAmp * 0.55 +
        Math.cos(nx * 9.5 - t * 1.6) * (waveAmp * 0.32);
      visCtx.lineTo(x, y);
    }
    visCtx.lineTo(w, h);
    visCtx.closePath();
    const waveGrad = visCtx.createLinearGradient(0, h * 0.5, 0, h);
    waveGrad.addColorStop(0, 'rgba(72, 214, 255, 0.34)');
    waveGrad.addColorStop(1, 'rgba(118, 162, 255, 0.22)');
    visCtx.fillStyle = waveGrad;
    visCtx.fill();
    visCtx.restore();

    const energyBoost = state.isPlaying ? 1.8 : 0.55;
    for (const b of microBubbles) {
      b.y -= b.speed * energyBoost;
      if (b.y < -10) {
        b.y = h + 8;
        b.x = 18 + Math.random() * (w - 36);
      }
      const bx = b.x + Math.sin(t * 1.8 + b.wobble) * 4;
      visCtx.beginPath();
      visCtx.arc(bx, b.y, b.r, 0, Math.PI * 2);
      visCtx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      visCtx.fill();
      visCtx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      visCtx.lineWidth = 0.8;
      visCtx.stroke();
    }

    const barCount = 26;
    const padX = 22;
    const usableW = w - padX * 2 - 22;
    const stepW = usableW / barCount;
    const barW = stepW * 0.66;
    const baseBottom = h - 31;

    for (let i = 0; i < barCount; i++) {
      let norm = 0.07;
      if (hasLiveSpectrum && freqData) {
        const bin = Math.min(freqData.length - 1, Math.floor((i / barCount) * (freqData.length * 0.72)) + 1);
        norm = Math.max(0.08, (freqData[bin] / 255) * 0.92);
      } else if (state.isPlaying) {
        norm = 0.18 + 0.45 * Math.abs(Math.sin(t * 4.2 + i * 0.45)) * Math.abs(Math.cos(t * 2.3 - i * 0.2));
      } else {
        norm = 0.07 + 0.03 * Math.sin(t * 1.6 + i * 0.35);
      }

      const maxBarH = h * 0.34;
      const barH = Math.max(4.5, norm * maxBarH);
      const x = padX + i * stepW;
      const y = baseBottom - barH;
      const r = Math.min(barW / 2, barH / 2);

      const grad = visCtx.createLinearGradient(x, y, x, baseBottom);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.25, 'rgba(84, 240, 222, 0.86)');
      grad.addColorStop(1, 'rgba(66, 148, 246, 0.78)');

      visCtx.fillStyle = grad;
      visCtx.beginPath();
      visCtx.roundRect(x, y, barW, barH, r);
      visCtx.fill();
    }

    requestAnimationFrame(renderVisualizerFrame);
  }

  // -------------------- Cat Nose (:3) Boop & Deck Slide Mechanics --------------------
  let happyEyesTimer = null;

  function setDeckOpen(open, { fromNose = false, chime = true } = {}) {
    state.deckOpen = Boolean(open);
    dom.assembly.classList.toggle('deck-open', state.deckOpen);
    dom.noseBtn.setAttribute('aria-expanded', String(state.deckOpen));

    if (chime) {
      playNoseBoopChime(state.deckOpen);
    }

    if (fromNose) {
      dom.noseBtn.classList.remove('booping');
      void dom.noseBtn.offsetWidth;
      dom.noseBtn.classList.add('booping');

      dom.eyesOpen.classList.add('hidden');
      dom.eyesHappy.classList.remove('hidden');
      clearTimeout(happyEyesTimer);
      happyEyesTimer = setTimeout(() => {
        dom.eyesHappy.classList.add('hidden');
        dom.eyesOpen.classList.remove('hidden');
      }, 420);

      spawnBoopParticle();
    }

    updateResponsiveScale();
  }

  function spawnBoopParticle() {
    const rect = dom.noseBtn.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'boop-particle';
    const symbols = ['♪', '♫', '✦', '★'];
    el.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    el.style.left = `${rect.left + rect.width / 2}px`;
    el.style.top = `${rect.top + 4}px`;
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 28}px`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 820);
  }

  // -------------------- Loading Folders (Electron, Browser Picker, Drag & Drop, Demo) --------------------
  function ingestScannedTracks(rawItems, { append = false, isDemo = false } = {}) {
    if (!rawItems || rawItems.length === 0) return;

    if (!append) {
      handleStop();
      disposeTrackResources(state.allTracks);
      state.allTracks = [];
      state.selectedFolder = '';
    }

    const created = rawItems.map(createTrackRecord);
    state.allTracks.push(...created);
    state.usingDemoLibrary = Boolean(isDemo && !append);

    rebuildFolderTree();

    if (!append && state.rootFolders.length >= 1) {
      state.selectedFolder = state.rootFolders.length === 1 ? state.rootFolders[0] : '';
    } else if (append && created[0] && created[0].folderParts[0]) {
      state.selectedFolder = created[0].folderParts[0];
    }

    recomputeActivePlaylist({ preserveCurrent: append, autoSelectFirst: !append });

    if (!append && state.filteredTracks.length > 0) {
      loadTrackIntoAudio(state.filteredTracks[0], false);
    }

    if (!state.deckOpen) {
      setDeckOpen(true, { fromNose: false, chime: false });
    }
  }

  async function loadBuiltInDemoLibrary() {
    if (isElectron) {
      const res = await window.electronAPI.loadInitialLibrary();
      if (res && res.folders && res.folders.length > 0) {
        const flat = res.folders.flatMap((f) => f.tracks);
        ingestScannedTracks(flat, { append: false, isDemo: res.source === 'demo' });
        return;
      }
    }

    try {
      const res = await fetch('sample-music/manifest.json');
      if (!res.ok) throw new Error('Manifest unavailable');
      const manifest = await res.json();
      ingestScannedTracks(manifest.tracks || [], { append: false, isDemo: true });
    } catch {
      renderEmptyScreen();
      renderTrackList();
    }
  }

  async function openFolderInteractive(append = false) {
    if (isElectron) {
      const folderRes = await window.electronAPI.openFolderDialog();
      if (folderRes && folderRes.tracks && folderRes.tracks.length > 0) {
        ingestScannedTracks(folderRes.tracks, { append, isDemo: false });
      }
      return;
    }

    const picker = append ? dom.dirPickerAppend : dom.dirPickerReplace;
    picker.value = '';
    picker.click();
  }

  function handleBrowserFileInput(fileList, append) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const folderCoverBlobs = new Map();
    for (const f of files) {
      if (COVER_EXT_RE.test(f.name)) {
        const rel = f.webkitRelativePath || f.name;
        const { folderPath } = splitRelPath(rel);
        if (!folderCoverBlobs.has(folderPath)) {
          folderCoverBlobs.set(folderPath, URL.createObjectURL(f));
        }
      }
    }

    const audioItems = [];
    for (const f of files) {
      if (!AUDIO_EXT_RE.test(f.name)) continue;
      const rel = f.webkitRelativePath || `Music/${f.name}`;
      const { folderPath } = splitRelPath(rel);
      audioItems.push({
        relPath: rel,
        fileName: f.name,
        fileObj: f,
        folderCoverUrl: folderCoverBlobs.get(folderPath) || null,
      });
    }

    if (audioItems.length > 0) {
      ingestScannedTracks(audioItems, { append, isDemo: false });
    }
  }

  async function readEntryRecursively(entry, parentPath, collectedFiles) {
    if (entry.isFile) {
      await new Promise((resolve) => {
        entry.file((file) => {
          collectedFiles.push({
            relPath: parentPath ? `${parentPath}/${file.name}` : `Dropped/${file.name}`,
            file,
          });
          resolve();
        }, () => resolve());
      });
    } else if (entry.isDirectory) {
      const dirPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
      const reader = entry.createReader();
      const children = [];
      while (true) {
        const batch = await new Promise((resolve) => {
          reader.readEntries((entries) => resolve(entries || []), () => resolve([]));
        });
        if (!batch.length) break;
        children.push(...batch);
      }
      children.sort((a, b) => naturalSort.compare(a.name, b.name));
      for (const child of children) {
        await readEntryRecursively(child, dirPath, collectedFiles);
      }
    }
  }

  async function handleDropEvent(ev) {
    ev.preventDefault();
    dom.dropOverlay.classList.add('hidden');

    if (isElectron && ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
      const results = await window.electronAPI.scanDroppedFiles(Array.from(ev.dataTransfer.files));
      const flat = (results || []).flatMap((r) => r.tracks || []);
      if (flat.length > 0) {
        ingestScannedTracks(flat, { append: false, isDemo: false });
      }
      return;
    }

    const items = ev.dataTransfer && ev.dataTransfer.items ? Array.from(ev.dataTransfer.items) : [];
    const entries = items
      .map((it) => (typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null))
      .filter(Boolean);

    if (entries.length > 0) {
      const collected = [];
      for (const entry of entries) {
        await readEntryRecursively(entry, '', collected);
      }
      const coverMap = new Map();
      for (const item of collected) {
        if (COVER_EXT_RE.test(item.file.name)) {
          const { folderPath } = splitRelPath(item.relPath);
          if (!coverMap.has(folderPath)) {
            coverMap.set(folderPath, URL.createObjectURL(item.file));
          }
        }
      }
      const audioItems = collected
        .filter((item) => AUDIO_EXT_RE.test(item.file.name))
        .map((item) => {
          const { folderPath } = splitRelPath(item.relPath);
          return {
            relPath: item.relPath,
            fileName: item.file.name,
            fileObj: item.file,
            folderCoverUrl: coverMap.get(folderPath) || null,
          };
        });
      if (audioItems.length > 0) {
        ingestScannedTracks(audioItems, { append: false, isDemo: false });
      }
    } else if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
      handleBrowserFileInput(ev.dataTransfer.files, false);
    }
  }

  // -------------------- Shell Material & Preview Stage Controls --------------------
  function applyShellTheme(themeName) {
    for (const cls of SHELL_THEMES) {
      document.body.classList.remove(cls);
    }
    document.body.classList.add(themeName);
    state.shellIndex = Math.max(0, SHELL_THEMES.indexOf(themeName));
    if (dom.shellSelect) dom.shellSelect.value = themeName;
    try {
      localStorage.setItem('aerocat_shell', themeName);
    } catch {
      // ignore
    }
  }

  function applyPreviewBackdrop(stageName) {
    document.body.classList.remove('stage-aero', 'stage-dark', 'stage-aurora', 'stage-grid');
    document.body.classList.add(stageName);
  }

  function updateResponsiveScale() {
    if (isElectron) {
      dom.assembly.style.transform = '';
      return;
    }
    const targetW = state.deckOpen ? 950 : 600;
    const targetH = 545;
    const scaleX = (window.innerWidth - 20) / targetW;
    const scaleY = (window.innerHeight - 64) / targetH;
    const scale = Math.min(1, Math.max(0.45, Math.min(scaleX, scaleY)));
    dom.assembly.style.transform = scale < 0.99 ? `scale(${scale.toFixed(3)})` : '';
  }

  // -------------------- Electron Window Dragging & Click-Through Hit-Testing --------------------
  function setupElectronDesktopFeatures() {
    if (!isElectron) return;

    let lastIgnoreState = null;
    let isDraggingWindow = false;

    window.addEventListener('mousemove', (ev) => {
      if (isDraggingWindow) {
        window.electronAPI.moveWindowDrag();
        return;
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const overPlayer = Boolean(
        el &&
          (el.closest('.interactive-surface') ||
            el.closest('.aero-modal') ||
            el.closest('#drop-overlay:not(.hidden)')) &&
          el !== dom.catUnit
      );
      const shouldIgnore = !overPlayer;
      if (shouldIgnore !== lastIgnoreState) {
        lastIgnoreState = shouldIgnore;
        window.electronAPI.setIgnoreMouse(shouldIgnore);
      }
    });

    const startDrag = (ev) => {
      if (ev.button !== 0) return;
      isDraggingWindow = true;
      document.body.classList.add('is-dragging-window');
      window.electronAPI.startWindowDrag();
    };

    dom.catSilhouette.addEventListener('mousedown', startDrag);
    dom.catTail.addEventListener('mousedown', startDrag);

    window.addEventListener('mouseup', () => {
      if (!isDraggingWindow) return;
      isDraggingWindow = false;
      document.body.classList.remove('is-dragging-window');
      window.electronAPI.endWindowDrag();
    });

    window.electronAPI.getAlwaysOnTop().then((pinned) => {
      dom.btnWinPin.classList.toggle('pinned', Boolean(pinned));
    });

    dom.btnWinPin.addEventListener('click', async () => {
      const pinned = await window.electronAPI.toggleAlwaysOnTop();
      dom.btnWinPin.classList.toggle('pinned', Boolean(pinned));
    });

    dom.btnWinMin.addEventListener('click', () => {
      window.electronAPI.minimizeWindow();
    });

    dom.btnWinClose.addEventListener('click', () => {
      window.electronAPI.closeWindow();
    });
  }

  // -------------------- Precision Scrubbing / Seeking Wiring --------------------
  function bindSeekScrubber() {
    let lastLiveSeekMs = 0;

    const ratioFromClientX = (clientX) => {
      const rect = dom.seekWrap.getBoundingClientRect();
      if (!rect.width) return 0;
      const thumbInset = 7; // Half of 14px thumb so clicking anywhere aligns center-accurate
      const innerW = Math.max(1, rect.width - thumbInset * 2);
      return Math.min(1, Math.max(0, (clientX - (rect.left + thumbInset)) / innerW));
    };

    const previewAndSeek = (ratio, forceCommit = false) => {
      const clamped = Math.min(1, Math.max(0, ratio));
      dom.seekSlider.value = String(Math.round(clamped * 1000));
      dom.seekFill.style.width = `${(clamped * 100).toFixed(2)}%`;

      const effDur = getEffectiveDuration();
      if (effDur > 0) {
        dom.timeCurrent.textContent = formatTime(clamped * effDur);
        if (state.showRemainingTime) {
          dom.timeTotal.textContent = `-${formatTime(Math.max(0, effDur * (1 - clamped)))}`;
        }
      }

      const now = performance.now();
      if (forceCommit || now - lastLiveSeekMs >= 45) {
        lastLiveSeekMs = now;
        applyAudioSeek(clamped);
      }
    };

    dom.seekWrap.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      ev.stopPropagation();
      state.isSeeking = true;
      try {
        dom.seekWrap.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      previewAndSeek(ratioFromClientX(ev.clientX), true);
    });

    dom.seekWrap.addEventListener('pointermove', (ev) => {
      if (!state.isSeeking) return;
      ev.preventDefault();
      previewAndSeek(ratioFromClientX(ev.clientX), false);
    });

    const finishPointerScrub = (ev) => {
      if (!state.isSeeking) return;
      if (ev && Number.isFinite(ev.clientX)) {
        previewAndSeek(ratioFromClientX(ev.clientX), true);
      } else {
        previewAndSeek(Number(dom.seekSlider.value) / 1000, true);
      }
      state.isSeeking = false;
      try {
        if (ev && dom.seekWrap.hasPointerCapture(ev.pointerId)) {
          dom.seekWrap.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // ignore
      }
    };

    dom.seekWrap.addEventListener('pointerup', finishPointerScrub);
    dom.seekWrap.addEventListener('pointercancel', finishPointerScrub);

    // Also support keyboard focus / native range input fallback
    dom.seekSlider.addEventListener('input', () => {
      if (state.isSeeking) return;
      const ratio = Number(dom.seekSlider.value) / 1000;
      previewAndSeek(ratio, true);
    });
    dom.seekSlider.addEventListener('change', () => {
      if (state.isSeeking) return;
      const ratio = Number(dom.seekSlider.value) / 1000;
      previewAndSeek(ratio, true);
    });
  }

  // -------------------- Event Wiring --------------------
  function bindEvents() {
    // Cat's Nose (:3) -> Slides playlist deck out / retracts it!
    dom.noseBtn.addEventListener('mouseenter', () => dom.catUnit.classList.add('nose-hovered'));
    dom.noseBtn.addEventListener('mouseleave', () => dom.catUnit.classList.remove('nose-hovered'));
    dom.noseBtn.addEventListener('click', () => {
      setDeckOpen(!state.deckOpen, { fromNose: true, chime: true });
    });
    dom.noseBtn.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        setDeckOpen(!state.deckOpen, { fromNose: true, chime: true });
      }
    });

    dom.couplerTab.addEventListener('click', () => {
      setDeckOpen(!state.deckOpen, { fromNose: false, chime: true });
    });
    dom.couplerTab.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        setDeckOpen(!state.deckOpen, { fromNose: false, chime: true });
      }
    });
    dom.btnCloseDeck.addEventListener('click', () => {
      setDeckOpen(false, { fromNose: false, chime: true });
    });

    // Belly Screen Mode Toggle (Visualizer <-> Cover Art)
    dom.pawModeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleScreenMode();
    });
    dom.screenStage.addEventListener('click', () => {
      toggleScreenMode();
    });
    dom.screenFolderBadge.addEventListener('click', () => {
      if (!state.deckOpen) setDeckOpen(true, { fromNose: false, chime: true });
      dom.sortPopover.classList.add('hidden');
      dom.folderTreePopover.classList.toggle('hidden');
    });

    // Transport Controls
    dom.btnPlay.addEventListener('click', handlePlay);
    dom.btnPause.addEventListener('click', handlePause);
    dom.btnStop.addEventListener('click', handleStop);
    dom.btnPrev.addEventListener('click', handlePrev);
    dom.btnNext.addEventListener('click', () => handleNext(false));
    dom.btnTurtle.addEventListener('click', cycleTurtleSpeed);
    dom.btnOtherRoom.addEventListener('click', toggleOtherRoomMode);

    // Volume & Mute
    dom.btnMute.addEventListener('click', toggleMute);
    dom.volumeSlider.addEventListener('input', () => {
      setVolume(Number(dom.volumeSlider.value) / 100);
    });
    dom.volumeSlider.parentElement.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.05 : -0.05;
        setVolume(state.volume + delta);
      },
      { passive: false }
    );

    // Precision Seek Bar + Remaining Time Toggle
    bindSeekScrubber();

    dom.timeTotal.addEventListener('click', () => {
      state.showRemainingTime = !state.showRemainingTime;
      updateSeekUI(dom.audio.currentTime || 0, getEffectiveDuration());
    });

    // Audio Element Events
    dom.audio.addEventListener('play', () => {
      state.isPlaying = true;
      state.isPaused = false;
      updateTransportButtons();
    });
    dom.audio.addEventListener('pause', () => {
      if (!dom.audio.ended && dom.audio.currentTime > 0) {
        state.isPlaying = false;
        state.isPaused = true;
      }
      updateTransportButtons();
    });
    dom.audio.addEventListener('loadedmetadata', () => {
      const current = getCurrentTrack();
      if (current && Number.isFinite(dom.audio.duration) && dom.audio.duration > 0) {
        current.duration = dom.audio.duration;
        updateTrackRowInDom(current);
      }
      if (state.pendingSeekRatio !== null && Number.isFinite(dom.audio.duration) && dom.audio.duration > 0) {
        const target = state.pendingSeekRatio * Math.max(0, dom.audio.duration - 0.02);
        state.pendingSeekRatio = null;
        try {
          dom.audio.currentTime = target;
        } catch {
          // ignore
        }
      }
      updateSeekUI(dom.audio.currentTime || 0, getEffectiveDuration());
    });
    dom.audio.addEventListener('timeupdate', () => {
      if (!state.isSeeking) {
        updateSeekUI(dom.audio.currentTime || 0, getEffectiveDuration());
      }
    });
    dom.audio.addEventListener('seeked', () => {
      if (!state.isSeeking) {
        updateSeekUI(dom.audio.currentTime || 0, getEffectiveDuration());
      }
    });
    dom.audio.addEventListener('ended', () => {
      handleNext(true);
    });

    // Playlist Deck Controls
    dom.btnOpenFolder.addEventListener('click', () => openFolderInteractive(false));
    dom.btnAddFolder.addEventListener('click', () => openFolderInteractive(true));
    dom.btnShuffle.addEventListener('click', toggleShuffle);
    dom.btnRepeat.addEventListener('click', cycleRepeatMode);
    dom.btnDemoReset.addEventListener('click', loadBuiltInDemoLibrary);

    dom.dirPickerReplace.addEventListener('change', () => {
      handleBrowserFileInput(dom.dirPickerReplace.files, false);
    });
    dom.dirPickerAppend.addEventListener('change', () => {
      handleBrowserFileInput(dom.dirPickerAppend.files, true);
    });

    // Sort & Star Filter Popover
    dom.btnSortMenu.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dom.folderTreePopover.classList.add('hidden');
      dom.sortPopover.classList.toggle('hidden');
    });

    dom.sortPopover.querySelectorAll('.sort-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sortMode = btn.dataset.sort;
        try {
          localStorage.setItem('aerocat_sort', state.sortMode);
        } catch {
          // ignore
        }
        recomputeActivePlaylist({ preserveCurrent: true, autoSelectFirst: false });
        dom.sortPopover.classList.add('hidden');
      });
    });

    dom.minRatingPills.querySelectorAll('.min-star-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.minRatingFilter = Number(pill.dataset.minStars) || 0;
        recomputeActivePlaylist({ preserveCurrent: true, autoSelectFirst: false });
      });
    });

    // Folder Tree & Recursive Subfolder Toggle
    dom.btnFolderTree.addEventListener('click', (ev) => {
      ev.stopPropagation();
      dom.sortPopover.classList.add('hidden');
      dom.folderTreePopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (ev) => {
      if (
        !dom.folderTreePopover.classList.contains('hidden') &&
        !dom.folderTreePopover.contains(ev.target) &&
        !dom.btnFolderTree.contains(ev.target) &&
        !dom.screenFolderBadge.contains(ev.target)
      ) {
        dom.folderTreePopover.classList.add('hidden');
      }
      if (
        !dom.sortPopover.classList.contains('hidden') &&
        !dom.sortPopover.contains(ev.target) &&
        !dom.btnSortMenu.contains(ev.target)
      ) {
        dom.sortPopover.classList.add('hidden');
      }
    });

    dom.btnRecursiveToggle.addEventListener('click', () => {
      state.includeSubfolders = !state.includeSubfolders;
      recomputeActivePlaylist({ preserveCurrent: true, autoSelectFirst: true });
    });

    // Drag & Drop Folders / MP3s anywhere on window
    let dragDepth = 0;
    window.addEventListener('dragenter', (ev) => {
      ev.preventDefault();
      dragDepth += 1;
      dom.dropOverlay.classList.remove('hidden');
    });
    window.addEventListener('dragover', (ev) => {
      ev.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dom.dropOverlay.classList.add('hidden');
    });
    window.addEventListener('drop', (ev) => {
      dragDepth = 0;
      handleDropEvent(ev);
    });

    // Shell Finish & Preview Toolbar
    if (dom.shellSelect) {
      dom.shellSelect.addEventListener('change', () => applyShellTheme(dom.shellSelect.value));
    }
    if (dom.backdropSelect) {
      dom.backdropSelect.addEventListener('change', () => applyPreviewBackdrop(dom.backdropSelect.value));
    }
    dom.btnShellCycle.addEventListener('click', () => {
      const next = SHELL_THEMES[(state.shellIndex + 1) % SHELL_THEMES.length];
      applyShellTheme(next);
    });

    if (dom.btnWinHelp) {
      dom.btnWinHelp.addEventListener('click', () => dom.winGuideModal.classList.remove('hidden'));
    }
    if (dom.btnCloseGuide) {
      dom.btnCloseGuide.addEventListener('click', () => dom.winGuideModal.classList.add('hidden'));
    }
    if (dom.winGuideModal) {
      dom.winGuideModal.addEventListener('click', (ev) => {
        if (ev.target === dom.winGuideModal) dom.winGuideModal.classList.add('hidden');
      });
    }

    // Keyboard Shortcuts (including 0–5 star quick rating!)
    window.addEventListener('keydown', (ev) => {
      if (ev.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(ev.target.tagName)) return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        if (state.isPlaying) handlePause();
        else handlePlay();
      } else if (ev.code === 'ArrowRight') {
        ev.preventDefault();
        if (ev.shiftKey) {
          handleNext(false);
        } else {
          const dur = getEffectiveDuration();
          if (dur > 0) applyAudioSeek(((dom.audio.currentTime || 0) + 5) / dur);
        }
      } else if (ev.code === 'ArrowLeft') {
        ev.preventDefault();
        if (ev.shiftKey) {
          handlePrev();
        } else {
          const dur = getEffectiveDuration();
          if (dur > 0) applyAudioSeek(Math.max(0, (dom.audio.currentTime || 0) - 5) / dur);
        }
      } else if (ev.code === 'ArrowUp') {
        ev.preventDefault();
        setVolume(state.volume + 0.05);
      } else if (ev.code === 'ArrowDown') {
        ev.preventDefault();
        setVolume(state.volume - 0.05);
      } else if (ev.key >= '0' && ev.key <= '5' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const current = getCurrentTrack();
        if (current) {
          const stars = Number(ev.key);
          if (stars === 0) setTrackRating(current, getTrackRating(current)); // toggle off to 0
          else setTrackRating(current, stars);
        }
      } else if (ev.key === 'm' || ev.key === 'M') {
        toggleMute();
      } else if (ev.key === 'r' || ev.key === 'R') {
        toggleOtherRoomMode();
      } else if (ev.key === 'n' || ev.key === 'N' || ev.key === 'p' || ev.key === 'P') {
        setDeckOpen(!state.deckOpen, { fromNose: true, chime: true });
      } else if (ev.key === 'v' || ev.key === 'V') {
        toggleScreenMode();
      } else if (ev.key === 'Escape') {
        dom.folderTreePopover.classList.add('hidden');
        dom.sortPopover.classList.add('hidden');
        dom.winGuideModal.classList.add('hidden');
      }
    });

    window.addEventListener('resize', updateResponsiveScale);
  }

  // -------------------- Initialization --------------------
  async function init() {
    buildScreenRatingButtons(dom.visRatingBar);
    buildScreenRatingButtons(dom.coverRatingBar);

    await loadPersistedRatings();

    try {
      const savedVol = parseFloat(localStorage.getItem('aerocat_volume'));
      if (Number.isFinite(savedVol)) state.volume = savedVol;
      const savedShell = localStorage.getItem('aerocat_shell');
      if (savedShell && SHELL_THEMES.includes(savedShell)) {
        applyShellTheme(savedShell);
      }
      const savedSort = localStorage.getItem('aerocat_sort');
      if (savedSort && SORT_LABELS[savedSort]) {
        state.sortMode = savedSort;
      }
    } catch {
      // ignore storage restrictions
    }

    setVolume(state.volume);
    dom.btnRepeat.classList.add('active');
    renderSortControls();
    bindEvents();
    setupElectronDesktopFeatures();
    updateResponsiveScale();
    requestAnimationFrame(renderVisualizerFrame);
    await loadBuiltInDemoLibrary();
  }

  init();
})();

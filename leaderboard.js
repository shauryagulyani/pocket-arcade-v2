/* Pocket Arcade: local records and opt-in casual online rankings. */
const arcadeRanks = (()=>{
 const lowerGames=new Set(['memory','minigolf','maze','golf-courses']);
 const cumulative=new Set(['chess','hoops','pong','pirate','checkers','buildbattle']);
 const week=(date=new Date())=>{const d=new Date(date);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);};
 const valid=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
 const better=(id,v,old)=>old===undefined||(lowerGames.has(id)?v<old:v>old);
 function state(){const w=week();const d=store.d.ranks||={week:w,weekly:{},all:{}};d.all||={};if(d.week!==w){d.week=w;d.weekly={};}return d;}
 function record(id,v){if(!valid(v)||lowerGames.has(id)&&v===0)return;const d=state();if(better(id,v,d.weekly[id]))d.weekly[id]=v;if(better(id,v,d.all[id]))d.all[id]=v;store.save();}
 function increment(id,n,total){if(!valid(n)||!valid(total))return;const d=state();d.weekly[id]=(d.weekly[id]||0)+n;if(better(id,total,d.all[id]))d.all[id]=total;store.save();}
 function score(id,scope){const d=state();if(scope==='weekly')return d.weekly[id];const old=store.d.best[id],current=d.all[id];return valid(old)&&old>0&&better(id,old,current)?old:current;}
 function format(g,v){return v===undefined?'—':g.fmt(Number(v));}
 let selected='';
 function select(id){selected=id;}
 function render(el) {
  let active = true, scope = 'weekly', friendsOnly = false, game = GAMES.find(entry => entry.id === selected) || GAMES[0];
  let rows = [], status = '', busy = false, sequence = 0;

  function draw() {
   if (!active) return;
   const {escape,icons,titleName} = arcadeOnline;
   const connected = arcadeOnline.hasSession();
   const mine = rows.find(row => row.mine);
   el.innerHTML = `<section class="v5-online arcade-ranks">
    <div class="v5-sectionhero"><h2>Leaderboards</h2><p>Weekly and all-time records</p></div>
    <div class="v5-panel">
     <label>Game<select id="rank-game">${GAMES.map(entry =>
       `<option value="${entry.id}" ${entry.id===game.id?'selected':''}>${entry.icon} ${entry.name}</option>`).join('')}</select></label>
     <div class="rank-tabs">
      <button class="btn" data-rank="weekly" aria-pressed="${scope==='weekly'}">Weekly</button>
      <button class="btn" data-rank="all" aria-pressed="${scope==='all'}">All time</button>
     </div>
     <div class="rank-personal"><div><small>Your ${scope==='weekly'?'weekly':'all-time'} record</small><h2>${format(game,score(game.id,scope))}</h2></div>
      ${scope==='weekly'?`<div><small>Week starting (UTC)</small><b>${week()}</b></div>`:''}
     </div>
     <p class="v5-muted">${lowerGames.has(game.id)?'Lower scores rank first.':'Higher scores rank first.'}
     ${cumulative.has(game.id)&&scope==='weekly'?'Only activity this week counts.':''}</p>
     <button class="btn" data-rank="play">Play ${game.name}</button>
    </div>
    ${game.localOnly ? '<p class="v5-muted">Personal records for this game are stored on this device.</p>' : `<div class="v5-panel">
     <h3>Online rankings</h3>
     ${connected ? `<div class="rank-tabs" aria-label="Ranking audience">
      <button class="btn" data-rank="everyone" aria-pressed="${!friendsOnly}">Everyone</button>
      <button class="btn" data-rank="friends" aria-pressed="${friendsOnly}">Friends only</button>
     </div><p>${mine ? `Your rank <strong>#${mine.rank}</strong>` : 'Publish a record to get a rank.'}</p><div class="rank-tabs">
      <button class="btn" data-rank="refresh" ${busy?'disabled':''}>Refresh rankings</button>
      <button class="btn" data-rank="publish" ${busy||score(game.id,scope)===undefined?'disabled':''}>Publish my record</button>
     </div>` : arcadeOnline.ready ? '<button class="btn" data-rank="profile">Connect an online profile</button>' : '<p>Online rankings are unavailable. Personal records are saved locally.</p>'}
     <p role="status" class="v5-status">${escape(status)}</p>
     ${rows.length ? `<ol class="rank-list">${rows.map(row => `<li class="rank-line${row.mine?' rank-mine':''}">
      <span>#${row.rank}</span>
      <span class="rank-player"><span aria-hidden="true" class="arcade-profile-icon" data-banner="${arcadeProgress.banner(row.banner)}">${icons[row.icon] || icons.gamepad}</span>
       <span><strong>${escape(row.username)}${row.mine?' · You':''}</strong><small>${escape(arcadeProgress.title(row.achievementTitle) || titleName(row.title))}</small></span>
      </span>
      <span>${escape(format(game,row.score))}</span>
     </li>`).join('')}</ol>` : connected && !busy ? '<p>No scores yet.</p>' : ''}
     <p class="v5-muted">Players submit casual scores from their browsers. The server checks supported score ranges. Rankings carry no rewards.</p>
    </div>`}
   </section>`;
  }

  async function load(publish = false) {
   if (!arcadeOnline.hasSession() || game.localOnly) return;
   const request = ++sequence, id = game.id, period = scope, value = score(id,period);
   busy = true;
   status = publish ? 'Publishing…' : 'Loading…';
   draw();
   try {
    if (publish) {
     if (value === undefined) throw Error('Play the game first.');
     await arcadeOnline.syncTitle().catch(() => {});
     await arcadeOnline.rankRpc('arcade_rank_publish',{game_id:id,period,week_start:week(),value});
    }
    const result = await arcadeOnline.rankRpc('arcade_v7_rank_list',{game_id:id,period,friends_only:friendsOnly});
    if (request !== sequence || !active) return;
    rows = Array.isArray(result) ? result : [];
    status = publish ? 'Record published.' : '';
   } catch (error) {
    if (request === sequence) status = error.message;
   } finally {
    if (request === sequence && active) { busy = false; draw(); }
   }
  }

  function change(event) {
   if (event.target.id !== 'rank-game') return;
   game = GAMES.find(entry => entry.id === event.target.value) || GAMES[0];
   selected = game.id;
   rows = [];
   draw();
   load();
  }

  function click(event) {
   const action = event.target.closest('[data-rank]')?.dataset.rank;
   if (action === 'play') show(game.id);
   if (action === 'profile') show('online');
   if (action === 'weekly' || action === 'all') {
    scope = action;
    rows = [];
    draw();
    load();
   }
   if (action === 'friends' || action === 'everyone') {
    friendsOnly = action === 'friends';
    rows = [];
    load();
   }
   if (action === 'refresh') load();
   if (action === 'publish') load(true);
  }

  el.addEventListener('click',click);
  el.addEventListener('change',change);
  draw();
  load();
  return () => {
   active = false;
   sequence++;
   el.removeEventListener('click',click);
   el.removeEventListener('change',change);
  };
 }
 return {record,increment,score,week,select,render};
})();

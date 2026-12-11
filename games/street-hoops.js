function streetHoops(root) {
  root.innerHTML = `<section class="street-hoops v5-sectionhero">
    <h2>Street Hoops</h2><p>Play half-court 1v1 to 11 or practise your release on your own.</p>
    <div class="v5-actions">
      <button class="btn big" data-street="duel">Play against a bot</button>
      <button class="btn" data-street="free">Free-throw practice</button>
      <button class="btn" data-street="midrange">Mid-range circuit</button>
      <button class="btn" data-street="three">Three-point contest</button>
      <button class="btn" data-street="online">Private online 1v1</button>
    </div>
  </section>`;
  let stop = null;
  const home = () => show('street-hoops');
  const menu = root.firstElementChild;
  menu.addEventListener('click',event=>{
    const mode=event.target.closest('[data-street]')?.dataset.street;
    if (!mode) return;
    if (mode==='online') {
      show('multiplayer',{suggested:'live:hoops'});
      return;
    }
    stop=arcadeLive.mount(root,'hoops',null,{home,drill:mode==='duel'?null:mode});
  });
  return ()=>stop?.();
}

registerGame({id:'street-hoops',name:'Street Hoops',icon:'🏀',desc:'Live half-court 1v1 and shooting drills',
  order:2.1,localOnly:true,fmt:value=>value+' points',fn:streetHoops});

const arcadeGolfMaps = (() => {
  const width = 16, height = 10;
  const tiles = Object.freeze(['grass','wall','sand','water','east','south','west','north','tee','cup']);
  const environments = Object.freeze(['forest','desert','coast']);

  function validate(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || input.format !== 1 ||
        Object.keys(input).some(key=>!['format','name','description','environment','cells'].includes(key)) ||
        typeof input.name !== 'string' || !input.name.trim() || input.name.length > 50 ||
        typeof input.description !== 'string' || input.description.length > 200 ||
        !environments.includes(input.environment) ||
        !Array.isArray(input.cells) || input.cells.length!==width*height || !Array.from(input.cells).every(tile=>tiles.includes(tile))) {
      throw Error('Choose a valid Pocket Arcade golf map.');
    }
    const cells = [...input.cells];
    if (cells.filter(tile=>tile==='tee').length!==1 || cells.filter(tile=>tile==='cup').length!==1) {
      throw Error('Place one tee and one cup.');
    }
    const cup = cells.indexOf('cup');
    const tee = cells.indexOf('tee');
    const visited = new Set([tee]);
    const queue = [tee];
    for (const index of queue) {
      const x = index%width, y = Math.floor(index/width);
      const candidates = [x>0?index-1:-1,x<width-1?index+1:-1,y>0?index-width:-1,y<height-1?index+width:-1];
      for (const neighbor of candidates) {
        if (neighbor>=0 && !visited.has(neighbor) && !['wall','water'].includes(cells[neighbor])) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    if (!visited.has(cup)) throw Error('Leave a route between the tee and cup.');
    return {format:1,name:input.name.trim(),description:input.description.trim(),environment:input.environment,cells};
  }

  function create() {
    const cells = Array(width*height).fill('grass');
    cells[width*4+1] = 'tee';
    cells[width*4+14] = 'cup';
    return {format:1,name:'Untitled hole',description:'',environment:'forest',cells};
  }

  function holeFor(input) {
    const map = validate(input);
    const hole = {name:map.name,par:3,walls:[],sand:[],water:[],ramps:[]};
    const slopes = {east:[1,0],south:[0,1],west:[-1,0],north:[0,-1]};
    const rectangles = {wall:'walls',sand:'sand',water:'water'};
    map.cells.forEach((tile,index)=>{
      const x = index%width+1, y = Math.floor(index/width)+1;
      if (tile==='tee' || tile==='cup') hole[tile] = [x+.5,y+.5];
      if (Object.hasOwn(rectangles,tile)) hole[rectangles[tile]].push([x,y,1,1]);
      if (Object.hasOwn(slopes,tile)) hole.ramps.push([x,y,1,1,...slopes[tile]]);
    });
    return hole;
  }
  return {validate,create,holeFor,width,height,tiles,environments};
})();

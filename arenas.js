
export const ARENAS = {
  alpine: { name:'Alpine Arena', detail:'A pine valley with lakeside ridges.' },
  island: { name:'Creative Island', detail:'An open coastal pad for large builds.' },
  practice: { name:'Building Practice', detail:'A course with ramps, doorways and cutouts.' }
};

const piece = (k,x,y,l=0,r=0,material=0,mask=0) => ({ k,x,y,l,r,material,mask,owner:0 });
const obstacleCourse = [
  piece(3,3,4),piece(2,3,5,1),piece(3,3,6,1),piece(2,3,7,2),
  piece(1,3,5,1,2,1,144),piece(1,3,7,2,0,2,16),
  piece(1,5,4,0,0,1,144),piece(4,5,5,0,0,2,1),piece(3,5,6,0,0,1),
  piece(2,5,7,1,0,1,4),piece(1,4,8,0,1,2),piece(1,5,8,0,0,2,144),
  piece(2,5,8,1,0,2),piece(3,3,7,0,2,0),piece(4,2,4,0,0,1)
];

export function starterArena(arena, alpine) {
  if (arena === 'island') return [];
  if (arena === 'practice') return obstacleCourse;
  return alpine;
}

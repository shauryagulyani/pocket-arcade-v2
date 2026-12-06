const golfCourses = [
  {
    name:'Pine Ridge', environment:'forest', colors:['#173b31', '#265747', '#37775a', '#a3d581', '#dbd59b'],
    holes:[
      {name:'First Light',par:2,captureSpeed:5,tee:[2,6],cup:[15,6],walls:[]},
      {name:'Split Cedar',par:3,tee:[2,6],cup:[15,6],walls:[[8,3,1,6]],sand:[[5,8,5,2]]},
      {name:'Pine Needles',par:3,tee:[2,9],cup:[15,3],walls:[[5,2,1,6],[11,5,1,5]],sand:[[6,2,4,3]]},
      {name:'Up the Ridge',par:3,tee:[2,6],cup:[15,6],walls:[[7,2,4,2],[7,8,4,2]],ramps:[[8,4,4,4,1,0]]},
      {name:'Fern Run',par:3,tee:[2,3],cup:[15,9],walls:[[6,2,1,6],[11,4,1,6]],sand:[[7,8,3,2]],ramps:[[12,7,2,3,1,0]]},
      {name:'Creek Crossing',par:4,tee:[2,6],cup:[15,6],walls:[[5,2,1,3],[12,7,1,3]],water:[[8,1,2,10]],bridges:[[8,4,2,4,0,2,6]]}
    ]
  },
  {
    name:'Copper Mesa', environment:'desert', colors:['#502b29', '#783e31', '#aa603f', '#ffd18c', '#eeb77c'],
    holes:[
      {name:'Dust Bowl',par:2,tee:[3,9],cup:[14,3],walls:[],sand:[[5,3,7,5]]},
      {name:'Switchback',par:3,tee:[3,9],cup:[15,2],walls:[[5,2,1,6],[12,4,1,6]],ramps:[[7,5,3,2,0,-1]]},
      {name:'Red Channel',par:3,tee:[2,6],cup:[15,6],walls:[[6,2,1,3],[11,7,1,3]],water:[[8,1,2,10]],bridges:[[8,4,2,4,0,0,1]]},
      {name:'Copper Gate',par:3,tee:[2,6],cup:[15,6],walls:[[8,2,2,2],[8,8,2,2]],spinners:[[9,6,2,1.05]]},
      {name:'Canyon Ferry',par:4,tee:[2,8],cup:[15,3],walls:[[5,2,1,5],[12,5,1,5]],water:[[8,1,2,10]],bridges:[[8,4,2,4,0,2.1,7]],sand:[[12,2,3,2]]},
      {name:'Mesa Crown',par:4,tee:[2,3],cup:[15,9],walls:[[5,4,1,6],[12,2,1,6]],spinners:[[9,6,1.5,.8]],ramps:[[7,2,4,2,1,0],[7,8,4,2,1,0]]}
    ]
  },
  {
    name:'Moon Bay', environment:'coast', colors:['#112b4e', '#214571', '#326486', '#88dfff', '#a5ceda'],
    holes:[
      {name:'Harbour Lights',par:2,tee:[2,7],cup:[15,4],walls:[[6,8,5,1]],ramps:[[6,4,4,3,1,0]]},
      {name:'Boardwalk',par:3,tee:[2,9],cup:[15,3],walls:[[6,2,1,5],[11,5,1,5]],sand:[[6,7,5,3]]},
      {name:'Tidepool',par:3,tee:[2,6],cup:[15,6],walls:[[6,4,1,4],[11,4,1,4]],water:[[8,3,2,6]],sand:[[4,1,10,2]]},
      {name:'Beacon Turn',par:4,tee:[3,2],cup:[14,10],walls:[[6,5,1,5],[11,2,1,5]],spinners:[[9,5,1.6,-1.2]],ramps:[[7,7,3,3,1,0]]},
      {name:'Night Ferry',par:4,tee:[2,9],cup:[15,3],walls:[[5,2,1,5],[12,5,1,5]],water:[[8,1,2,10]],bridges:[[8,4,2,4,0,2.2,7]],ramps:[[6,7,2,3,1,0]]},
      {name:'Last Lantern',par:4,tee:[2,6],cup:[15,6],walls:[[5,5,1,5],[12,2,1,5]],spinners:[[9,6,1.7,1.25]],sand:[[6,2,5,2],[6,8,5,2]]}
    ]
  }
];

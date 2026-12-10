import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';
import path from 'path';

const app=express();
const server=http.createServer(app);
const io=new Server(server,{cors:{origin:'*'}});
const root=path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(root,'dist')));
app.get('/health',(_req,res)=>res.json({ok:true,players:io.engine.clientsCount}));
app.get('*',(_req,res)=>res.sendFile(path.join(root,'dist','index.html')));
const rooms=new Map();

io.on('connection',socket=>{
  socket.on('join',({room='public',name='Racer'}={})=>{
    room=String(room).replace(/[^a-z0-9_-]/gi,'').slice(0,12).toLowerCase()||'public';
    name=String(name).slice(0,16).trim()||'Racer';
    if(socket.data.room)socket.leave(socket.data.room);
    socket.join(room);socket.data.room=room;socket.data.name=name;
    const player={id:socket.id,name,color:`hsl(${Math.floor(Math.random()*360)},85%,58%)`,x:0,y:0,z:0,ry:0,speed:0,lap:0};
    if(!rooms.has(room))rooms.set(room,new Map());rooms.get(room).set(socket.id,player);
    socket.emit('welcome',{id:socket.id,room,players:[...rooms.get(room).values()]});socket.to(room).emit('playerJoined',player);
  });
  socket.on('state',(state={})=>{
    const room=socket.data.room,map=rooms.get(room);if(!room||!map)return;
    const player=map.get(socket.id);if(!player)return;
    for(const key of ['x','y','z','ry','speed','lap'])if(typeof state[key]==='number'&&Number.isFinite(state[key]))player[key]=state[key];
    socket.to(room).emit('playerState',{id:socket.id,...player});
  });
  socket.on('chat',message=>{const room=socket.data.room;if(!room)return;const text=String(message).slice(0,100).trim();if(text)io.to(room).emit('chat',{id:socket.id,name:socket.data.name,text});});
  socket.on('disconnect',()=>{const room=socket.data.room,map=rooms.get(room);if(!room||!map)return;map.delete(socket.id);socket.to(room).emit('playerLeft',socket.id);if(!map.size)rooms.delete(room);});
});
const port=process.env.PORT||3000;server.listen(port,()=>console.log(`Neon Racers listening on http://localhost:${port}`));

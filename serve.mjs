import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const base=resolve('dist');
const types={
  '.html':'text/html',
  '.js':'text/javascript',
  '.css':'text/css',
  '.json':'application/json',
  '.svg':'image/svg+xml',
  '.txt':'text/plain',
  '.ttf':'font/ttf',
  '.glb':'model/gltf-binary',
  '.gltf':'model/gltf+json',
  '.bin':'application/octet-stream',
  '.wasm':'application/wasm',
  '.ktx2':'image/ktx2',
  '.webp':'image/webp',
  '.png':'image/png',
  '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg',
};
http.createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const file=resolve(base,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(base+sep))throw new Error('Invalid path');const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(404);res.end('Not found');}}).listen(4173,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4173'));

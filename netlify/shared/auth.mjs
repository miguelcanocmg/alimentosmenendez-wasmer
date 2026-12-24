import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export function getEnv(k){ return (typeof Netlify!=="undefined"&&Netlify.env)?Netlify.env.get(k):process.env[k]; }
export function safeEqualText(a,b){ const x=Buffer.from(String(a??""),"utf8"),y=Buffer.from(String(b??""),"utf8"); if(x.length!==y.length){timingSafeEqual(x,x);return false;} return timingSafeEqual(x,y); }
export function hashPassword(p){ const s=randomBytes(16).toString("hex"); return `${s}:${scryptSync(String(p),s,64).toString("hex")}`; }
export function verifyPassword(p,st){
  const s=String(st??""); if(s.includes(":")){ const [sa,k]=s.split(":"); if(!sa||!k)return false; const d=scryptSync(String(p),sa,64),kb=Buffer.from(k,"hex"); return d.length===kb.length&&timingSafeEqual(d,kb); }
  return safeEqualText(p,s);
}
const b64u=(i)=>Buffer.from(i).toString("base64").replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const ub64u=(i)=>{ let s=i.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4)s+="="; return Buffer.from(s,"base64").toString("utf8"); };
export function signToken(pl,sec,ttl=604800){
  const h=b64u(JSON.stringify({alg:"HS256",typ:"JWT"})),b=b64u(JSON.stringify({...pl,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+ttl}));
  const sig=createHmac("sha256",sec).update(`${h}.${b}`).digest("base64").replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
  return `${h}.${b}.${sig}`;
}
export function verifyToken(t,sec){
  if(!t||!sec)return null; const p=String(t).split("."); if(p.length!==3)return null;
  const exp=createHmac("sha256",sec).update(`${p[0]}.${p[1]}`).digest("base64").replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
  if(!safeEqualText(p[2],exp))return null;
  try{ const d=JSON.parse(ub64u(p[1])); return(d.exp&&Math.floor(Date.now()/1000)<=d.exp)?d:null; }catch{ return null; }
}
import { getStore } from "../shared/storage.mjs";
import { getEnv, hashPassword, verifyToken } from "../shared/auth.mjs";
const STORE="nexabasto-catalog", KEY="users";
const getAdm=(req)=>{const s=getEnv("AUTH_SECRET"),h=req.headers.get("authorization")||"",t=h.startsWith("Bearer ")?h.slice(7).trim():"";const u=s&&t?verifyToken(t,s):null;return u&&u.rol==="admin"?u:null;};
const getEnvU=()=>{try{const p=JSON.parse(getEnv("ADMIN_USERS")||getEnv("APP_USERS")||"[]");return Array.isArray(p)?p:[];}catch{return [];}};
const clean=(eu,bu)=>[...eu.map(u=>({usuario:u.usuario,nombre:u.nombre||u.usuario,origen:"netlify"})),...bu.map(u=>({usuario:u.usuario,nombre:u.nombre||u.usuario,origen:"panel"}))];
export default async (req)=>{
  const adm=getAdm(req); if(!adm)return Response.json({error:"No autorizado."},{status:401});
  let st,bu=[]; try{st=getStore({name:STORE,consistency:"strong"});const sv=await st.get(KEY,{type:"json"});if(Array.isArray(sv))bu=sv;}catch{return Response.json({error:"Blobs no disponible."},{status:500});}
  const eu=getEnvU();
  if(req.method==="GET")return Response.json({users:clean(eu,bu)},{status:200,headers:{"Cache-Control":"no-store"}});
  let b; try{b=await req.json();}catch{return Response.json({error:"JSON inválido."},{status:400});}
  if(req.method==="POST"){
    const u=String(b.usuario||"").trim().toLowerCase(),n=String(b.nombre||"").trim(),p=String(b.password||"");
    if(!u||!n||p.length<4)return Response.json({error:"Completa nombre, usuario y clave (mín. 4)."},{status:400});
    if([...eu,...bu].some(x=>String(x.usuario||"").trim().toLowerCase()===u))return Response.json({error:"Usuario ya existe."},{status:409});
    const upd=[...bu,{usuario:u,nombre:n,rol:"admin",passwordHash:hashPassword(p),createdAt:new Date().toISOString()}];
    await st.setJSON(KEY,upd); return Response.json({ok:true,users:clean(eu,upd)},{status:201});
  }
  if(req.method==="DELETE"){
    const tg=String(b.usuario||"").trim().toLowerCase();
    if(tg===String(adm.usuario||"").trim().toLowerCase())return Response.json({error:"No puedes borrar tu sesión actual."},{status:400});
    if(eu.some(x=>String(x.usuario||"").trim().toLowerCase()===tg))return Response.json({error:"Usuario maestro protegido."},{status:403});
    const upd=bu.filter(x=>String(x.usuario||"").trim().toLowerCase()!==tg);
    await st.setJSON(KEY,upd); return Response.json({ok:true,users:clean(eu,upd)},{status:200});
  }
  return Response.json({error:"Método no soportado."},{status:405});
};
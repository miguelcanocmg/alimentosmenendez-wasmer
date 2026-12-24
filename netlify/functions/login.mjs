import { getStore } from "../shared/storage.mjs";
import { getEnv, signToken, verifyPassword } from "../shared/auth.mjs";
export default async (req)=>{
  if(req.method!=="POST")return Response.json({error:"Método no permitido"},{status:405});
  const sec=getEnv("AUTH_SECRET"),raw=getEnv("ADMIN_USERS")||getEnv("APP_USERS");
  if(!sec||!raw)return Response.json({error:"Configura AUTH_SECRET y ADMIN_USERS en las variables de entorno."},{status:500});
  let eu=[]; try{eu=JSON.parse(raw);}catch{return Response.json({error:"JSON inválido en ADMIN_USERS."},{status:500});}
  let bu=[]; try{const s=getStore({name:"nexabasto-catalog",consistency:"strong"});const sv=await s.get("users",{type:"json"});if(Array.isArray(sv))bu=sv;}catch{}
  let b; try{b=await req.json();}catch{return Response.json({error:"Solicitud inválida."},{status:400});}
  const uI=String(b.usuario||"").trim().toLowerCase(),pI=String(b.password||"");
  const f=[...eu,...bu].find(u=>String(u.usuario||"").trim().toLowerCase()===uI&&verifyPassword(pI,u.passwordHash||u.password));
  if(!f)return Response.json({error:"Usuario o contraseña incorrectos."},{status:401});
  if(f.rol&&String(f.rol).toLowerCase()!=="admin")return Response.json({error:"Solo administradores."},{status:403});
  const adm={usuario:f.usuario,nombre:f.nombre||"Administrador",rol:"admin"};
  return Response.json({token:signToken(adm,sec),user:adm},{status:200});
};
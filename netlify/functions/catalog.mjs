import { getStore } from "../shared/storage.mjs";
import { getEnv, verifyToken } from "../shared/auth.mjs";
import { productosIniciales } from "../shared/productos.mjs";

const STORE="nexabasto-catalog", KI="items", KS="settings", KO="operations";
const gs=()=>getStore({name:STORE,consistency:"strong"});

async function readOps(st){ try{const o=await st.get(KO,{type:"json"});return Array.isArray(o)?o:[];}catch{return [];} }
async function pushOp(st,entry){
  const cur=await readOps(st), op={id:Date.now()+Math.floor(Math.random()*1000),date:new Date().toISOString(),...entry}, upd=[op,...cur].slice(0,1000);
  await st.setJSON(KO,upd); return upd;
}

async function readAll(){
  try{
    const st=gs();
    let l=await st.get(KI,{type:"json"}); if(!Array.isArray(l)){l=productosIniciales;await st.setJSON(KI,l);}
    const s=await st.get(KS,{type:"json"});
    const ops=await readOps(st);
    return{list:l,settings:s||null,operations:ops,ok:true};
  }catch{ return{list:productosIniciales,settings:null,operations:[],ok:false}; }
}
const getAdm=(req)=>{const s=getEnv("AUTH_SECRET"),h=req.headers.get("authorization")||"",t=h.startsWith("Bearer ")?h.slice(7).trim():"";const u=s&&t?verifyToken(t,s):null;return u&&u.rol==="admin"?u:null;};

export default async (req)=>{
  const m=req.method;
  if(m==="GET"){
    const adm=getAdm(req),{list,settings,operations,ok}=await readAll();
    return Response.json({isAdmin:Boolean(adm),user:adm,blobsReady:ok,products:adm?list:list.filter(p=>p.activo!==false&&Number(p.stock)>0),settings,operations:adm?operations:[]},{status:200,headers:{"Cache-Control":"no-store"}});
  }
  let b; try{b=await req.json();}catch{return Response.json({error:"JSON inválido."},{status:400});}
  const {list,operations,ok}=await readAll(); if(!ok)return Response.json({error:"Blobs no disponible."},{status:500});
  const st=gs();

  // Ticket pendiente público desde carrito
  if(m==="POST"&&b.opType==="ticket_pendiente"){
    const reqItems=Array.isArray(b.items)?b.items:[]; if(!reqItems.length)return Response.json({error:"Sin productos."},{status:400});
    const pm=b.pricingMode==="wholesale"?"wholesale":"retail";
    let total=0,tu=0; const det=[];
    for(const ri of reqItems){
      const p=list.find(x=>Number(x.id)===Number(ri.id)),q=Math.max(1,Number(ri.qty)||1); if(!p)continue;
      const up=pm==="wholesale"?Number(p.wholesalePrice):Number(p.retailPrice),sub=up*q;
      total+=sub; tu+=q; det.push({id:p.id,sku:p.sku,name:p.name,qty:q,unitPrice:up,subtotal:sub});
    }
    if(!det.length)return Response.json({error:"Productos inválidos."},{status:400});
    const ops=await pushOp(st,{type:"ticket_pendiente",status:"pendiente",ticketCode:String(b.ticketCode||"WEB"),customerName:String(b.customerName||"Cliente Web").slice(0,60),deliveryType:String(b.deliveryType||"Retiro"),channel:String(b.channel||"Presencial"),pricingMode:pm,itemsDetail:det,units:tu,total:Number(total.toFixed(2)),summary:`${b.channel||"Pedido"} ${b.ticketCode||""} · ${det.map(i=>`${i.qty}x ${i.name}`).join(", ")}`});
    return Response.json({ok:true,operations:ops},{status:201});
  }

  const adm=getAdm(req); if(!adm)return Response.json({error:"Solo administradores."},{status:401});

  if(m==="PUT"){
    const ns={nombreParte1:String(b.nombreParte1||"MI "),nombreParte2:String(b.nombreParte2||"TIENDA"),nombreCompleto:String(b.nombreCompleto||"Mi Tienda"),nombreSucursal:String(b.nombreSucursal||"Sucursal"),direccion:String(b.direccion||""),horario:String(b.horario||""),pagos:String(b.pagos||"Efectivo y Tarjetas"),whatsappNumero:String(b.whatsappNumero||"").replace(/\D/g,""),telefonoVisible:String(b.telefonoVisible||"")};
    await st.setJSON(KS,ns);
    const ops=await pushOp(st,{type:"ajuste_tienda",status:"completado",adminUser:adm.nombre,summary:`Actualizó tienda (${ns.nombreCompleto})`});
    return Response.json({ok:true,settings:ns,operations:ops},{status:200});
  }

  if(m==="POST"&&b.opType==="venta"){
    const reqItems=Array.isArray(b.items)?b.items:[]; if(!reqItems.length)return Response.json({error:"Sin productos."},{status:400});
    const pm=b.pricingMode==="wholesale"?"wholesale":"retail";
    let total=0,tu=0; const det=[];
    for(const ri of reqItems){
      const p=list.find(x=>Number(x.id)===Number(ri.id)),q=Math.max(1,Number(ri.qty)||1); if(!p)continue;
      const up=pm==="wholesale"?Number(p.wholesalePrice):Number(p.retailPrice),sub=up*q;
      total+=sub; tu+=q; det.push({id:p.id,sku:p.sku,name:p.name,qty:q,unitPrice:up,subtotal:sub});
    }
    if(!det.length)return Response.json({error:"Productos inválidos."},{status:400});
    const pay=b.paymentMethod==="Tarjeta"?"Tarjeta":"Efectivo",ch=b.channel==="WhatsApp"?"WhatsApp":"Presencial",cn=String(b.customerName||"Mostrador").trim();
    for(const d of det){const i=list.findIndex(x=>Number(x.id)===Number(d.id));if(i!==-1){list[i].stock=Math.max(0,Number(list[i].stock)-d.qty);if(list[i].stock===0)list[i].activo=false;}}
    await st.setJSON(KI,list);
    const ops=await pushOp(st,{type:"venta",status:"pagado",paymentMethod:pay,channel:ch,pricingMode:pm,customerName:cn,adminUser:adm.nombre,itemsDetail:det,units:tu,total:Number(total.toFixed(2)),summary:`Venta (${pay} · ${ch}): ${det.map(i=>`${i.qty}x ${i.name}`).join(", ")}`});
    return Response.json({ok:true,products:list,operations:ops},{status:201});
  }

  if(m==="POST"){
    const name=String(b.name||"").trim(),sku=String(b.sku||"").trim().toUpperCase()||`PRD-${Math.floor(100+Math.random()*900)}`,cat=["alimentos","bebidas","varios"].includes(b.category)?b.category:"varios";
    const rp=Number(b.retailPrice),wp=Number(b.wholesalePrice),stk=Math.max(1,Number(b.stock)||50);
    if(!name||Number.isNaN(rp)||Number.isNaN(wp))return Response.json({error:"Completa nombre y precios."},{status:400});
    const ni={id:Date.now(),sku,name,category:cat,retailPrice:rp,retailUnit:String(b.retailUnit||"Unidad").trim(),wholesalePrice:wp,wholesaleUnit:String(b.wholesaleUnit||"Caja").trim(),stock:stk,activo:true,img:String(b.img||"").trim()||"https://images.unsplash.com/photo-1724709162875-fe100dd0e04b?auto=format&fit=crop&w=800&q=80"};
    const upd=[ni,...list]; await st.setJSON(KI,upd);
    const ops=await pushOp(st,{type:"alta",status:"completado",adminUser:adm.nombre,sku,productName:name,units:stk,summary:`Publicó ${name} [${sku}] (${stk} u.)`});
    return Response.json({ok:true,products:upd,operations:ops},{status:201});
  }

  if(m==="PATCH"){
    if(b.opType==="cancel_ticket"||b.opType==="collect_ticket"){
      const idx=operations.findIndex(o=>Number(o.id)===Number(b.id)); if(idx===-1)return Response.json({error:"Ticket no encontrado."},{status:404});
      const op=operations[idx]; if(op.status!=="pendiente")return Response.json({error:"Ya procesado."},{status:400});
      if(b.opType==="cancel_ticket"){
        op.status="anulado";op.type="pedido_anulado";op.adminUser=adm.nombre;op.summary=`Anulado: ${op.summary}`;
        await st.setJSON(KO,operations); return Response.json({ok:true,products:list,operations},{status:200});
      }
      const pay=b.paymentMethod==="Tarjeta"?"Tarjeta":"Efectivo";
      for(const d of (op.itemsDetail||[])){const pi=list.findIndex(p=>Number(p.id)===Number(d.id));if(pi!==-1){list[pi].stock=Math.max(0,Number(list[pi].stock)-Number(d.qty));if(list[pi].stock===0)list[pi].activo=false;}}
      await st.setJSON(KI,list);
      op.type="venta";op.status="pagado";op.paymentMethod=pay;op.adminUser=adm.nombre;
      op.summary=`Cobrado (${pay}) · ${op.ticketCode||""} · ${(op.itemsDetail||[]).map(i=>`${i.qty}x ${i.name}`).join(", ")}`;
      await st.setJSON(KO,operations); return Response.json({ok:true,products:list,operations},{status:200});
    }

    const idx=list.findIndex(p=>Number(p.id)===Number(b.id)); if(idx===-1)return Response.json({error:"No encontrado."},{status:404});
    const it=list[idx]; let ops=operations;
    if(b.action==="deactivate"){
      const u=Number(it.stock)||1,mot=String(b.motivo||"Agotado en tienda").trim(); it.stock=0; it.activo=false;
      await st.setJSON(KI,list);
      ops=await pushOp(st,{type:"baja",status:"completado",adminUser:adm.nombre,sku:it.sku,productName:it.name,units:u,motivo:mot,total:Number((u*(Number(it.retailPrice)||0)).toFixed(2)),summary:`Baja: ${it.name} [${it.sku}] (${u} u.) — ${mot}`});
    }else if(b.action==="activate"){
      const add=Math.max(1,Number(b.stock)||50); it.activo=true; it.stock=add;
      await st.setJSON(KI,list);
      ops=await pushOp(st,{type:"reposicion",status:"completado",adminUser:adm.nombre,sku:it.sku,productName:it.name,units:add,summary:`Reposición: ${it.name} [${it.sku}] (+${add} u.)`});
    }else if(b.action==="edit"){
      const newName=b.name!==undefined?String(b.name).trim():it.name;
      const newSku=b.sku!==undefined?(String(b.sku).trim().toUpperCase()||it.sku):it.sku;
      const newCat=b.category!==undefined&&["alimentos","bebidas","varios"].includes(b.category)?b.category:it.category;
      const newRetail=b.retailPrice!==undefined?Number(b.retailPrice):Number(it.retailPrice);
      const newWholesale=b.wholesalePrice!==undefined?Number(b.wholesalePrice):Number(it.wholesalePrice);
      const newRetailUnit=b.retailUnit!==undefined?(String(b.retailUnit).trim()||it.retailUnit):it.retailUnit;
      const newWholesaleUnit=b.wholesaleUnit!==undefined?(String(b.wholesaleUnit).trim()||it.wholesaleUnit):it.wholesaleUnit;
      const newStock=b.stock!==undefined?Number(b.stock):Number(it.stock);
      const newImg=b.img!==undefined?(String(b.img).trim()||it.img):it.img;
      if(!newName||!Number.isFinite(newRetail)||newRetail<=0||!Number.isFinite(newWholesale)||newWholesale<=0){
        return Response.json({error:"Completa nombre y precios válidos mayores a 0."},{status:400});
      }
      if(!Number.isFinite(newStock)||newStock<0){
        return Response.json({error:"El stock debe ser un número válido (0 o mayor)."},{status:400});
      }
      const cambios=[];
      if(newName!==it.name)cambios.push(`nombre: "${it.name}" → "${newName}"`);
      if(newSku!==it.sku)cambios.push(`SKU: ${it.sku} → ${newSku}`);
      if(newRetail!==Number(it.retailPrice))cambios.push(`menor: ${Number(it.retailPrice).toFixed(2)} → ${newRetail.toFixed(2)}`);
      if(newWholesale!==Number(it.wholesalePrice))cambios.push(`mayor: ${Number(it.wholesalePrice).toFixed(2)} → ${newWholesale.toFixed(2)}`);
      if(newRetailUnit!==it.retailUnit)cambios.push(`unid. menor: ${newRetailUnit}`);
      if(newWholesaleUnit!==it.wholesaleUnit)cambios.push(`unid. mayor: ${newWholesaleUnit}`);
      if(newCat!==it.category)cambios.push(`cat: ${newCat}`);
      if(Math.floor(newStock)!==Number(it.stock))cambios.push(`stock: ${it.stock} → ${Math.floor(newStock)}`);
      if(newImg!==it.img)cambios.push("imagen actualizada");
      it.name=newName; it.sku=newSku; it.category=newCat;
      it.retailPrice=Number(newRetail.toFixed(2)); it.retailUnit=newRetailUnit;
      it.wholesalePrice=Number(newWholesale.toFixed(2)); it.wholesaleUnit=newWholesaleUnit;
      it.stock=Math.floor(newStock); if(it.stock===0)it.activo=false;
      it.img=newImg;
      await st.setJSON(KI,list);
      ops=await pushOp(st,{type:"edicion",status:"completado",adminUser:adm.nombre,sku:it.sku,productName:it.name,summary:`Editó: ${it.name} [${it.sku}]${cambios.length?` (${cambios.join(" · ")})`:""}`});
    }
    return Response.json({ok:true,products:list,operations:ops},{status:200});
  }

  if(m==="DELETE"){
    if(b.opType==="clear_ops"){ await st.setJSON(KO,[]); return Response.json({ok:true,operations:[]},{status:200}); }
    if(b.opType==="delete_op"){ const updOps=operations.filter(o=>Number(o.id)!==Number(b.id)); await st.setJSON(KO,updOps); return Response.json({ok:true,operations:updOps},{status:200}); }
    const tg=list.find(p=>Number(p.id)===Number(b.id)),upd=list.filter(p=>Number(p.id)!==Number(b.id));
    await st.setJSON(KI,upd);
    const ops=await pushOp(st,{type:"eliminacion",status:"completado",adminUser:adm.nombre,sku:tg?.sku||"",productName:tg?.name||"Producto",summary:`Eliminó: ${tg?.name||"Producto"} [${tg?.sku||""}]`});
    return Response.json({ok:true,products:upd,operations:ops},{status:200});
  }
  return Response.json({error:"Método no soportado."},{status:405});
};
const SVG = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONO = { editar: SVG('M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4'), borrar: SVG('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5') };
const boton = (icono, titulo, clic, clase = '') => `<button class="ico ${clase}" title="${titulo}" aria-label="${titulo}" onclick="${clic}">${ICONO[icono]}</button>`;
let filtro = '';
let lineas = [], borrador = {}, ocupado = false, prods = [], peds = [];
const hoy = () => new Date().toLocaleDateString('sv');
const fecha = d => d.split('-').reverse().join('/');
const prod = id => prods.find(p => p.id == id);
const pend = i => i.cantidad - i.reservado - i.despachado;
const opciones = () => prods.filter(p => !p.archivado).map(p => `<option value="${p.id}">${esc(nom(p))} (disp. ${p.disponible})</option>`).join('');
const entero = v => Number.isInteger(+v) && +v > 0;
const etiqueta = o => {
  const [t, c] = o.cancelado ? ['Cancelado', 'mu'] : o.items.every(i => i.despachado == i.cantidad) ? ['Completado', 'ok'] : o.items.some(i => i.despachado) ? ['Parcial', 'low'] : ['Pendiente', 'no'];
  return `<span class="tag ${c}">${t}</span>`;
};
const cabeza = o => `<b>#${o.id} ${esc(o.cliente)}</b> ${etiqueta(o)}<br>Entrega ${fecha(o.entrega)}`;

async function cargar(conPedidos) {
  const actual = tab;
  const s = await db.from('stock').select('*').order('id');
  const p = conPedidos ? await db.from('pedidos').select('*,items(*)').order('id', { ascending: false }) : { data: [] };
  if (s.error || p.error) { msg((s.error || p.error).message); return false; }
  prods = s.data; peds = p.data; return actual == tab;
}
// Evita que un doble toque registre dos veces el mismo movimiento
async function accion(fn, args, texto, despues) {
  if (ocupado) return;
  ocupado = true;
  try {
    const { error } = await db.rpc(fn, args);
    if (error) return msg(error.message);
    despues?.(); await ver(); msg(texto); scrollTo(0, 0);
  } finally { ocupado = false; }
}
const porEntrega = () => [...peds].sort((a, b) => a.entrega.localeCompare(b.entrega) || a.id - b.id);

async function verPedidos() {
  if (!await cargar(true)) return;
  let sug = '';
  for (const p of prods) {
    let libre = p.disponible, filas = '';
    for (const o of porEntrega()) for (const i of o.items) {
      if (i.producto_id != p.id || !pend(i) || libre < 1) continue;
      const n = Math.min(pend(i), libre); libre -= n;
      filas += `<p>#${o.id} ${esc(o.cliente)}, ${fecha(o.entrega)}, faltan ${pend(i)}</p><input id="a${i.id}" type="number" min="1" value="${n}"><button onclick="asignarItem(${i.id})">Asignar</button>`;
    }
    if (filas) sug += `<div class="c"><b>${esc(nom(p))}</b><br>Hay pedidos pendientes. Libres: ${p.disponible}${filas}</div>`;
  }
  const clientes = [...new Set(peds.map(o => o.cliente))].map(c => `<option value="${esc(c)}">`).join('');
  $('#v').innerHTML = (sug ? '<h2>Sugerencia para asignar</h2>' + sug : '') +
    `<h2>Pedido nuevo</h2><div class="c"><input id="cli" list="cl" placeholder="Cliente" value="${esc(borrador.cli || '')}"><datalist id="cl">${clientes}</datalist>
    <label>Fecha de entrega<input id="fe" type="date" value="${borrador.fe || hoy()}"></label><select id="pr">${opciones()}</select><input id="ca" type="number" min="1" placeholder="Cantidad"><button onclick="agregarLinea()">Agregar producto</button>
    ${lineas.length ? `<table><thead><tr><th>Producto</th><th>Cant.</th><th>Reserva</th><th>Pend.</th><th></th></tr></thead><tbody>${lineas.map((l, k) => { const p = prod(l.producto), r = Math.max(0, Math.min(l.cantidad, p.disponible)); return `<tr><td>${esc(nom(p))}</td><td>${l.cantidad}</td><td>${r}</td><td>${l.cantidad - r}</td><td>${boton('borrar', 'Quitar', `quitar(${k})`, 'no')}</td></tr>`; }).join('')}</tbody></table>` : ''}
    <button class="p" onclick="guardarPedido()">Guardar pedido</button></div><h2>Pedidos</h2>` +
    peds.map(o => `<div class="c">${cabeza(o)}<table><thead><tr><th>Producto</th><th>Pedido</th><th>Reserv.</th><th>Pend.</th><th>Desp.</th></tr></thead><tbody>${o.items.map(i => `<tr><td>${esc(nom(prod(i.producto_id)))}</td><td>${i.cantidad}</td><td>${i.reservado}</td><td>${pend(i)}</td><td>${i.despachado}</td></tr>`).join('')}</tbody></table>${!o.cancelado && o.items.some(i => i.despachado < i.cantidad) ? `<div class="acc">${boton('editar', 'Editar pedido', `editarPedido(${o.id})`)}${boton('borrar', 'Cancelar pedido', `cancelarPedido(${o.id})`, 'no')}</div>` : ''}</div>`).join('');
}
const recordar = () => borrador = { cli: $('#cli').value, fe: $('#fe').value };
function agregarLinea() {
  const producto = +$('#pr').value, cantidad = +$('#ca').value;
  if (!producto || !entero(cantidad)) return msg('Elegí un producto y una cantidad entera.');
  recordar();
  const l = lineas.find(l => l.producto == producto);
  l ? l.cantidad += cantidad : lineas.push({ producto, cantidad });
  msg(); ver();
}
function quitar(k) { recordar(); lineas.splice(k, 1); ver(); }
function guardarPedido() {
  recordar();
  if (!borrador.cli.trim() || !borrador.fe || !lineas.length) return msg('Completá cliente, fecha y al menos un producto.');
  accion('crear_pedido', { p_cliente: borrador.cli, p_entrega: borrador.fe, p_items: lineas }, 'Pedido guardado.', () => { lineas = []; borrador = {}; });
}
function asignarItem(id) {
  const n = +$('#a' + id).value;
  if (!entero(n)) return msg('Cantidad inválida.');
  accion('asignar', { p_item: id, p_cantidad: n }, 'Asignación confirmada.');
}

async function verEntradas() {
  if (!await cargar(false)) return;
  $('#v').innerHTML = `<h2>Ingreso al depósito</h2><div class="c"><select id="pr">${opciones()}</select><input id="ca" type="number" min="1" placeholder="Cantidad"><button class="p" onclick="registrarEntrada()">Registrar entrada</button></div>`;
}
function registrarEntrada() {
  const p = prod($('#pr').value), n = +$('#ca').value;
  if (!p || !entero(n)) return msg('Elegí un producto y una cantidad entera.');
  if (confirm(`¿Ingresar ${n} × ${nom(p)}?`)) accion('registrar_entrada', { p_producto: p.id, p_cantidad: n }, p.faltante ? 'Entrada registrada. Ventas tiene pendientes para asignar.' : 'Entrada registrada.');
}

async function verDespacho() {
  if (!await cargar(true)) return;
  $('#v').innerHTML = '<h2>Para despachar</h2>' + (porEntrega().filter(o => o.items.some(i => i.reservado)).map(o => `<div class="c">${cabeza(o)}${o.items.filter(i => i.reservado).map(i => `<label><p>${esc(nom(prod(i.producto_id)))} (reservados ${i.reservado})</p><input type="number" min="0" max="${i.reservado}" value="${i.reservado}" data-o="${o.id}" data-i="${i.id}"></label>`).join('')}<input id="rm${o.id}" placeholder="Número de remito"><button class="p" onclick="confirmarDespacho(${o.id})">Confirmar despacho</button></div>`).join('') || 'No hay reservas para despachar.');
}
function confirmarDespacho(id) {
  const remito = $('#rm' + id).value.trim();
  const items = [...document.querySelectorAll(`[data-o="${id}"]`)].map(e => ({ item: +e.dataset.i, cantidad: +e.value }));
  if (!remito) return msg('Falta el número de remito.');
  if (items.some(x => x.cantidad !== 0 && !entero(x.cantidad))) return msg('Revisá las cantidades.');
  const salen = items.filter(x => x.cantidad);
  if (!salen.length) return msg('No hay cantidades para despachar.');
  const total = salen.reduce((s, x) => s + x.cantidad, 0);
  if (confirm(`¿Despachar ${total} unidades con remito ${remito}?`)) accion('despachar', { p_pedido: id, p_remito: remito, p_items: salen }, 'Despacho confirmado.');
}

async function verHistorial() {
  let q = db.from('historial').select('*').order('id', { ascending: false }).limit(100);
  if (filtro) q = q.eq('tipo', filtro);
  const elegido = filtro, { data, error } = await q;
  if (elegido != filtro) return;
  if (tab != 'Historial') return;
  if (error) return msg(error.message);
  $('#v').innerHTML = `<h2>Historial</h2><select aria-label="Filtrar por tipo" onchange="filtro=this.value;ver()">${[['', 'Todos los movimientos'], ['pedido', 'Pedidos'], ['asignacion', 'Asignaciones'], ['entrada', 'Entradas'], ['despacho', 'Despachos'], ['ajuste', 'Ajustes'], ['edición', 'Ediciones'], ['cancelación', 'Cancelaciones']].map(([v, t]) => `<option value="${v}" ${v == filtro ? 'selected' : ''}>${t}</option>`).join('')}</select><p class="mu">Se muestran hasta 100 movimientos.</p>` + (data.map(m => `<div class="c"><b>${esc(m.tipo)}</b>: ${m.cantidad} × ${esc(m.producto)}${m.pedido_id ? `, pedido #${m.pedido_id}` : ''}${m.cliente ? ', ' + esc(m.cliente) : ''}${m.remito ? ', remito ' + esc(m.remito) : ''}${m.detalle ? ' (' + esc(m.detalle) + ')' : ''}<br>${esc(m.autor || '')}, ${new Date(m.fecha).toLocaleString('es-AR')}</div>`).join('') || 'No hay movimientos de este tipo.');
}
const MODULOS = { Pedidos: verPedidos, Entradas: verEntradas, Despacho: verDespacho, Historial: verHistorial };
let edicion;
function editarPedido(id) {
  const o = peds.find(o => o.id == id);
  edicion = { id, cli: o.cliente, fe: o.entrega, original: o.items, lineas: o.items.map(i => ({ producto: i.producto_id, cantidad: i.cantidad })) };
  msg(); pintarEdicion(); scrollTo(0, 0);
}
const previo = producto => edicion.original.find(i => i.producto_id == producto) || { cantidad: 0, reservado: 0, despachado: 0 };
function pintarEdicion() {
  const filas = edicion.lineas.map((l, k) => {
    const p = prod(l.producto), i = previo(l.producto);
    // Misma regla que la base: solo se reserva el aumento, hasta donde alcance
    const extra = Math.max(0, Math.min(l.cantidad - i.cantidad, p.disponible));
    const r = Math.max(0, Math.min(i.reservado + extra, l.cantidad - i.despachado));
    return `<tr><td>${esc(nom(p))}${i.despachado ? `<br><span class="mu">Despachado ${i.despachado}</span>` : ''}</td><td><input type="number" min="${i.despachado || 1}" value="${l.cantidad}" aria-label="Cantidad" onchange="cambiarLinea(${k},this.value)"></td><td>${r}</td><td>${Math.max(0, l.cantidad - r - i.despachado)}</td><td>${i.despachado ? '' : boton('borrar', 'Quitar', `quitarEdicion(${k})`, 'no')}</td></tr>`;
  }).join('');
  $('#v').innerHTML = `<h2>Editar pedido #${edicion.id}</h2><div class="c"><input value="${esc(edicion.cli)}" placeholder="Cliente" oninput="edicion.cli=this.value"><label>Fecha de entrega<input type="date" value="${edicion.fe}" onchange="edicion.fe=this.value"></label><select id="pr">${opciones()}</select><input id="ca" type="number" min="1" placeholder="Cantidad"><button onclick="agregarEdicion()">Agregar producto</button><table><thead><tr><th>Producto</th><th>Cant.</th><th>Reserva</th><th>Pend.</th><th></th></tr></thead><tbody>${filas}</tbody></table><div class="acc"><button onclick="msg();ver()">Volver</button><button class="p" onclick="guardarEdicion()">Guardar cambios</button></div></div>`;
}
function cambiarLinea(k, v) {
  const l = edicion.lineas[k], min = previo(l.producto).despachado || 1;
  if (!entero(v) || +v < min) msg(`La cantidad mínima es ${min}.`); else { l.cantidad = +v; msg(); }
  pintarEdicion();
}
function agregarEdicion() {
  const producto = +$('#pr').value, cantidad = +$('#ca').value;
  if (!producto || !entero(cantidad)) return msg('Elegí un producto y una cantidad entera.');
  const l = edicion.lineas.find(l => l.producto == producto);
  l ? l.cantidad += cantidad : edicion.lineas.push({ producto, cantidad });
  msg(); pintarEdicion();
}
function quitarEdicion(k) { edicion.lineas.splice(k, 1); msg(); pintarEdicion(); }
function guardarEdicion() {
  if (!edicion.cli.trim() || !edicion.fe || !edicion.lineas.length) return msg('Completá cliente, fecha y al menos un producto.');
  // Los productos quitados se envían con cantidad 0
  const quitados = edicion.original.filter(i => !edicion.lineas.some(l => l.producto == i.producto_id)).map(i => ({ producto: i.producto_id, cantidad: 0 }));
  accion('editar_pedido', { p_id: edicion.id, p_cliente: edicion.cli, p_entrega: edicion.fe, p_items: [...edicion.lineas, ...quitados] }, 'Pedido actualizado.');
}
function cancelarPedido(id) {
  if (confirm(`¿Cancelar el pedido #${id}? Se liberan sus reservas.`)) accion('cancelar_pedido', { p_id: id }, 'Pedido cancelado.');
}

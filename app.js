const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const PERMISOS = { pedidos: 'Pedidos y reservas', entradas: 'Entradas', despacho: 'Despacho', historial: 'Historial', config: 'Configurar productos', usuarios: 'Usuarios y permisos', ajustes: 'Ajustar stock' };
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const msg = t => $('#m').textContent = t || '';
let yo, tab = 'Stock', lista = [];
const puede = p => yo.permisos.includes(p);

async function iniciar() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return login();
  const { data, error } = await db.from('perfiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error || !data?.activo) { await db.auth.signOut(); login(); return msg(error?.message || 'Cuenta sin acceso.'); }
  yo = data; ver();
}
function login() {
  $('#n').innerHTML = '';
  $('#v').innerHTML = '<input id="u" placeholder="Usuario" autocapitalize="none" autocomplete="username"><input id="c" type="password" placeholder="Contraseña" autocomplete="current-password"><button class="p" onclick="entrar()">Ingresar</button>';
}
async function entrar() {
  const { error } = await db.auth.signInWithPassword({ email: $('#u').value.trim().toLowerCase() + '@supercolchon.local', password: $('#c').value });
  if (error) return msg('No se pudo ingresar. Revisá usuario y contraseña.');
  msg(); iniciar();
}
async function salir() { await db.auth.signOut(); tab = 'Stock'; filtro = ''; lineas = []; borrador = {}; msg(); login(); }

async function ver() {
  const tabs = ['Stock', puede('pedidos') && 'Pedidos', puede('entradas') && 'Entradas', puede('despacho') && 'Despacho', puede('historial') && 'Historial', puede('config') && 'Productos', puede('usuarios') && 'Usuarios'].filter(Boolean);
  $('#n').innerHTML = tabs.map(t => `<button class="${t == tab ? 'p' : ''}" onclick="tab='${t}';msg();ver()">${t}</button>`).join('') + '<button onclick="salir()">Salir</button>';
  if (MODULOS[tab]) return MODULOS[tab]();
  const actual = tab;
  const { data, error } = await db.from(actual == 'Usuarios' ? 'perfiles' : 'stock').select('*').order(actual == 'Usuarios' ? 'nombre' : 'id');
  if (actual != tab) return;
  if (error) return msg(error.message);
  lista = data;
  if (tab == 'Stock') { $('#v').innerHTML = `<h2>Stock general</h2><input placeholder="Buscar producto o medida" value="${esc(busca)}" oninput="busca=this.value;pintarStock()"><div id="ls"></div>`; pintarStock(); }
  if (tab == 'Productos') $('#v').innerHTML = '<div class="c"><select id="ti"><option>Colchón</option><option>Sommier</option></select><input id="li" placeholder="Línea o modelo"><input id="me" placeholder="Medida"><button class="p" onclick="alta()">Agregar producto</button></div>' + data.map(p => `<div class="c">${esc(nom(p))}<button onclick="archivar(${p.id},${!p.archivado})">${p.archivado ? 'Reactivar' : 'Archivar'}</button></div>`).join('');
  if (tab == 'Usuarios') $('#v').innerHTML = '<button class="p" onclick="editar()">Nuevo usuario</button>' + data.map((u, i) => `<div class="c"><b>${esc(u.nombre)}</b> (${esc(u.usuario)}) ${u.activo ? '' : '· Desactivado'}<div class="acc">${boton('editar', 'Editar usuario', `editar(${i})`)}</div></div>`).join('');
}
const nom = p => `${p.tipo} ${p.linea} ${p.medida}`;
async function alta() {
  const linea = $('#li').value.trim(), medida = $('#me').value.trim();
  if (!linea || !medida) return msg('Completá línea y medida.');
  const { error } = await db.from('productos').insert({ tipo: $('#ti').value, linea, medida });
  msg(error ? error.message : 'Producto agregado.'); if (!error) ver();
}
async function archivar(p_id, p_archivar) {
  const { error } = await db.rpc('archivar', { p_id, p_archivar });
  msg(error?.message); if (!error) ver();
}
function editar(i) {
  const u = lista[i] || { permisos: [], activo: true };
  const k = (v, t, on) => `<label class="k"><input type="checkbox" value="${v}" ${on ? 'checked' : ''}>${t}</label>`;
  $('#v').innerHTML = `<div class="c"><input id="us" placeholder="Usuario" autocapitalize="none" value="${esc(u.usuario || '')}" ${u.id ? 'disabled' : ''}><input id="no" placeholder="Nombre" value="${esc(u.nombre || '')}"><input id="pw" type="password" autocomplete="new-password" placeholder="${u.id ? 'Nueva contraseña (opcional)' : 'Contraseña (mínimo 8)'}"><div id="pe">${Object.entries(PERMISOS).map(([v, t]) => k(v, t, u.permisos.includes(v))).join('')}</div><hr>${k('activo', 'Cuenta activa', u.activo).replace('type=', 'id="ac" type=')}<button class="p" onclick="guardar('${u.id || ''}')">Guardar</button><button onclick="ver()">Cancelar</button></div>`;
}
async function guardar(id) {
  const body = { id: id || undefined, usuario: $('#us').value.trim().toLowerCase(), nombre: $('#no').value.trim(), password: $('#pw').value || undefined, activo: $('#ac').checked, permisos: [...document.querySelectorAll('#pe :checked')].map(x => x.value) };
  const { error } = await db.functions.invoke('usuarios', { body });
  if (error) { const d = await error.context?.json?.().catch(() => null); return msg(d?.error || error.message); }
  msg('Usuario guardado.'); await iniciar();
}
db.channel('s').on('postgres_changes', { event: '*', schema: 'public' }, () => yo && tab == 'Stock' && ver()).subscribe();
iniciar();
let busca = '';
function pintarStock() {
  $('#ls').innerHTML = lista.filter(p => (!p.archivado || p.fisico) && nom(p).toLowerCase().includes(busca.toLowerCase())).map(p => {
    const d = p.disponible, [k, t] = d <= 0 ? ['no', 'Sin disponible'] : d <= 35 ? ['low', 'Poco stock'] : ['ok', 'Disponible'];
    return `<div class="c"><b>${esc(nom(p))}</b> <span class="${k}">${t}</span><div class="g"><div><b>${p.fisico}</b><span>Físico</span></div><div><b>${p.reservado}</b><span>Reservado</span></div><div class="${k}"><b>${d}</b><span>Disponible</span></div><div><b>${p.faltante}</b><span>Faltante</span></div></div>${puede('ajustes') ? `<button onclick="ajustar(${p.id})">Ajustar stock</button>` : ''}</div>`;
  }).join('') || 'No hay productos.';
}
function ajustar(id) {
  const n = prompt('Unidades a sumar o restar (ej.: 3 o -2)');
  if (n === null) return;
  if (!Number.isInteger(+n) || !+n) return msg('Cantidad inválida.');
  const motivo = prompt('Motivo (devolución, dañado, error de carga...)')?.trim();
  if (motivo) accion('ajustar_stock', { p_producto: id, p_cantidad: +n, p_motivo: motivo }, 'Stock ajustado.');
}

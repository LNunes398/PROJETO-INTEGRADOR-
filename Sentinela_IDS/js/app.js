// Sentinela IDS - painel (index.php). Todo o codigo em um arquivo, na mesma ordem em que era carregado.


/* ================= estado ================= */
let machines = [];
let alerts = [];
let nextMachineId = 1;
let nextAlertId = 1;
let simTimer = null;
let timelineChart, typesChart;
let timelineBuckets = [];
let typeCounts = {};
let machineFilter = 'todas';
let alertStatusFilter = 'todos';

let locations = ['Lab de Redes', 'TI', 'Secretaria', 'Diretoria', 'Sala dos Professores', 'Biblioteca', 'Outro'];

const USERS_KEY = 'sentinela_users';
function loadUsers(){ try { return JSON.parse(localStorage.getItem(USERS_KEY)) || []; } catch(e){ return []; } }
function saveUsers(){ try { localStorage.setItem(USERS_KEY, JSON.stringify(users)); } catch(e){} }
let users = loadUsers();
let currentUser = null;
async function hashSenha(s){
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sentinela:' + s));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch(e){ return 'x:' + btoa(unescape(encodeURIComponent('sentinela:' + s))); }
}
function novoUuid(){
  if(window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&0x3|0x8)).toString(16); });
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_RE  = /^[A-Za-z0-9_.-]{3,50}$/;


/* ================= ataques ================= */
const ATTACK_TYPES = ['SYN Flood', 'Varredura de portas (Port Scan)', 'Conexão TCP incompleta (half-open)'];
const ATTACK_INFO = {
 "syn_flood": {
  "nome": "SYN Flood",
  "resumo": "Todo acesso TCP (site, SSH, compartilhamento de arquivos) começa com um \"aperto de mãos\" de três passos. No SYN Flood o atacante só faz o primeiro passo, repetidas vezes e muito rápido, sem nunca concluir. O computador atacado reserva memória para cada tentativa e, quando a fila enche, deixa de atender pessoas de verdade.",
  "normal": {
   "titulo": "Comportamento normal",
   "pacotes": [
    "SYN",
    "SYN-ACK",
    "ACK"
   ],
   "texto": "O cliente pede a conexão (SYN), o servidor responde que aceita (SYN-ACK) e o cliente confirma (ACK). Só então os dados trafegam. Cada conexão completa gera exatamente estes três pacotes."
  },
  "malicioso": {
   "titulo": "Comportamento do ataque",
   "pacotes": [
    "SYN",
    "SYN",
    "SYN",
    "SYN",
    "SYN",
    "..."
   ],
   "texto": "O atacante envia SYN atrás de SYN, muitas vezes com endereços falsos, e nunca devolve o ACK. O servidor responde cada um com SYN-ACK e fica esperando, com a conexão pela metade, até esgotar seus recursos."
  },
  "achado": "O Sentinela viu o IP {origem} enviar {pacotes} pacotes SYN para {destino} (porta {porta}) sem completar as conexões. Um usuário comum envia poucos SYN e conclui o ACK; aqui o volume e a falta de conclusão fogem desse padrão.",
  "acao": "Verifique se o IP de origem é conhecido, bloqueie-o no firewall se não for, e acompanhe se o serviço atacado ficou lento ou indisponível."
 },
 "port_scan": {
  "nome": "Varredura de portas (Port Scan)",
  "resumo": "Cada serviço de um computador atende em uma \"porta\" (22 = SSH, 80 = web, 445 = arquivos). Na varredura, o atacante testa muitas portas, uma atrás da outra, para descobrir quais estão abertas e quais serviços podem ser explorados. Costuma ser a fase de reconhecimento antes de um ataque maior.",
  "normal": {
   "titulo": "Comportamento normal",
   "pacotes": [
    "SYN → porta 443",
    "SYN-ACK",
    "ACK"
   ],
   "texto": "Um usuário legítimo fala com uma ou poucas portas conhecidas e conclui a conexão."
  },
  "malicioso": {
   "titulo": "Comportamento do ataque",
   "pacotes": [
    "SYN → 21",
    "SYN → 22",
    "SYN → 23",
    "SYN → 80",
    "SYN → 445",
    "..."
   ],
   "texto": "Uma mesma origem manda SYN para dezenas ou centenas de portas diferentes em pouco tempo, e na maioria das vezes não conclui a conexão."
  },
  "achado": "O Sentinela viu o IP {origem} sondar {destino} com {pacotes} pacotes SYN em sequência (última porta observada: {porta}). Isso é típico de quem está mapeando quais serviços estão abertos.",
  "acao": "Confirme se o IP de origem é uma ferramenta autorizada (ex.: o próprio laboratório). Se não for, bloqueie-o e feche as portas que não precisam estar abertas."
 },
 "half_open": {
  "nome": "Conexão TCP incompleta (half-open)",
  "resumo": "É quando uma origem inicia conexões e as abandona no meio do caminho. Acontece em varreduras discretas (\"stealth scan\") e em ataques de negação de serviço em pequena escala. Uma ou outra conexão incompleta é normal, mas muitas vindas do mesmo lugar são suspeitas.",
  "normal": {
   "titulo": "Comportamento normal",
   "pacotes": [
    "SYN",
    "SYN-ACK",
    "ACK"
   ],
   "texto": "Toda conexão iniciada é concluída com o ACK final."
  },
  "malicioso": {
   "titulo": "Comportamento do ataque",
   "pacotes": [
    "SYN",
    "SYN-ACK",
    "(sem ACK)",
    "SYN",
    "SYN-ACK",
    "(sem ACK)"
   ],
   "texto": "A origem inicia a conexão, recebe a resposta do servidor e desaparece sem confirmar, repetindo isso várias vezes."
  },
  "achado": "O Sentinela viu o IP {origem} iniciar {pacotes} conexões com {destino} (porta {porta}) e abandoná-las sem enviar o ACK final.",
  "acao": "Observe se o padrão se repete. Se sim, bloqueie a origem e verifique se o serviço na porta {porta} precisa mesmo estar exposto."
 },
 "brute_force": {
  "nome": "Força bruta",
  "resumo": "O atacante tenta adivinhar usuário e senha de um serviço (como o SSH) testando muitas combinações até acertar. Cada tentativa é uma conexão real, por isso o padrão aparece como excesso de conexões à mesma porta.",
  "normal": {
   "titulo": "Comportamento normal",
   "pacotes": [
    "conexão",
    "login correto",
    "sessão"
   ],
   "texto": "A pessoa se conecta, acerta a senha em uma ou duas tentativas e usa o serviço."
  },
  "malicioso": {
   "titulo": "Comportamento do ataque",
   "pacotes": [
    "conexão",
    "login falho",
    "conexão",
    "login falho",
    "conexão",
    "..."
   ],
   "texto": "A mesma origem abre conexão atrás de conexão na mesma porta, falhando o login a cada vez, em ritmo que uma pessoa não consegue acompanhar."
  },
  "achado": "O Sentinela viu o IP {origem} fazer {pacotes} tentativas de conexão em {destino} (porta {porta}) em curto intervalo, padrão compatível com tentativa de adivinhar senha.",
  "acao": "Bloqueie a origem, troque senhas do serviço atacado se houver suspeita de acesso e considere limitar tentativas ou usar chave SSH."
 }
};
const SOURCE_POOL = [
  { ip:'192.168.56.101', mac:'08:00:27:1A:2B:3C', so:'Kali Linux 2024.1' },
  { ip:'192.168.56.104', mac:'08:00:27:4D:9E:11', so:'Windows 10' },
  { ip:'10.0.0.55',      mac:'0A:1B:2C:3D:4E:5F', so:'Desconhecido' },
];


/* ================= login ================= */
function entrarNoSistema(u){
  currentUser = u;
  document.getElementById('login-screen').classList.remove('active');
  document.getElementById('dash-screen').classList.add('active');
  document.getElementById('greeting-user').textContent = (u.name || u.username).split(' ')[0];
  startClock();
  initCharts();
  renderAll();
  ponteIniciar();
}

document.getElementById('login-form').addEventListener('submit', async function(e){
  e.preventDefault();
  const login = document.getElementById('user').value.trim();
  const hash  = await hashSenha(document.getElementById('pass').value);
  const encontrado = users.find(us =>
    (us.username === login || (us.email && us.email.toLowerCase() === login.toLowerCase())) && us.password === hash);
  if(encontrado){
    entrarNoSistema(encontrado);
  } else {
    const err = document.getElementById('login-error');
    const card = document.getElementById('login-card');
    err.textContent = 'Usuário ou senha incorretos.';
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }
});
document.getElementById('logout-btn').addEventListener('click', () => location.reload());


/* ================= navegacao ================= */
document.querySelectorAll('.nav-link').forEach(item => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.nav-link').forEach(n => n.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    item.classList.add('active');
    document.getElementById('view-' + item.dataset.view).classList.add('active');
  });
});

function startClock(){
  const tick = () => document.getElementById('clock').textContent = new Date().toLocaleTimeString('pt-BR');
  tick(); setInterval(tick, 1000);
}

document.querySelectorAll('[data-view-link]').forEach(link => {
  link.addEventListener('click', () => {
    document.querySelector(`.nav-link[data-view="${link.dataset.viewLink}"]`).click();
  });
});

function escapeHtml(str){
  const d = document.createElement('div');
  d.textContent = str == null ? '' : str;
  return d.innerHTML;
}

function renderAll(){
  renderMachines();
  renderAlerts();
  renderAlertsPreview();
  renderLocations();
  renderUsers();
  updateStats();
}


/* ================= maquinas ================= */
document.getElementById('machine-search').addEventListener('input', renderMachines);

function renderFilterChips(){
  const row = document.getElementById('filter-row');
  const present = [...new Set(machines.map(m => m.location).filter(Boolean))];
  if(!present.length){ row.innerHTML = ''; return; }
  let html = `<button class="filter-chip ${machineFilter === 'todas' ? 'active' : ''}" data-loc="todas">Todas</button>`;
  present.forEach(loc => {
    html += `<button class="filter-chip ${machineFilter === loc ? 'active' : ''}" data-loc="${escapeHtml(loc)}">${escapeHtml(loc)}</button>`;
  });
  row.innerHTML = html;
  row.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => { machineFilter = chip.dataset.loc; renderMachines(); });
  });
}

function renderMachines(){
  renderFilterChips();
  const container = document.getElementById('machines-container');
  const term = document.getElementById('machine-search').value.trim().toLowerCase();

  let visible = machineFilter === 'todas' ? machines : machines.filter(m => m.location === machineFilter);
  if(term){
    visible = visible.filter(m => m.name.toLowerCase().includes(term) || m.ip.toLowerCase().includes(term) || (m.host || '').toLowerCase().includes(term));
  }

  if(!machines.length){
    container.innerHTML = `<div class="panel"><div class="empty-state">Nenhuma máquina ativada ainda.<br>Clique em "+ Ativar máquina" para começar.</div></div>`;
  } else if(!visible.length){
    container.innerHTML = `<div class="panel"><div class="empty-state">Nenhuma máquina encontrada com esse filtro.</div></div>`;
  } else {
    const grid = document.createElement('div');
    grid.className = 'machines-grid';
    visible.forEach(m => {
      const card = document.createElement('div');
      card.className = 'machine-card' + (m.status === 'alerta' ? ' is-alert' : '');
      card.innerHTML = `
        <div class="machine-card-top">
          <span class="machine-card-name">${escapeHtml(m.name)}</span>
          <span class="dot ${m.status === 'alerta' ? 'alerta' : 'online'}"></span>
        </div>
        <div class="machine-card-loc"><span class="loc-tag">${escapeHtml(m.location || 'sem local')}</span></div>
        <div class="machine-card-meta">
          <b>IP:</b> ${escapeHtml(m.ip)}<br>
          <b>HOST:</b> ${escapeHtml(m.host || 'não informado')}<br>
          <b>MAC:</b> ${escapeHtml(m.mac || 'não informado')}<br>
          <b>SO:</b> ${escapeHtml(m.so || 'não informado')}
        </div>
        <div class="machine-card-actions">
          <button class="icon-btn" data-edit="${m.id}">Editar</button>
          <button class="icon-btn danger" data-remove="${m.id}">Remover</button>
        </div>`;
      grid.appendChild(card);
    });
    container.innerHTML = '';
    container.appendChild(grid);
    container.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openMachineForm(machines.find(m => m.id === Number(b.dataset.edit)))));
    container.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => {
      machines = machines.filter(m => m.id !== Number(b.dataset.remove));
      renderMachines(); toggleSimulation();
    }));
  }
  document.getElementById('stat-machines').textContent = machines.length;
  document.getElementById('nav-machine-count').textContent = machines.length;
  renderBentoMachines();
  renderLocations();
  if(typeof ponteSincronizar === 'function') ponteSincronizar();
}

function renderBentoMachines(){
  const wrap = document.getElementById('bento-machines-list');
  if(!machines.length){
    wrap.innerHTML = `<div class="mini-empty">Nenhuma máquina cadastrada ainda.</div>`;
    return;
  }
  const ordenadas = [...machines].sort((a, b) => (b.status === 'alerta') - (a.status === 'alerta'));
  wrap.innerHTML = ordenadas.slice(0, 5).map(m => `
    <div class="mini-item">
      <span class="dot ${m.status}"></span>
      <div class="mini-item-text">
        <div class="mini-item-title">${escapeHtml(m.name)}</div>
        <div class="mini-item-sub">${escapeHtml(m.ip)}${m.location ? ' · ' + escapeHtml(m.location) : ''}</div>
      </div>
      <span class="mini-item-tag ${m.status}">${m.status}</span>
    </div>`).join('');
}


/* ================= descoberta ================= */
const MON_API = 'http://127.0.0.1:8765';
let monAchados = [], monTimer = null;

function monNomeDe(host, ip){
  const h = (host || '').trim();
  return (h && h !== '(desconhecido)') ? h.split('.')[0].toUpperCase() : 'PC-' + ip.replace(/\./g, '-');
}
function monJaExiste(ip, mac){
  return machines.some(m => m.ip === ip || (mac && mac !== '?' && m.mac && m.mac.toUpperCase() === mac.toUpperCase()));
}
function monAdicionar(a, local){
  const host = (a.host && a.host !== '(desconhecido)') ? a.host : '';
  machines.push({ id: nextMachineId++, name: monNomeDe(a.host, a.ip), ip: a.ip, host, mac: (!a.mac || a.mac === '?') ? '' : a.mac, so: a.so || '', location: local, status: 'online' });
}

document.getElementById('open-add-machine').addEventListener('click', () => {
  showModal(`
    <div class="modal-head"><div class="modal-title">Ativar máquinas</div><button class="modal-close" id="mon-x">&times;</button></div>
    <div class="modal-body" id="mon-root">
      <div class="modal-note" id="mon-st">Conectando ao programa…</div>
      <div class="mon-row">
        <button class="btn-ghost" data-mcmd="iniciar">▶ Iniciar busca</button>
        <button class="btn-ghost" data-mcmd="parar">⏹ Parar</button>
        <button class="btn-ghost" data-mcmd="continuar">⏯ Continuar</button>
        <button class="btn-ghost" data-mcmd="reiniciar">↺ Zerar</button>
        <progress class="mon-bar" id="mon-prog" max="254" value="0"></progress>
      </div>

      <div class="mon-sec">Computadores encontrados na rede</div>
      <div class="mon-scroll"><table class="mon-table">
        <thead><tr><th><input type="checkbox" id="mon-all" title="Selecionar todos"></th><th>IP</th><th>MAC</th><th>Sistema</th><th>Hostname</th></tr></thead>
        <tbody id="mon-sc"><tr><td colspan="5" class="vazio">Nenhum computador encontrado ainda.</td></tr></tbody>
      </table></div>

      <div class="mon-local">
        <label for="mon-local">Local (sala) dos computadores selecionados</label>
        <input id="mon-local" list="mon-locais" placeholder="Ex.: Lab de Redes, Sala 12, Secretaria…" autocomplete="off">
        <datalist id="mon-locais">${locations.map(l => `<option value="${escapeHtml(l)}">`).join('')}</datalist>
      </div>

      <div class="mon-sec">Ou adicionar um computador manualmente</div>
      <div class="mon-grid">
        <input id="mon-ip" placeholder="IP (ex: 192.168.0.10)">
        <input id="mon-mac" placeholder="MAC (ex: AA:BB:CC:DD:EE:FF)">
        <input id="mon-host" placeholder="Hostname (ex: PC-LAB-03)">
        <button class="btn-ghost" id="mon-add">＋ Adicionar</button>
      </div>
      <div class="mon-msg" id="mon-msg"></div>

      <div class="modal-actions">
        <button class="btn-secondary" id="mon-cancel">Fechar</button>
        <button class="btn-primary" id="mon-save">Salvar selecionados</button>
      </div>
    </div>`);
  document.getElementById('modal').classList.add('monitor');
  const $m = id => document.getElementById(id);
  const sel = new Set();
  let assinatura = '';

  const fechar = () => { clearInterval(monTimer); monTimer = null; closeModal(); };
  $m('mon-x').addEventListener('click', fechar);
  $m('mon-cancel').addEventListener('click', fechar);

  const localAtual = () => $m('mon-local').value.trim();
  function resolverLocal(){
    const l = localAtual();
    if(l && !locations.some(x => x.toLowerCase() === l.toLowerCase())) locations.push(l);
    return l ? (locations.find(x => x.toLowerCase() === l.toLowerCase()) || l) : '';
  }

  async function cmd(c){ try{ await fetch(MON_API + '/cmd/' + c); }catch(e){} poll(); }
  document.querySelectorAll('#mon-root [data-mcmd]').forEach(b => b.addEventListener('click', () => cmd(b.dataset.mcmd)));

  function desenhar(){
    const novos = monAchados.filter(a => !monJaExiste(a.ip, a.mac));
    const assin = JSON.stringify(monAchados) + '|' + machines.length;
    if(assin === assinatura) return;
    assinatura = assin;
    $m('mon-sc').innerHTML = monAchados.length ? monAchados.map(a => {
      const ja = monJaExiste(a.ip, a.mac);
      return `<tr><td><input type="checkbox" data-ip="${escapeHtml(a.ip)}" ${ja ? 'disabled' : ''} ${sel.has(a.ip) && !ja ? 'checked' : ''}></td>
        <td class="mono">${escapeHtml(a.ip)}</td><td class="mono">${escapeHtml(a.mac)}</td><td>${escapeHtml(a.so)}</td>
        <td>${escapeHtml(a.host)}${ja ? ' <span class="mon-ja">· já cadastrado</span>' : ''}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="vazio">Nenhum computador encontrado ainda.</td></tr>';
    $m('mon-all').disabled = !novos.length;
    contar();
  }
  function contar(){ $m('mon-save').textContent = sel.size ? `Salvar ${sel.size} selecionado(s)` : 'Salvar selecionados'; }

  $m('mon-sc').addEventListener('change', e => {
    const ip = e.target.dataset.ip; if(!ip) return;
    e.target.checked ? sel.add(ip) : sel.delete(ip); contar();
  });
  $m('mon-all').addEventListener('change', e => {
    monAchados.forEach(a => { if(!monJaExiste(a.ip, a.mac)) e.target.checked ? sel.add(a.ip) : sel.delete(a.ip); });
    assinatura = ''; desenhar();
  });

  async function poll(){
    if(!$m('mon-root')){ clearInterval(monTimer); monTimer = null; return; }
    try{
      const s = await (await fetch(MON_API + '/status')).json(); monAchados = s.achados;
      $m('mon-st').textContent = `✅ Programa conectado • Seu IP: ${s.meu_ip} • Rede: ${s.rede}.0/24 • Estado: ${s.estado} • Progresso: ${s.proximo-1}/${s.total} • Encontrados: ${monAchados.length}`;
      $m('mon-prog').value = s.proximo - 1;
      desenhar();
    }catch(e){ if($m('mon-st')) $m('mon-st').textContent = '⚠️ Programa offline. Execute Sentinela_Rede.bat no Windows (ou adicione manualmente abaixo).'; }
  }
  clearInterval(monTimer); monTimer = setInterval(poll, 1000); poll();

  $m('mon-save').addEventListener('click', () => {
    const escolhidos = monAchados.filter(a => sel.has(a.ip) && !monJaExiste(a.ip, a.mac));
    if(!escolhidos.length){ $m('mon-msg').textContent = '❌ Marque ao menos um computador da lista.'; return; }
    const local = resolverLocal();
    escolhidos.forEach(a => monAdicionar(a, local));
    fechar(); renderMachines(); toggleSimulation();
  });

  $m('mon-add').addEventListener('click', () => {
    const ip = $m('mon-ip').value.trim(), mac = $m('mon-mac').value.trim() || '?', host = $m('mon-host').value.trim() || '(desconhecido)';
    if(!ip){ $m('mon-msg').textContent = '❌ Informe ao menos o IP.'; return; }
    if(monJaExiste(ip, mac)){ $m('mon-msg').textContent = '❌ Esse computador já está cadastrado.'; return; }
    monAdicionar({ ip, mac, host, so: '' }, resolverLocal());
    $m('mon-ip').value = $m('mon-mac').value = $m('mon-host').value = '';
    $m('mon-msg').textContent = '✅ Computador adicionado.'; assinatura = ''; desenhar();
    renderMachines(); toggleSimulation();
  });
});

function openPermissionModal(){
  showModal(`
    <div class="modal-head"><div class="modal-title">Permitir detecção automática?</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <ul class="permission-list">
        <li>Sistema operacional e navegador</li>
        <li>Resolução de tela e núcleos do processador</li>
        <li>IP público (precisa de internet)</li>
      </ul>
      <div class="modal-note">Por segurança do navegador, não é possível ler o MAC nem o IP da rede
      local (192.168.x.x) automaticamente. Complete esses campos manualmente depois.</div>
      <div class="modal-actions">
        <button class="btn-secondary" onclick="closeModal()">Cancelar</button>
        <button class="btn-primary" id="allow-detect">Permitir e detectar</button>
      </div>
    </div>`);
  document.getElementById('allow-detect').addEventListener('click', runDetection);
}

function detectLocalIp(){

  return new Promise(resolve => {
    try{
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel('');
      const fim = v => { try{ pc.close(); }catch(e){} resolve(v); };
      pc.onicecandidate = e => {
        if(!e || !e.candidate) return fim('');
        const m = /(\d{1,3}(?:\.\d{1,3}){3})/.exec(e.candidate.candidate);
        if(m) fim(m[1]);
      };
      pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => fim(''));
      setTimeout(() => fim(''), 1500);
    }catch(e){ resolve(''); }
  });
}

async function runDetection(){
  const ua = navigator.userAgent || '';
  let so = 'Sistema não identificado';
  if(/Windows NT 10/.test(ua)) so = 'Windows 10/11';
  else if(/Windows/.test(ua)) so = 'Windows';
  else if(/Mac OS X/.test(ua)) so = 'macOS';
  else if(/Android/.test(ua)) so = 'Android';
  else if(/iPhone|iPad/.test(ua)) so = 'iOS';
  else if(/Linux/.test(ua)) so = 'Linux';

  let ip = '';
  try{
    const res = await fetch('https://api.ipify.org?format=json');
    const data = await res.json();
    ip = data.ip;
  }catch(e){  }

  const localIp = await detectLocalIp();
  openMachineForm(null, { so, ip, localIp });
}

function openMachineForm(machine, detected){
  const isEdit = !!machine;
  const locOptions = locations.map(l => `<option value="${l}" ${machine && machine.location === l ? 'selected' : ''}>${l}</option>`).join('');
  showModal(`
    <div class="modal-head"><div class="modal-title">${isEdit ? 'Editar máquina' : 'Ativar máquina'}</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      ${detected ? '<div class="modal-note">Dados detectados pelo navegador. Confira e complete o que faltar.</div>' : ''}
      <form class="modal-form" id="machine-form">
        <div class="field"><label>nome da máquina</label><input type="text" id="m-name" placeholder="VM-MONITORADA-01" required></div>
        <div class="field"><label>local</label><select id="m-location"><option value="">Selecione um local</option>${locOptions}</select></div>
        <div class="field"><label>IP</label><input type="text" id="m-ip" placeholder="192.168.56.10" required></div>
        <div class="field"><label>Hostname (nome na rede)</label><input type="text" id="m-host" placeholder="pc-lab01.escola.local"></div>
        <div class="field"><label>MAC (opcional)</label><input type="text" id="m-mac" placeholder="08:00:27:1A:2B:3C"></div>
        <div class="field"><label>Sistema operacional (opcional)</label><input type="text" id="m-so" placeholder="Windows 10 / Ubuntu..."></div>
        <div class="modal-actions">
          <button type="button" class="btn-secondary" onclick="closeModal()">Cancelar</button>
          <button type="submit" class="btn-primary">${isEdit ? 'Salvar' : 'Ativar'}</button>
        </div>
      </form>
    </div>`);

  if(isEdit){
    document.getElementById('m-name').value = machine.name;
    document.getElementById('m-ip').value = machine.ip;
    document.getElementById('m-host').value = machine.host || '';
    document.getElementById('m-mac').value = machine.mac || '';
    document.getElementById('m-so').value = machine.so || '';
  } else if(detected){
    document.getElementById('m-name').value = 'ESTE-COMPUTADOR';
    document.getElementById('m-ip').value = detected.localIp || detected.ip || '';
    document.getElementById('m-host').value = detected.host || '';
    document.getElementById('m-so').value = detected.so || '';
  }

  document.getElementById('machine-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('m-name').value.trim();
    const ip = document.getElementById('m-ip').value.trim();
    if(!name || !ip) return;
    const mac = document.getElementById('m-mac').value.trim();
    const host = document.getElementById('m-host').value.trim();
    const so = document.getElementById('m-so').value.trim();
    const location = document.getElementById('m-location').value;
    if(isEdit){
      Object.assign(machine, { name, ip, host, mac, so, location });
    } else {
      machines.push({ id: nextMachineId++, name, ip, host, mac, so, location, status: 'online' });
    }
    closeModal(); renderMachines(); toggleSimulation();
  });
}


/* ================= cadastro ================= */
const openSignup = document.getElementById('open-signup');
if (openSignup) openSignup.addEventListener('click', () => {
  showModal(`
    <div class="modal-head"><div class="modal-title">Criar conta</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <div class="form-msg erro" id="signup-erro" style="display:none;"></div>
      <form class="modal-form" id="signup-form">
        <div class="field"><label>nome</label><input type="text" id="su-name" placeholder="seu nome" autocomplete="off"></div>
        <div class="field"><label>sobrenome</label><input type="text" id="su-last" placeholder="seu sobrenome" autocomplete="off"></div>
        <div class="field"><label>usuário</label><input type="text" id="su-user" placeholder="ex: analista01" autocomplete="off"></div>
        <div class="field"><label>e-mail</label><input type="email" id="su-email" placeholder="voce@exemplo.com" autocomplete="off"></div>
        <div class="field"><label>senha</label><input type="password" id="su-pass" placeholder="mínimo 4 caracteres" autocomplete="off"></div>
        <div class="field"><label>confirmar senha</label><input type="password" id="su-pass2" placeholder="repita a senha" autocomplete="off"></div>
        <div class="modal-actions">
          <button type="button" class="btn-secondary" onclick="closeModal()">Cancelar</button>
          <button type="submit" class="btn-primary">Criar conta</button>
        </div>
      </form>
    </div>`);

  document.getElementById('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name  = document.getElementById('su-name').value.trim();
    const last  = document.getElementById('su-last').value.trim();
    const user  = document.getElementById('su-user').value.trim();
    const email = document.getElementById('su-email').value.trim();
    const pass  = document.getElementById('su-pass').value;
    const pass2 = document.getElementById('su-pass2').value;
    const erroEl = document.getElementById('signup-erro');
    let erro = '';
    if(!name || !last || !user || !email || !pass || !pass2) erro = 'Preencha todos os campos.';
    else if(name.length < 2 || last.length < 2) erro = 'Informe seu nome e sobrenome.';
    else if(!USER_RE.test(user)) erro = 'O usuário precisa ter de 3 a 50 caracteres (letras, números, ponto, hífen ou _).';
    else if(!EMAIL_RE.test(email)) erro = 'Informe um e-mail válido.';
    else if(pass.length < 4) erro = 'A senha precisa ter pelo menos 4 caracteres.';
    else if(pass !== pass2) erro = 'As senhas não coincidem.';
    else if(users.some(u => u.username.toLowerCase() === user.toLowerCase())) erro = 'Esse usuário já existe.';
    else if(users.some(u => u.email && u.email.toLowerCase() === email.toLowerCase())) erro = 'Esse e-mail já está cadastrado.';
    if(erro){ erroEl.textContent = erro; erroEl.style.display = ''; return; }

    const agora = new Date().toISOString();
    const novo = { id: Date.now(), uuid: novoUuid(), name, lastName: last, username: user, email, password: await hashSenha(pass), createdAt: agora, updatedAt: agora };
    users.push(novo);
    saveUsers();
    closeModal();

    const ok = document.getElementById('login-ok');
    ok.textContent = 'Conta criada com sucesso! Entre com seu usuário e senha.';
    ok.style.display = '';
    document.getElementById('user').value = user;
    document.getElementById('pass').value = '';
    document.getElementById('pass').focus();
  });
});


/* ================= locais ================= */
function renderLocations(){
  const body = document.getElementById('locations-body');
  if(!locations.length){
    body.innerHTML = `<tr class="empty-row"><td colspan="3">Nenhum local cadastrado.</td></tr>`;
    return;
  }
  body.innerHTML = locations.map(loc => {
    const total = machines.filter(m => m.location === loc).length;
    return `<tr>
      <td><span class="loc-tag">${escapeHtml(loc)}</span></td>
      <td>${total}</td>
      <td style="text-align:right; white-space:nowrap;">
        <a href="javascript:void(0)" class="pagehead-link" onclick="openLocationForm('${escapeHtml(loc)}')">editar</a>
        &nbsp;·&nbsp;
        <a href="javascript:void(0)" class="pagehead-link" onclick="removeLocation('${escapeHtml(loc)}')">remover</a>
      </td>
    </tr>`;
  }).join('');
}

function openLocationForm(nomeAtual){
  const isEdit = !!nomeAtual;
  showModal(`
    <div class="modal-head"><div class="modal-title">${isEdit ? 'Editar local' : 'Novo local'}</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <div class="form-msg erro" id="loc-erro" style="display:none;"></div>
      <form class="modal-form" id="location-form">
        <div class="field"><label>nome do local</label><input type="text" id="loc-name" placeholder="Ex: Laboratório de Informática"></div>
        <div class="modal-actions">
          <button type="button" class="btn-secondary" onclick="closeModal()">Cancelar</button>
          <button type="submit" class="btn-primary">${isEdit ? 'Salvar' : 'Criar'}</button>
        </div>
      </form>
    </div>`);
  if(isEdit) document.getElementById('loc-name').value = nomeAtual;

  document.getElementById('location-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const nome = document.getElementById('loc-name').value.trim();
    const erroEl = document.getElementById('loc-erro');
    if(!nome){ erroEl.textContent = 'Informe o nome do local.'; erroEl.style.display = ''; return; }
    if(nome !== nomeAtual && locations.includes(nome)){ erroEl.textContent = 'Já existe um local com esse nome.'; erroEl.style.display = ''; return; }
    if(isEdit){
      locations = locations.map(l => l === nomeAtual ? nome : l);
      machines.forEach(m => { if(m.location === nomeAtual) m.location = nome; });
    } else {
      locations.push(nome);
    }
    closeModal(); renderLocations(); renderMachines();
  });
}

function removeLocation(nome){
  if(!confirm(`Remover o local "${nome}"? As máquinas vinculadas ficam sem local, mas não são apagadas.`)) return;
  locations = locations.filter(l => l !== nome);
  machines.forEach(m => { if(m.location === nome) m.location = ''; });
  renderLocations(); renderMachines();
}

document.getElementById('open-add-location').addEventListener('click', () => openLocationForm(null));


/* ================= usuarios ================= */
const fmtData = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' }) : '—';
const nomeCompleto = u => ((u.name || '') + ' ' + (u.lastName || '')).trim() || u.username;
const setTxt = (id, v) => { document.getElementById(id).textContent = v == null ? '' : v; };
const hideEl = id => { const el = document.getElementById(id); if(el){ el.style.display = 'none'; } };
function showMsg(id, texto){ const el = document.getElementById(id); el.textContent = texto; el.style.display = ''; }

function showAcct(modo, opts){
  opts = opts || {};
  if(!currentUser) return;
  if(!currentUser.uuid){ currentUser.uuid = novoUuid(); saveUsers(); }
  document.querySelectorAll('.acct-pane').forEach(p => p.classList.remove('active'));
  document.getElementById(modo === 'menu' ? 'acct-menu' : 'acct-' + modo).classList.add('active');
  ['v-ok','e-erro','d-erro'].forEach(hideEl);

  if(modo === 'visualizar'){
    setTxt('v-user', currentUser.username); setTxt('v-name', currentUser.name || '');
    setTxt('v-last', currentUser.lastName || ''); setTxt('v-email', currentUser.email || '');
    setTxt('v-created', fmtData(currentUser.createdAt)); setTxt('v-updated', fmtData(currentUser.updatedAt || currentUser.createdAt));
    setTxt('v-uuid', currentUser.uuid);
    if(opts.ok) document.getElementById('v-ok').style.display = '';
  }
  if(modo === 'editar'){
    document.getElementById('e-user').value = currentUser.username;
    document.getElementById('e-name').value = currentUser.name || '';
    document.getElementById('e-last').value = currentUser.lastName || '';
    document.getElementById('e-email').value = currentUser.email || '';
    ['e-cur','e-pass','e-pass2'].forEach(i => document.getElementById(i).value = '');
    setTxt('e-created', fmtData(currentUser.createdAt)); setTxt('e-updated', fmtData(currentUser.updatedAt || currentUser.createdAt));
    setTxt('e-uuid', currentUser.uuid);
  }
  if(modo === 'excluir'){
    setTxt('d-user', currentUser.username); setTxt('d-name', nomeCompleto(currentUser)); setTxt('d-email', currentUser.email || '');
    document.getElementById('d-pass').value = '';
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-acct]');
  if(el) showAcct(el.dataset.acct);
});

document.querySelector('.nav-link[data-view="usuarios"]').addEventListener('click', () => showAcct('menu'));
function renderUsers(){ showAcct('menu'); }

document.getElementById('acct-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = document.getElementById('e-user').value.trim();
  const name = document.getElementById('e-name').value.trim();
  const last = document.getElementById('e-last').value.trim();
  const email = document.getElementById('e-email').value.trim();
  const cur = document.getElementById('e-cur').value;
  const nova = document.getElementById('e-pass').value;
  const nova2 = document.getElementById('e-pass2').value;

  let erro = '';
  if(name.length < 2 || last.length < 2) erro = 'Informe seu nome e sobrenome.';
  else if(!USER_RE.test(user)) erro = 'O ID do usuário precisa ter de 3 a 50 caracteres (letras, números, ponto, hífen ou _).';
  else if(!EMAIL_RE.test(email)) erro = 'Informe um e-mail válido.';
  else if(nova && nova.length < 4) erro = 'A nova senha precisa ter pelo menos 4 caracteres.';
  else if(nova !== nova2) erro = 'A verificação não bate com a nova senha.';
  else if(nova && (await hashSenha(cur)) !== currentUser.password) erro = 'Para criar uma nova senha, informe corretamente a senha atual.';
  else if(users.some(u => u.id !== currentUser.id && u.username.toLowerCase() === user.toLowerCase())) erro = 'Esse ID de usuário já está em uso.';
  else if(users.some(u => u.id !== currentUser.id && u.email && u.email.toLowerCase() === email.toLowerCase())) erro = 'Esse e-mail já está em uso.';
  if(erro){ showMsg('e-erro', erro); return; }

  currentUser.username = user; currentUser.name = name; currentUser.lastName = last; currentUser.email = email;
  if(nova) currentUser.password = await hashSenha(nova);
  currentUser.updatedAt = new Date().toISOString();
  saveUsers();
  document.getElementById('greeting-user').textContent = name.split(' ')[0];
  showAcct('visualizar', { ok: true });
});

document.getElementById('del-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if((await hashSenha(document.getElementById('d-pass').value)) !== currentUser.password){
    showMsg('d-erro', 'Senha incorreta. A conta não foi excluída.'); return;
  }
  if(!confirm('Excluir sua conta definitivamente? Esta ação não pode ser desfeita.')) return;
  users = users.filter(u => u.id !== currentUser.id);
  saveUsers();
  alert('Sua conta foi excluída.');
  location.reload();
});


/* ================= modal ================= */
function showModal(html, wide){
  const m = document.getElementById('modal');
  m.className = 'modal' + (wide ? ' wide' : '');
  m.innerHTML = html;
  document.getElementById('modal-backdrop').classList.add('active');
}
function closeModal(){ document.getElementById('modal-backdrop').classList.remove('active'); }
document.getElementById('modal-backdrop').addEventListener('click', (e) => { if(e.target.id === 'modal-backdrop') closeModal(); });


/* ================= graficos ================= */
// Graficos do painel em SVG simples (sem bibliotecas: funcionam offline).
function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

const GRAF_CORES = ['#7ed321', '#fbbf24', '#f43f5e', '#a78bfa', '#38bdf8', '#fb923c'];
let grafSel = null;     // ponto escolhido no grafico de linha
let grafLargura = 0;
let grafTimer = null;

// ---- Ajustes do grafico "Eventos ao longo do tempo" ----
const GRAF_JANELA_S   = 120;       // quanto tempo aparece na tela (segundos) - curto para o grafico nao ficar esticado
const GRAF_PASSO_S    = 2;         // cada ponto da linha = 2 s
const GRAF_RECENTE_S  = 9;         // por quantos segundos o status fica "ATAQUE" depois de um evento
const GRAF_VERMELHO   = '#ff1744'; // vermelho vibrante do ataque

function grafNum(n){ return Number(n || 0).toLocaleString('pt-BR'); }
function grafMinuto(t){ return String(t || '').split(':').slice(0, 2).join(':'); }

function initCharts(){
  const linha = document.getElementById('chart-timeline');
  if(!linha) return;
  linha.onclick = e => {
    const ponto = e.target.closest('[data-chave]');
    if(!ponto) return;
    grafSel = grafSel === ponto.dataset.chave ? null : ponto.dataset.chave;
    renderGraficoLinha();
  };
  if(window.ResizeObserver){
    new ResizeObserver(() => { if(linha.clientWidth !== grafLargura) renderGraficoLinha(); }).observe(linha);
  }
  clearInterval(grafTimer);
  // redesenha a cada segundo: a linha anda sozinha, continua em zero e so oscila quando chega evento
  grafTimer = setInterval(() => {
    const box = document.getElementById('chart-timeline');
    if(!box || !box.offsetParent || document.hidden) return;
    if(box.querySelector('.graf-pt:hover')) return;   // nao some o tooltip enquanto o mouse esta no ponto
    renderGraficoLinha();
  }, 1000);
  updateCharts();
}

function updateCharts(){
  renderGraficoLinha();
  renderGraficoPizza();
}

/* ---- Eventos ao longo do tempo: linha continua em zero ----
   A linha anda em tempo real e fica no zero. Cada evento faz ela subir
   (quanto mais eventos no mesmo instante, mais alto). Verde = normal,
   vermelho vibrante = ataque. */
function grafQuando(a){
  const d = String(a.date || '').split('/'), t = String(a.time || '').split(':');
  if(d.length !== 3 || t.length < 2) return null;
  const ms = new Date(+d[2], +d[1] - 1, +d[0], +t[0], +t[1], +(t[2] || 0)).getTime();
  return isNaN(ms) ? null : ms;
}
function grafHora(ms){
  const d = new Date(ms), p = n => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

// agrupa os alertas em baldes de GRAF_PASSO_S segundos
function grafBaldes(agora){
  const passo = GRAF_PASSO_S * 1000, mapa = new Map();
  alerts.forEach(a => {
    let ts = grafQuando(a);
    if(ts === null) return;
    ts = Math.min(ts, agora);
    const chave = Math.floor(ts / passo) * passo;
    if(!mapa.has(chave)) mapa.set(chave, { chave: String(chave), ms: chave, eventos: 0, pacotes: 0, tipos: {}, ultimo: 0 });
    const b = mapa.get(chave);
    b.eventos++;
    b.pacotes += Number(a.syn) || 0;
    b.tipos[a.type] = (b.tipos[a.type] || 0) + 1;
    b.ultimo = Math.max(b.ultimo, ts);
  });
  return mapa;
}

function renderGraficoLinha(){
  const box = document.getElementById('chart-timeline');
  if(!box) return;
  const agora = Date.now(), passo = GRAF_PASSO_S * 1000, janela = GRAF_JANELA_S * 1000;
  const baldes = grafBaldes(agora);
  const inicio = agora - janela;
  const fimBalde = Math.floor(agora / passo) * passo;

  // pontos: um por balde, sempre presentes (valor 0 quando nao ha evento) => linha continua
  const pontos = [];
  for(let t = Math.floor(inicio / passo) * passo; t <= fimBalde; t += passo){
    const b = baldes.get(t);
    pontos.push({ ms: t, v: b ? b.eventos : 0, b: b || null });
  }
  pontos.push({ ms: agora, v: 0, b: null });   // ponta da linha = "agora"

  const W = Math.max(box.clientWidth || 600, 300), H = 200;
  grafLargura = box.clientWidth;
  const ml = 34, mr = 14, mt = 12, mb = 28, iw = W - ml - mr, ih = H - mt - mb;
  const verde = cssVar('--accent') || '#7ed321', grade = cssVar('--chart-grid'), txt = cssVar('--chart-text');

  const pico = Math.max(...pontos.map(p => p.v));
  const maximo = Math.max(2, pico);
  const minimo = -maximo * 0.12;   // deixa o zero um pouco acima da borda
  const teto = maximo * 1.35;      // folga no topo para o horario do ataque
  const x = ms => ml + iw * (ms - inicio) / janela;
  const y = v => mt + ih - (v - minimo) / (teto - minimo) * ih;
  const y0 = y(0);

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="graf-svg">`;
  [0, maximo].forEach(v => {
    svg += `<line x1="${ml}" y1="${y(v)}" x2="${W - mr}" y2="${y(v)}" stroke="${grade}"/>`;
    svg += `<text x="${ml - 8}" y="${y(v) + 4}" text-anchor="end" fill="${txt}" font-size="11">${v}</text>`;
  });

  // segmentos: vermelho onde ha evento, verde no normal
  const vermelho = (p, q) => p.v > 0 || q.v > 0;
  let corrida = [pontos[0]], cor = null;
  const desenhar = (pts, red) => {
    if(pts.length < 2) return;
    const lista = pts.map(p => x(p.ms).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ');
    if(red){
      svg += `<polygon points="${lista} ${x(pts[pts.length - 1].ms).toFixed(1)},${y0} ${x(pts[0].ms).toFixed(1)},${y0}" fill="${GRAF_VERMELHO}" fill-opacity=".18"/>`;
      svg += `<polyline class="graf-linha-red" fill="none" stroke="${GRAF_VERMELHO}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${lista}"/>`;
    } else {
      svg += `<polyline class="graf-linha-ok" fill="none" stroke="${verde}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${lista}"/>`;
    }
  };
  for(let i = 1; i < pontos.length; i++){
    const red = vermelho(pontos[i - 1], pontos[i]);
    if(cor === null) cor = red;
    if(red !== cor){ desenhar(corrida, cor); corrida = [pontos[i - 1]]; cor = red; }
    corrida.push(pontos[i]);
  }
  desenhar(corrida, cor);

  // marcadores clicaveis nos picos
  pontos.forEach(p => {
    if(!p.b) return;
    const sel = p.b.chave === grafSel;
    svg += `<g class="graf-pt" data-chave="${p.b.chave}">`;
    svg += `<title>${grafHora(p.b.ultimo)}: ${p.b.eventos} evento(s). Clique para ver.</title>`;
    svg += `<circle cx="${x(p.ms)}" cy="${y(p.v)}" r="14" fill="transparent"/>`;
    svg += `<circle cx="${x(p.ms)}" cy="${y(p.v)}" r="${sel ? 6 : 4.5}" fill="${sel ? GRAF_VERMELHO : '#0b1a2a'}" stroke="${GRAF_VERMELHO}" stroke-width="2"/></g>`;
  });

  // horario de cada ataque: fica preso no pico (so aparece o ultimo evento de cada pico)
  const usados = [];
  pontos.filter(p => p.b).sort((a, b) => b.ms - a.ms).forEach(p => {
    const px = Math.min(Math.max(x(p.ms), ml + 24), W - mr - 24);
    if(usados.some(u => Math.abs(u - px) < 50)) return;   // nao deixa horarios sobrepostos
    usados.push(px);
    svg += `<text class="graf-hora-ataque" x="${px}" y="${Math.max(mt + 2, y(p.v) - 10)}" text-anchor="middle" fill="${GRAF_VERMELHO}" font-size="11" font-weight="700">${grafHora(p.b.ultimo)}</text>`;
  });

  // ponta da linha ("agora"): pulsa verde no normal, vermelho no ataque
  const ultimoEvento = Math.max(0, ...Array.from(baldes.values()).map(b => b.ultimo));
  const emAtaque = ultimoEvento && (agora - ultimoEvento) <= GRAF_RECENTE_S * 1000;
  const corAgora = emAtaque ? GRAF_VERMELHO : verde;
  svg += `<circle cx="${W - mr}" cy="${y0}" r="4" fill="${corAgora}"><animate attributeName="r" values="4;11" dur="1s" repeatCount="indefinite"/><animate attributeName="opacity" values=".7;0" dur="1s" repeatCount="indefinite"/></circle>`;
  svg += `<circle cx="${W - mr}" cy="${y0}" r="4.5" fill="${corAgora}"/>`;
  svg += `<text x="${W - mr}" y="${H - 8}" text-anchor="end" fill="${corAgora}" font-size="11" font-weight="700">${grafHora(agora)}</text>`;
  svg += `</svg>`;

  // status acima do grafico
  let tipoRecente = '';
  if(emAtaque){
    const a = alerts.find(q => { const t = grafQuando(q); return t !== null && Math.min(t, agora) >= ultimoEvento - 1000; });
    tipoRecente = a ? ' · ' + escapeHtml(a.type) : '';
  }
  const status = emAtaque
    ? `<span class="graf-status ataque"><i></i>ATAQUE DETECTADO${tipoRecente}</span>`
    : `<span class="graf-status normal"><i></i>Tráfego normal</span>`;
  const topo = `<div class="graf-topo">${status}<span class="graf-janela">últimos ${GRAF_JANELA_S} s · ao vivo</span></div>`;

  // detalhes do ponto clicado (continua valendo mesmo se o ponto sair da janela)
  const sel = grafSel ? baldes.get(Number(grafSel)) : null;
  if(grafSel && !sel) grafSel = null;
  let info = '';
  if(sel){
    const tipos = Object.keys(sel.tipos).map(t => `${escapeHtml(t)} (${sel.tipos[t]})`).join(', ');
    info = `<div class="graf-info"><b>${grafHora(sel.ultimo)}</b><br>Frequência: ${sel.eventos} evento(s)<br>Tipo de ataque: ${tipos}<br>Pacotes: ${grafNum(sel.pacotes)}</div>`;
  } else if(baldes.size){
    info = `<div class="graf-dica">Clique em um pico para ver os detalhes.</div>`;
  } else {
    info = `<div class="graf-dica">Nenhum evento ainda: a linha fica em zero enquanto o tráfego estiver normal.</div>`;
  }
  box.innerHTML = topo + svg + info;
}

/* ---- Tipos de evento: pizza ---- */
function renderGraficoPizza(){
  const box = document.getElementById('chart-types');
  if(!box) return;
  const cont = {};
  alerts.forEach(a => { cont[a.type] = (cont[a.type] || 0) + 1; });
  const tipos = Object.keys(cont).sort((a, b) => cont[b] - cont[a]);
  const total = alerts.length;
  if(!total){ box.innerHTML = `<div class="graf-dica">Sem eventos ainda</div>`; return; }

  const S = 170, c = S / 2, R = 60, C = 2 * Math.PI * R;
  let svg = `<svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" class="graf-pizza">`;
  let acc = 0;
  tipos.forEach((t, i) => {
    const len = cont[t] / total * C;
    svg += `<circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="${GRAF_CORES[i % GRAF_CORES.length]}" stroke-width="30" stroke-dasharray="${len} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${c} ${c})"><title>${escapeHtml(t)}: ${cont[t]}</title></circle>`;
    acc += len;
  });
  svg += `<text x="${c}" y="${c + 8}" text-anchor="middle" fill="${cssVar('--text') || '#fff'}" font-size="24" font-weight="700">${total}</text></svg>`;

  const legenda = tipos.map((t, i) =>
    `<div class="graf-leg"><i style="background:${GRAF_CORES[i % GRAF_CORES.length]}"></i>${escapeHtml(t)} <b>${cont[t]}</b></div>`).join('');
  box.innerHTML = `<div class="graf-pizza-wrap">${svg}<div>${legenda}</div></div>`;
}


/* ================= simulacao ================= */
// O painel NAO gera mais alertas sozinho.
// Os alertas da aba Alertas, dos graficos e das estatisticas vem somente do
// Sentinela_Rede.bat (via js/ponte.js).
// A funcao abaixo continua existindo so porque outras telas ainda a chamam.
function toggleSimulation(){}


/* ================= alertas ================= */
document.getElementById('alert-search').addEventListener('input', renderAlerts);
document.querySelectorAll('#view-alertas .filter-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#view-alertas .filter-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    alertStatusFilter = chip.dataset.status;
    renderAlerts();
  });
});

function filteredAlerts(){
  const term = document.getElementById('alert-search').value.trim().toLowerCase();
  return alerts.filter(a => {
    if(alertStatusFilter !== 'todos' && a.status !== alertStatusFilter) return false;
    if(term && !(a.sourceIp.toLowerCase().includes(term) || a.destMachine.toLowerCase().includes(term) || a.type.toLowerCase().includes(term))) return false;
    return true;
  });
}

function renderAlertsPreview(){
  renderBentoAlerts();
  renderBentoSpotlight();
}

function renderBentoAlerts(){
  const wrap = document.getElementById('bento-alerts-list');
  const countEl = document.getElementById('bento-alert-count');
  const abertos = alerts.filter(a => a.status === 'aberto').length;

  if(abertos > 0){ countEl.style.display = ''; countEl.textContent = abertos; }
  else { countEl.style.display = 'none'; }

  if(!alerts.length){
    wrap.innerHTML = `<div class="mini-empty">${machines.length ? 'Nenhum evento detectado ainda.' : 'Ative uma máquina para começar.'}</div>`;
    return;
  }
  wrap.innerHTML = alerts.slice(0, 6).map(a => `
    <div class="mini-item">
      <span class="mini-ico ${a.status}">⚠</span>
      <div class="mini-item-text">
        <div class="mini-item-title">${escapeHtml(a.type)}</div>
        <div class="mini-item-sub">${escapeHtml(a.destMachine)} · ${a.time}</div>
      </div>
    </div>`).join('');
}

function renderBentoSpotlight(){
  const wrap = document.getElementById('bento-spotlight-body');
  const a = alerts[0];
  if(!a){
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML = `
    <div class="event-banner">
      <div>
        <div class="event-banner-label">Último evento detectado</div>
        <div class="event-banner-title">${escapeHtml(a.type)}</div>
        <div class="event-banner-meta"><b>${escapeHtml(a.destMachine)}</b> · IP ${escapeHtml(a.sourceIp)}${a.port ? ' · porta ' + escapeHtml(a.port) : ''} · ${a.time}</div>
      </div>
      <button class="btn event-banner-btn" onclick="document.querySelector('[data-view=alertas]').click()">Ver detalhes</button>
    </div>`;
}

function renderAlerts(){
  const body = document.getElementById('alerts-body');
  const list = filteredAlerts();
  if(!list.length){
    body.innerHTML = `<tr class="empty-row"><td colspan="7">Nenhum alerta encontrado.</td></tr>`;
  } else {
    body.innerHTML = '';
    list.forEach(a => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      tr.innerHTML = `<td>${a.time}</td><td>${escapeHtml(a.sourceIp)}</td><td>${escapeHtml(a.destMachine)}</td>
        <td><span class="atk-name">${escapeHtml(a.type)}</span></td><td>${a.syn}</td><td><span class="badge ${a.status}">${a.status}</span></td>
        <td><button type="button" class="btn-secondary btn-detalhar">Detalhar ataque</button></td>`;
      tr.addEventListener('click', () => openAlertModal(a));
      tr.querySelector('.btn-detalhar').addEventListener('click', e => { e.stopPropagation(); detalharAtaque(a); });
      body.appendChild(tr);
    });
  }
  document.getElementById('alert-count-label').textContent = list.length + ' registro' + (list.length === 1 ? '' : 's');
}

function attackKey(type){
  const t = String(type).toLowerCase();
  if(t.includes('flood')) return 'syn_flood';
  if(t.includes('varredura') || t.includes('scan')) return 'port_scan';
  if(t.includes('incompleta') || t.includes('half')) return 'half_open';
  if(t.includes('força bruta') || t.includes('forca bruta') || t.includes('brute')) return 'brute_force';
  return null;
}
function fillTpl(txt, a){
  return txt.split('{origem}').join(a.sourceIp).split('{destino}').join(a.destMachine)
            .split('{porta}').join(a.port).split('{pacotes}').join(a.syn);
}
function seqHtml(arr, cls){
  return '<div class="atk-seq">' + arr.map(p => `<span class="atk-pkt ${cls}">${escapeHtml(p)}</span>`).join('<span class="atk-arrow">›</span>') + '</div>';
}
function explainHtml(info, a){
  return `
    <div class="atk-sec"><h4>O que é</h4><p>${escapeHtml(info.resumo)}</p></div>
    <div class="atk-sec"><h4>${info.normal.titulo}</h4>${seqHtml(info.normal.pacotes,'ok')}<p>${escapeHtml(info.normal.texto)}</p></div>
    <div class="atk-sec"><h4>${info.malicioso.titulo}</h4>${seqHtml(info.malicioso.pacotes,'bad')}<p>${escapeHtml(info.malicioso.texto)}</p></div>
    ${a ? `<div class="atk-sec"><h4>O que o Sentinela encontrou neste caso</h4><div class="atk-found"><p>${escapeHtml(fillTpl(info.achado, a))}</p></div></div>` : ''}
    <div class="atk-sec"><h4>O que fazer</h4><p>${escapeHtml(a ? fillTpl(info.acao, a) : info.acao.split('{porta}').join('afetada'))}</p></div>`;
}

function openAlertModal(a){
  const key = attackKey(a.type), info = key ? ATTACK_INFO[key] : null;
  showModal(`
    <div class="modal-head"><div class="modal-title">Detalhes do alerta</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <div class="kv"><span class="kv-k">Ataque detectado</span><span class="kv-v"><span class="atk-name">${escapeHtml(info ? info.nome : a.type)}</span></span></div>
      <div class="kv"><span class="kv-k">Data / horário</span><span class="kv-v">${a.date} ${a.time}</span></div>
      <div class="kv"><span class="kv-k">IP de origem</span><span class="kv-v">${escapeHtml(a.sourceIp)}</span></div>
      <div class="kv"><span class="kv-k">MAC de origem</span><span class="kv-v">${escapeHtml(a.mac)}</span></div>
      <div class="kv"><span class="kv-k">SO de origem</span><span class="kv-v">${escapeHtml(a.so)}</span></div>
      <div class="kv"><span class="kv-k">Máquina de destino</span><span class="kv-v">${escapeHtml(a.destMachine)}</span></div>
      <div class="kv"><span class="kv-k">Porta</span><span class="kv-v">${escapeHtml(a.port)}</span></div>
      <div class="kv"><span class="kv-k">Pacotes SYN</span><span class="kv-v">${a.syn}</span></div>
      ${a.local ? `<div class="kv"><span class="kv-k">Local do PC</span><span class="kv-v">${escapeHtml(a.local)}</span></div>` : ''}
      ${a.simulado ? `
      <div class="kv"><span class="kv-k">Origem do alerta</span><span class="kv-v">Simulação didática (nenhum ataque real)</span></div>
      <div class="kv"><span class="kv-k">Respostas simuladas</span><span class="kv-v">${Number(a.respostas || 0).toLocaleString('pt-BR')} de ${Number(a.syn).toLocaleString('pt-BR')} pacotes</span></div>
      <div class="kv"><span class="kv-k">Sem resposta (modelo)</span><span class="kv-v">${Number(a.semResposta || 0).toLocaleString('pt-BR')} pacotes</span></div>
      <div class="kv"><span class="kv-k">Teste de ping</span><span class="kv-v">${a.ping ? 'O PC respondeu' : 'O PC não respondeu'}</span></div>` : ''}
      <div class="kv"><span class="kv-k">Status</span><span class="kv-v"><span class="badge ${a.status}">${a.status}</span></span></div>
      ${info ? `<button class="btn-secondary atk-toggle" id="atk-toggle">Entender este ataque</button><div id="atk-explain" style="display:none;">${explainHtml(info, a)}</div>` : ''}
      <div class="modal-actions">
        <button class="btn-primary" id="toggle-status">${a.status === 'aberto' ? 'Marcar como resolvido' : 'Reabrir alerta'}</button>
      </div>
    </div>`, true);
  const tg = document.getElementById('atk-toggle');
  if(tg) tg.addEventListener('click', () => {
    const box = document.getElementById('atk-explain');
    const aberto = box.style.display !== 'none';
    box.style.display = aberto ? 'none' : '';
    tg.textContent = aberto ? 'Entender este ataque' : 'Esconder explicação';
  });
  document.getElementById('toggle-status').addEventListener('click', () => {
    a.status = a.status === 'aberto' ? 'resolvido' : 'aberto';
    closeModal(); renderAlerts(); renderAlertsPreview(); updateStats();
  });
}

const PC_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 176" class="det-ico" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><g stroke="#0b1217" stroke-width="3"><polygon points="14,34 30,16 84,16 68,34" fill="#c4c9cc"/><polygon points="68,34 84,16 84,122 68,140" fill="#6d7377"/><rect x="14" y="34" width="54" height="106" fill="#9aa0a4"/><rect x="20" y="41" width="42" height="11" fill="#7d8387" stroke-width="2.4"/><rect x="20" y="56" width="42" height="11" fill="#7d8387" stroke-width="2.4"/><rect x="20" y="71" width="42" height="11" fill="#7d8387" stroke-width="2.4"/><rect x="20" y="88" width="42" height="40" fill="#8a9094" stroke-width="2.4"/><rect x="22" y="131" width="10" height="5" fill="#2b3237" stroke-width="2"/><rect x="36" y="131" width="10" height="5" fill="#2b3237" stroke-width="2"/><polygon points="182,56 190,50 190,124 182,130" fill="#6d7377"/><rect x="74" y="56" width="108" height="74" fill="#9aa0a4"/><rect x="80" y="62" width="96" height="58" fill="#1e9be0" stroke-width="2.4"/><rect x="116" y="130" width="16" height="12" fill="#7d8387" stroke-width="2.4"/><ellipse cx="124" cy="146" rx="30" ry="7" fill="#9aa0a4"/><polygon points="52,152 122,152 130,166 44,166" fill="#4a5258"/><ellipse cx="164" cy="160" rx="11" ry="9" fill="#5b6268"/></g><g stroke="none"><circle cx="57" cy="46" r="2.6" fill="#f2d21b"/><circle cx="57" cy="61" r="2.6" fill="#f2d21b"/><circle cx="57" cy="76" r="2.6" fill="#f2d21b"/><circle cx="30" cy="98" r="3.6" fill="#f08aa0"/><circle cx="30" cy="112" r="6.2" fill="#1e88e5"/><polygon points="104,120 128,62 142,62 118,120" fill="#8fd0f3"/><polygon points="126,120 150,62 157,62 133,120" fill="#8fd0f3"/></g><g stroke="#9aa0a4" stroke-width="1.6" fill="none"><path d="M56,157h66M54,161h70"/><path d="M164,152v8" stroke="#0b1217"/></g></svg>';

// "Detalhar ataque": dados do PC virtual (atacante), da maquina atacada e do ataque
function detalharAtaque(a){
  const key = attackKey(a.type), info = key ? ATTACK_INFO[key] : null;
  const maq = machines.find(m => m.ip === a.destIp) || machines.find(m => m.name === a.destMachine) || {};
  const v = x => (x === undefined || x === null || x === '' || x === '—') ? '—' : escapeHtml(x);
  const kv = (k, val) => `<div class="kv"><span class="kv-k">${k}</span><span class="kv-v">${val}</span></div>`;
  showModal(`
    <div class="modal-head"><div class="modal-title">Detalhar ataque</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <div class="det-grupo atq">
        <div class="det-cab">${PC_SVG}<div><h4>PC virtual · atacante</h4><b>${v(a.origemNome || 'PC Virtual')}</b></div></div>
        ${kv('IP', v(a.sourceIp))}${kv('MAC', v(a.mac))}${kv('Versão', v(a.origemVersao || a.so))}
      </div>
      <div class="det-grupo">
        <div class="det-cab">${PC_SVG}<div><h4>Máquina atacada</h4><b>${v(a.destMachine)}</b></div></div>
        ${kv('IP', v(a.destIp))}${kv('MAC', v(a.destMac || maq.mac))}${kv('Hostname', v(a.destHost || maq.host))}
        ${kv('Sistema', v(a.destSo || maq.so))}${kv('Local do PC', v(a.local || maq.location))}${kv('Porta atacada', v(a.port))}
      </div>
      <div class="det-grupo">
        <div class="det-cab"><div><h4>Dados do ataque</h4><b>${v(info ? info.nome : a.type)}</b></div></div>
        ${kv('Data / horário', v(a.date + ' ' + a.time))}${kv('Pacotes SYN', v(a.syn))}
        ${a.simulado ? kv('Origem do alerta', 'Simulação didática (nenhum ataque real)')
          + kv('Respostas simuladas', Number(a.respostas || 0).toLocaleString('pt-BR') + ' de ' + Number(a.syn).toLocaleString('pt-BR') + ' pacotes')
          + kv('Sem resposta (modelo)', Number(a.semResposta || 0).toLocaleString('pt-BR') + ' pacotes')
          + kv('Teste de ping', a.ping ? 'O PC respondeu' : 'O PC não respondeu') : ''}
        ${kv('Status', `<span class="badge ${a.status}">${a.status}</span>`)}
      </div>
      ${info ? `<button class="btn-secondary atk-toggle" id="det-toggle">Entender este ataque</button><div id="det-explain" style="display:none;">${explainHtml(info, a)}</div>` : ''}
      <div class="modal-actions">
        <button class="btn-primary" id="det-status">${a.status === 'aberto' ? 'Marcar como resolvido' : 'Reabrir alerta'}</button>
      </div>
    </div>`, true);
  const tg = document.getElementById('det-toggle');
  if(tg) tg.addEventListener('click', () => {
    const box = document.getElementById('det-explain');
    const aberto = box.style.display !== 'none';
    box.style.display = aberto ? 'none' : '';
    tg.textContent = aberto ? 'Entender este ataque' : 'Esconder explicação';
  });
  document.getElementById('det-status').addEventListener('click', () => {
    a.status = a.status === 'aberto' ? 'resolvido' : 'aberto';
    closeModal(); renderAlerts(); renderAlertsPreview(); updateStats();
  });
}

document.getElementById('open-attack-guide').addEventListener('click', () => {
  showModal(`
    <div class="modal-head"><div class="modal-title">Guia de ataques</div><button class="modal-close" onclick="closeModal()">&times;</button></div>
    <div class="modal-body">
      <div class="modal-note">Tipos de ataque que o Sentinela identifica. Abra cada um para ver como é o comportamento normal e como o ataque se diferencia dele.</div>
      ${Object.values(ATTACK_INFO).map(inf => `<details class="atk-item"><summary>${escapeHtml(inf.nome)}</summary>${explainHtml(inf, null)}</details>`).join('')}
    </div>`, true);
});

document.getElementById('export-csv').addEventListener('click', () => {
  if(!alerts.length){ alert('Não há alertas para exportar ainda.'); return; }
  const header = ['Data','Horário','IP origem','MAC origem','SO origem','Máquina destino','IP destino','Ataque','Porta','Pacotes SYN','Status'];
  const rows = alerts.map(a => [a.date, a.time, a.sourceIp, a.mac, a.so, a.destMachine, a.destIp, a.type, a.port, a.syn, a.status]);
  const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'alertas-sentinela.csv';
  link.click();
});

function showToast(a){
  const wrap = document.getElementById('toast-wrap');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<div class="toast-title">Ataque detectado — ${escapeHtml(a.type)}</div><div class="toast-body">${escapeHtml(a.sourceIp)} → ${escapeHtml(a.destMachine)} · ${a.syn} pacotes SYN</div>`;
  wrap.appendChild(toast);
  setTimeout(() => toast.remove(), 6000);
}

function updateStats(){
  const open = alerts.filter(a => a.status === 'aberto').length;
  document.getElementById('stat-open').textContent = open;
  document.getElementById('stat-alerts').textContent = alerts.length;
  document.getElementById('stat-last').textContent = alerts[0] ? alerts[0].time : '—';
  document.getElementById('nav-alert-count').textContent = alerts.length;
}


/* ================= ponte ================= */
// Ponte com o programa do Sentinela (scanner): guarda os PCs de cada usuario e
// recebe os alertas enviados pelo simulador em CMD.
const PONTE_API = 'http://127.0.0.1:8765';
let ponteAtiva = false, ponteSeq = 0, ponteTimer = null, ponteDeb = null, ponteAssin = '';

function pontePar(){
  return 'user=' + encodeURIComponent(currentUser.username) + '&hash=' + encodeURIComponent(currentUser.password);
}

function ponteMaquinas(){
  return machines.map(m => ({ id: m.id, name: m.name, ip: m.ip, host: m.host || '', mac: m.mac || '', so: m.so || '', location: m.location || '', status: m.status }));
}

function ponteSincronizar(imediato){
  if(!ponteAtiva || !currentUser) return;
  const lista = ponteMaquinas();
  const assin = JSON.stringify([lista.map(m => [m.id, m.name, m.ip, m.host, m.mac, m.so, m.location]), locations]);
  if(!imediato && assin === ponteAssin) return;
  clearTimeout(ponteDeb);
  ponteDeb = setTimeout(async () => {
    try{
      const r = await fetch(PONTE_API + '/sincronizar', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          username: currentUser.username, email: currentUser.email || '',
          name: ((currentUser.name || '') + ' ' + (currentUser.lastName || '')).trim() || currentUser.username,
          hash: currentUser.password, maquinas: lista, locais: locations
        })
      });
      if(r.ok) ponteAssin = assin;
    }catch(e){}
  }, imediato ? 0 : 500);
}

function ponteMontarAlerta(a){
  return { id: nextAlertId++, time: a.time, date: a.date, sourceIp: a.sourceIp, mac: a.mac || '—', so: a.so,
           destMachine: a.destMachine, destIp: a.destIp, type: a.type, port: String(a.port), syn: a.syn, status: 'aberto',
           simulado: !!a.simulado, respostas: a.respostas, semResposta: a.semResposta, ping: a.ping, local: a.local || '',
           origemNome: a.origemNome || '', origemVersao: a.origemVersao || '',
           destMac: a.destMac || '', destHost: a.destHost || '', destSo: a.destSo || '' };
}

function pontePintar(){
  renderMachines(); renderAlerts(); renderAlertsPreview(); updateCharts(); updateStats();
}

// historico: alertas antigos guardados no programa (sem aviso na tela)
function ponteCarregarHistorico(lista){
  lista.forEach(a => {
    alerts.push(ponteMontarAlerta(a));
    typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
  });
  alerts.sort((x, y) => y.id - x.id);
}

// alertas novos enviados pelo CMD
function ponteReceber(lista){
  lista.forEach(a => {
    const alerta = ponteMontarAlerta(a);
    alerts.unshift(alerta);
    typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
    timelineBuckets.push({ label: alerta.time, count: 1 });
    if(timelineBuckets.length > 15) timelineBuckets.shift();
    const maq = machines.find(m => m.id === a.maquinaId);
    if(maq){
      maq.status = 'alerta';
      setTimeout(() => { maq.status = 'online'; renderMachines(); }, 4000);
    }
    showToast(alerta);
  });
}

async function ponteBuscar(){
  try{
    const r = await fetch(PONTE_API + '/alertas?' + pontePar() + '&desde=' + ponteSeq, { cache: 'no-store' });
    const d = await r.json();
    if(!d.ok) return;
    if(d.sync) ponteSincronizar(true);   // o simulador pediu a lista atualizada
    ponteSeq = d.seq;
    if(d.alertas.length){ ponteReceber(d.alertas); pontePintar(); }
  }catch(e){ ponteAtiva = false; ponteAssin = ''; }   // programa fechou: volta a tentar conectar
}

// Conecta ao programa local. Pode ser chamada varias vezes: se o programa ainda nao
// estiver ligado, tenta de novo depois (o painel pode ser aberto antes do simulador).
async function ponteConectar(){
  try{
    const r = await fetch(PONTE_API + '/dados?' + pontePar(), { cache: 'no-store' });
    const d = await r.json();
    if(d.ok){
      // painel vazio (pagina recarregada): recupera o que o programa guardou
      if(!machines.length && d.maquinas.length){
        machines = d.maquinas.map(m => ({ id: m.id, name: m.name, ip: m.ip, host: m.host, mac: m.mac, so: m.so, location: m.location, status: 'online' }));
        nextMachineId = Math.max(...machines.map(m => m.id)) + 1;
      }
      (d.locais || []).forEach(l => { if(!locations.some(x => x.toLowerCase() === l.toLowerCase())) locations.push(l); });
      if(!alerts.length && d.alertas.length) ponteCarregarHistorico(d.alertas);
      ponteSeq = d.seq;
      pontePintar();
    }
  }catch(e){ return false; }
  ponteAtiva = true;
  ponteSincronizar(true);   // manda todos os PCs que ja estao no painel
  return true;
}

async function ponteTic(){
  if(!currentUser) return;
  if(ponteAtiva) await ponteBuscar();
  else await ponteConectar();
}

async function ponteIniciar(){
  clearInterval(ponteTimer);
  ponteAtiva = false; ponteSeq = 0; ponteAssin = '';
  if(!currentUser) return;
  await ponteConectar();
  ponteTimer = setInterval(ponteTic, 2000);
}

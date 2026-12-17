/* Sentinela IDS - scripts das paginas PHP. Cada bloco so roda na pagina que tem o seu elemento. */

/* ---- Notificacoes (todas as paginas) ---- */
(function () {
  var badge  = document.getElementById('notif-badge');
  var wrap   = document.getElementById('toast-wrap');
  var ultimo = parseInt(wrap && wrap.dataset.ultimo, 10) || 0;
  if (!badge || !wrap) return;

  function mostrarToast(texto) {
    var t = document.createElement('div');
    t.className = 'toast';
    var a = document.createElement('div'); a.className = 'toast-title'; a.textContent = 'Nova notificação';
    var b = document.createElement('div'); b.className = 'toast-body';  b.textContent = texto;
    t.appendChild(a); t.appendChild(b);
    t.style.cursor = 'pointer';
    t.onclick = function () { location.href = 'notificacoes.php'; };
    wrap.appendChild(t);
    setTimeout(function () { t.remove(); }, 6000);
  }

  function atualizar() {
    fetch('notificacoes_contagem.php?ultimo=' + ultimo, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        badge.textContent = d.nao_lidas > 99 ? '99+' : d.nao_lidas;
        badge.hidden = d.nao_lidas === 0;
        (d.novas || []).forEach(function (n) { mostrarToast(n.texto); });
        if (d.ultimo_id > ultimo) ultimo = d.ultimo_id;
      })
      .catch(function () {});
  }
  setInterval(atualizar, 15000);
})();

/* ---- Painel: graficos (dashboard.php) ---- */
(function () {
  if (!document.getElementById('dados-painel')) return;
const dados = JSON.parse(document.getElementById('dados-painel').textContent);
const css       = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const corAccent = css('--accent');
const corGrid   = css('--chart-grid');
const corTexto  = css('--chart-text');
const corSurf   = css('--surface');
Chart.defaults.font.family = css('--font');

new Chart(document.getElementById('chart-timeline'), {
  type: 'bar',
  data: {
    labels: dados.dias,
    datasets: [{
      label: 'Alertas',
      data: dados.totais,
      backgroundColor: corAccent,
      borderRadius: 8,
      borderSkipped: false,
      maxBarThickness: 38,
    }]
  },
  options: {
    plugins: { legend: { display: false } },
    scales: {
      y: { beginAtZero: true, ticks: { precision: 0, color: corTexto }, grid: { color: corGrid }, border: { display: false } },
      x: { ticks: { color: corTexto }, grid: { display: false }, border: { display: false } }
    }
  }
});

if (dados.tipos.length) {
new Chart(document.getElementById('chart-types'), {
  type: 'doughnut',
  data: {
    labels: dados.tipos,
    datasets: [{
      data: dados.tiposTotais,
      backgroundColor: [corAccent, '#fbbf24', '#f43f5e', '#a78bfa', '#38bdf8', '#78716c'],
      borderColor: corSurf,
      borderWidth: 3,
      hoverOffset: 6,
    }]
  },
  options: {
    cutout: '68%',
    plugins: { legend: { position: 'bottom', labels: { color: corTexto, boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14, font: { size: 11.5 } } } }
  }
});
} else {
document.getElementById('chart-types').closest('.panel-body').innerHTML =
  '<div class="mini-empty">Sem dados suficientes ainda.</div>';
}
})();

/* ---- Alertas (alertas.php) ---- */
(function () {
  if (!document.getElementById('abrir-guia')) return;
  var backdrop = document.getElementById('modal-backdrop');
  var modal    = document.getElementById('modal');

  function abrir(titulo, tplId) {
    var tpl = document.getElementById(tplId);
    modal.innerHTML = '<div class="modal-head"><div class="modal-title"></div>' +
      '<button type="button" class="modal-close">&times;</button></div><div class="modal-body"></div>';
    modal.querySelector('.modal-title').textContent = titulo;
    modal.querySelector('.modal-body').appendChild(tpl.content.cloneNode(true));
    modal.querySelector('.modal-close').onclick = fechar;
    var btn = modal.querySelector('.atk-toggle');
    if (btn) btn.onclick = function () {
      var box = modal.querySelector('.atk-explain');
      var aberto = box.style.display !== 'none';
      box.style.display = aberto ? 'none' : '';
      btn.textContent = aberto ? 'Entender este ataque' : 'Esconder explicação';
    };
    backdrop.classList.add('active');
  }
  function fechar() { backdrop.classList.remove('active'); }

  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) fechar(); });
  document.getElementById('abrir-guia').addEventListener('click', function () { abrir('Guia de ataques', 'tpl-guia'); });
  document.querySelectorAll('.alerta-row').forEach(function (tr) {
    tr.addEventListener('click', function () { abrir('Detalhes do alerta', 'tpl-' + tr.dataset.id); });
  });
})();

/* ---- Cadastro automatico (cadastro_maquinas.php) ---- */
(function () {
  if (!document.getElementById('cadastro-app')) return;
  var CSRF = document.getElementById('cadastro-app').dataset.csrf;
  var API  = 'http://127.0.0.1:8765';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };

  var abaAuto = false;
  function aba(nome) {
    abaAuto = nome === 'auto';
    document.querySelectorAll('.cm-tab').forEach(function (b) { b.classList.toggle('on', b.dataset.aba === nome); });
    $('pane-manual').classList.toggle('on', nome === 'manual');
    $('pane-auto').classList.toggle('on', abaAuto);
    if (abaAuto) poll();
    try { history.replaceState(null, '', nome === 'auto' ? '#auto' : '#manual'); } catch (e) {}
  }
  document.querySelectorAll('.cm-tab').forEach(function (b) { b.onclick = function () { aba(b.dataset.aba); }; });

  function lerPref(k, pad) { try { var v = localStorage.getItem('sent_cm_' + k); return v === null ? pad : v; } catch (e) { return pad; } }
  function gravarPref(k, v) { try { localStorage.setItem('sent_cm_' + k, v); } catch (e) {} }
  $('opt-auto').checked = lerPref('auto', '1') === '1';
  $('opt-cont').checked = lerPref('cont', '0') === '1';
  $('opt-min').value    = lerPref('min', '5');
  $('opt-local').value  = lerPref('local', '');
  $('opt-auto').onchange  = function () { gravarPref('auto', this.checked ? '1' : '0'); ultimaAssinatura = ''; };
  $('opt-min').onchange   = function () { gravarPref('min', this.value); proximoCiclo = 0; };
  $('opt-local').onchange = function () { gravarPref('local', this.value); };
  $('opt-cont').onchange  = function () {
    gravarPref('cont', this.checked ? '1' : '0'); proximoCiclo = 0;
    if (this.checked && estado !== 'varrendo') cmd('iniciar');
  };

  var achados = [], estado = '', situacao = {}, ultimaAssinatura = '', enviando = false, proximoCiclo = 0;

  function cmd(c) { return fetch(API + '/cmd/' + c).catch(function () {}).then(poll); }
  document.querySelectorAll('[data-cmd]').forEach(function (b) { b.onclick = function () { cmd(b.dataset.cmd); }; });

  function poll() {
    if (!abaAuto && !$('opt-cont').checked) return;
    fetch(API + '/status', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        achados = s.achados || []; estado = s.estado;
        var extra = '';
        if ($('opt-cont').checked && estado === 'concluído') {
          if (!proximoCiclo) proximoCiclo = Date.now() + parseInt($('opt-min').value, 10) * 60000;
          var falta = Math.max(0, Math.round((proximoCiclo - Date.now()) / 1000));
          extra = ' • Próxima busca em ' + Math.floor(falta / 60) + ':' + ('0' + (falta % 60)).slice(-2);
          if (falta === 0) { proximoCiclo = 0; cmd('iniciar'); }
        } else { proximoCiclo = 0; }
        $('sc-status').textContent = '✅ Scanner conectado • Seu IP: ' + s.meu_ip + ' • Rede: ' + s.rede + '.0/24 • Estado: ' + s.estado +
          ' • Progresso: ' + (s.proximo - 1) + '/' + s.total + ' • Encontrados: ' + achados.length + extra;
        $('sc-bar').value = s.proximo - 1;
        desenharAchados();
        if ($('opt-auto').checked) enviar(false);
      })
      .catch(function () {
        $('sc-status').textContent = '⚠️ Scanner offline. Execute Sentinela_Rede.bat neste computador.';
      });
  }

  function desenharAchados() {
    $('sc-tb').innerHTML = achados.length ? achados.map(function (a) {
      var sit = situacao[a.ip];
      var txt = sit === 'novo' ? '<span class="cm-sit-novo">✔ Cadastrado agora</span>' : sit === 'existente' ? '<span class="cm-sit-existente">já cadastrado</span>' : '—';
      return '<tr><td class="cm-mono">' + esc(a.ip) + '</td><td class="cm-mono">' + esc(a.mac) + '</td><td>' + esc(a.so) + '</td><td>' + esc(a.host) + '</td><td>' + txt + '</td></tr>';
    }).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--text-faint)">Nenhum computador encontrado ainda.</td></tr>';
  }

  function enviar(forcar) {
    if (enviando || !achados.length) return;
    var ass = JSON.stringify(achados.map(function (a) { return [a.ip, a.mac, a.host]; }));
    if (!forcar && ass === ultimaAssinatura) return;
    enviando = true;
    var fd = new FormData();
    fd.append('csrf', CSRF);
    fd.append('achados', JSON.stringify(achados));
    fd.append('location_id', $('opt-local').value);
    fetch('cadastro_auto_sync.php', { method: 'POST', body: fd, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        enviando = false;
        if (!d.ok) { $('cm-msg').textContent = '❌ ' + (d.erro || 'Falha ao cadastrar.'); return; }
        ultimaAssinatura = ass;
        (d.itens || []).forEach(function (i) { if (situacao[i.ip] !== 'novo') situacao[i.ip] = i.situacao; });
        $('cm-msg').textContent = d.novos > 0 ? '✅ ' + d.novos + ' computador(es) novo(s) cadastrado(s).' : (forcar ? 'Nenhum computador novo: todos já estavam cadastrados.' : $('cm-msg').textContent);
        desenharAchados();
        if (d.novos > 0) atualizarLista();
      })
      .catch(function () { enviando = false; $('cm-msg').textContent = '❌ Não foi possível falar com o servidor.'; });
  }
  $('btn-agora').onclick = function () { if (!achados.length) { $('cm-msg').textContent = 'Nenhum computador encontrado ainda.'; return; } enviar(true); };

  function atualizarLista() {
    var qs = new URLSearchParams(location.search); qs.set('parcial', '1');
    fetch('cadastro_maquinas.php?' + qs.toString(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (h) { $('lista').innerHTML = h; });
  }
  $('lista').addEventListener('change', function (e) {
    if (!e.target.classList.contains('sel-local')) return;
    var fd = new FormData();
    fd.append('csrf', CSRF); fd.append('id', e.target.dataset.id); fd.append('location_id', e.target.value);
    fetch('maquina_local.php', { method: 'POST', body: fd, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.ok) atualizarLista(); else alert(d.erro || 'Não foi possível salvar o local.'); })
      .catch(function () { alert('Não foi possível salvar o local.'); });
  });

  setInterval(poll, 1500);
  if (location.hash === '#auto') aba('auto');
  else if ($('opt-cont').checked) poll();
})();

/* ---- Formulario de maquina (maquina_form.php) ---- */
(function () {
  if (!document.getElementById('detectar')) return;
document.getElementById('detectar').addEventListener('click', function () {
  var msg = document.getElementById('detectar-msg');
  var f = document.querySelector('form.modal-form');
  msg.style.display = ''; msg.textContent = 'Detectando...';
  fetch('detectar_dispositivo.php', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d.ip)       f.elements['ip'].value = d.ip;
      if (d.hostname) f.elements['hostname'].value = d.hostname;
      if (d.mac)      f.elements['mac'].value = d.mac;
      if (d.so && !f.elements['so'].value) f.elements['so'].value = d.so;
      if (d.hostname && !f.elements['name'].value) f.elements['name'].value = d.hostname.split('.')[0].toUpperCase();
      var faltou = [];
      if (!d.ip) faltou.push('IP'); if (!d.hostname) faltou.push('hostname'); if (!d.mac) faltou.push('MAC');
      msg.textContent = d.aviso || (faltou.length ? 'Não foi possível obter: ' + faltou.join(', ') + '. Preencha manualmente.' : 'IP, MAC e hostname detectados. Confira antes de salvar.');
    })
    .catch(function () { msg.textContent = 'Falha na detecção. Preencha os campos manualmente.'; });
});
})();

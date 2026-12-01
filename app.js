// ============================================================
// CONTROLE DE PRODUÇÃO — SENAI SC
// Arquivo: app.js (o "cérebro" do site)
// O site tem 3 trabalhos: buscar dados da planilha,
// calcular os totais e desenhar na tela (cards e gráficos).
// ============================================================

// ---------- BLOCO 1: CONFIGURAÇÃO (as "variáveis de memória") ----------

// API_URL é o endereço do "garçom" (Apps Script) que busca e
// entrega os dados da planilha.
const API_URL = 'https://script.google.com/macros/s/AKfycbwlUUfMgLKlAjDcKmTOlvZ4kBc5GLPVNTQ7JIJOTqSH5QUBvrhsvR0ockDrFa3PqmPb/exec';

// Tempo que o site guarda os dados na memória antes de buscar de novo.
// 30000 milissegundos = 30 segundos. Evita pedir tudo à planilha a cada clique.
const CACHE_TTL = 30000;

// "cache" é a gaveta onde ficam os dados buscados,
// junto com a hora (ts) em que foram buscados.
let cache = { dados: null, ts: 0 };

// Gráficos criados ficam guardados aqui, para poder destruir
// o antigo antes de criar o novo (senão eles se sobrepõem).
let charts = {};

// Recupera a senha salva no navegador. Se você já digitou antes,
// o site não pergunta de novo.
let senhaAdmin = localStorage.getItem('senhaAdmin') || '';

// ---------- BLOCO 2: BUSCAR DADOS ----------

// Lógica: "se tenho dados na gaveta e eles têm menos de 30 segundos,
// uso eles. Senão, busco de novo na planilha."
// O try/catch é a rede de segurança: se a internet falhar,
// mostra o aviso em vez de quebrar a página.
async function carregarDados(force) {
  if (!force && cache.dados && Date.now() - cache.ts < CACHE_TTL) return cache.dados;
  try {
    const res = await fetch(API_URL);
    cache.dados = await res.json();
    cache.ts = Date.now();
    return cache.dados;
  } catch (e) {
    mostrarToast('Falha na conexão com a planilha', true);
    return cache.dados || { tampinhas: [], triturado: [], pecas: [], pacotes: [], cadastro: [] };
  }
}

// Mostra a mensagem rápida na parte de baixo da tela (toast).
// Se "erro" for true, ela aparece em vermelho.
function mostrarToast(msg, erro) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (erro ? ' erro' : '');
  setTimeout(() => t.className = 'toast', 3000);
}

// ---------- BLOCO 3: FERRAMENTAS DE CÁLCULO (as "peças de Lego") ----------
// Funções pequenas que o resto do código reaproveita.

// Transforma uma data em rótulo de mês, ex.: "set/26".
function mesDe(iso) {
  if (!iso) return 'Sem data';
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
}

// Soma uma coluna inteira. Ex.: soma todos os "kg" de tampinhas.
// O reduce é um "acumulador": começa em 0 e vai somando item por item.
function somar(arr, campo) {
  return arr.reduce((s, r) => s + (parseFloat(r[campo]) || 0), 0);
}

// Junta os valores por categoria. Ex.: soma quanto veio de cada COR.
// Monta um objeto tipo { Azul: 120, Preto: 80 }.
function agrupar(arr, campo, valorCampo) {
  const map = {};
  arr.forEach(r => {
    const k = r[campo] || 'Outros';
    map[k] = (map[k] || 0) + (parseFloat(r[valorCampo]) || 0);
  });
  return map;
}

// Igual à anterior, mas agrupa por MÊS (ex.: "set/26") e já ordena.
function agruparPorMes(arr, valorCampo) {
  const map = {};
  arr.forEach(r => {
    const k = mesDe(r.data);
    map[k] = (map[k] || 0) + (parseFloat(r[valorCampo]) || 0);
  });
  return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
}

// Lê o seletor de período (7/30/90 dias) e descarta os registros
// mais antigos que o limite escolhido.
function filtrarPorPeriodo(arr) {
  const dias = parseInt(document.getElementById('selPeriodo').value);
  if (!dias) return arr;
  const limite = new Date();
  limite.setDate(limite.getDate() - dias);
  return arr.filter(r => {
    if (!r.data) return false;
    return new Date(r.data) >= limite;
  });
}

// Aplica o filtro de período nas 4 tabelas de uma vez.
// O cadastro de cores não é filtrado (a lista de cores é sempre toda).
function dadosFiltrados() {
  const d = cache.dados;
  return {
    tampinhas: filtrarPorPeriodo(d.tampinhas),
    triturado: filtrarPorPeriodo(d.triturado),
    pecas: filtrarPorPeriodo(d.pecas),
    pacotes: filtrarPorPeriodo(d.pacotes),
    cadastro: d.cadastro
  };
}

// ---------- BLOCO 4: DESENHAR NA TELA ----------

// Monta os 5 cards do topo. O truque é o innerHTML: escreve HTML
// dentro da div de cards, um card para cada item da lista.
function renderKpis(dados) {
  const totalTampinhas = somar(dados.tampinhas, 'kg');
  const totalTriturado = somar(dados.triturado, 'peso');
  const totalPecas = somar(dados.pecas, 'quantidade');
  const totalPacotes = somar(dados.pacotes, 'quantidade');
  const rendimento = totalTriturado > 0 ? (totalPecas / totalTriturado) : 0;

  const cards = [
    { label: 'Tampinhas (kg)', valor: totalTampinhas.toFixed(1) + ' kg' },
    { label: 'Triturado (kg)', valor: totalTriturado.toFixed(1) + ' kg' },
    { label: 'Peças produzidas', valor: totalPecas },
    { label: 'Pacotes produzidos', valor: totalPacotes },
    { label: 'Rendimento (peças/kg)', valor: rendimento.toFixed(2) }
  ];
  document.getElementById('kpiCards').innerHTML = cards.map(c =>
    `<div class="card"><span>${c.label}</span><strong>${c.valor}</strong></div>`
  ).join('');
}

// Antes de criar um gráfico, DESTRÓI o antigo (charts[id].destroy()).
// Sem isso, os gráficos se sobrepõem a cada atualização.
function criarChart(id, config) {
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(document.getElementById(id), config);
}

// Cria os 4 gráficos do Dashboard usando as funções de cálculo
// do Bloco 3: barras por mês, pizza por cor, linhas de rendimento
// e barras de pacotes.
function renderCharts(dados) {
  // Gráfico 1: barras — tampinhas (kg) por mês
  const porMes = agruparPorMes(dados.tampinhas, 'kg');
  criarChart('chartMes', {
    type: 'bar',
    data: {
      labels: porMes.map(x => x[0]),
      datasets: [{ label: 'Tampinhas (kg)', data: porMes.map(x => x[1]), backgroundColor: '#F47920' }]
    },
    options: { responsive: true, plugins: { legend: { display: false } } }
  });

  // Gráfico 2: pizza — distribuição por cor
  const porCor = agrupar(dados.tampinhas, 'cor', 'kg');
  criarChart('chartCor', {
    type: 'pie',
    data: {
      labels: Object.keys(porCor),
      datasets: [{ data: Object.values(porCor), backgroundColor: ['#003087', '#F47920', '#5B9BD5', '#A5A5A5', '#FFC000', '#70AD47'] }]
    },
    options: { responsive: true }
  });

  // Gráfico 3: linhas — triturado x peças por mês (rendimento)
  const rendPecas = agruparPorMes(dados.pecas, 'quantidade');
  const rendTrit = agruparPorMes(dados.triturado, 'peso');
  const labels = [...new Set([...rendPecas.map(x => x[0]), ...rendTrit.map(x => x[0])])].sort();
  criarChart('chartRendimento', {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Triturado (kg)', data: labels.map(m => (rendTrit.find(x => x[0] === m) || [0, 0])[1]), borderColor: '#003087', tension: 0.3 },
        { label: 'Peças', data: labels.map(m => (rendPecas.find(x => x[0] === m) || [0, 0])[1]), borderColor: '#F47920', tension: 0.3 }
      ]
    },
    options: { responsive: true }
  });

  // Gráfico 4: barras — pacotes por mês
  const pacotesMes = agruparPorMes(dados.pacotes, 'quantidade');
  criarChart('chartPacotes', {
    type: 'bar',
    data: {
      labels: pacotesMes.map(x => x[0]),
      datasets: [{ label: 'Pacotes', data: pacotesMes.map(x => x[1]), backgroundColor: '#003087' }]
    },
    options: { responsive: true, plugins: { legend: { display: false } } }
  });
}

// Dashboard de etapas (aba Fluxo). Calcula os SALDOS — o que ficou
// parado: tampinhas - triturado = aguardando trituração.
// Monta as barras de progresso com porcentagem de cada etapa.
function renderFluxo() {
  const d = dadosFiltrados();
  const totalTampinhas = somar(d.tampinhas, 'kg');
  const totalTriturado = somar(d.triturado, 'peso');
  const totalPecasKg = somar(d.pecas, 'peso');
  const totalPecas = somar(d.pecas, 'quantidade');
  const totalPacotes = somar(d.pacotes, 'quantidade');

  const saldoTrituracao = Math.max(totalTampinhas - totalTriturado, 0);
  const saldoProducao = Math.max(totalTriturado - totalPecasKg, 0);

  const etapas = [
    { nome: 'Tampinhas coletadas', valor: totalTampinhas.toFixed(1) + ' kg', cor: '#F47920', pct: 100 },
    { nome: 'Material triturado', valor: totalTriturado.toFixed(1) + ' kg', cor: '#003087', pct: totalTampinhas > 0 ? (totalTriturado / totalTampinhas * 100) : 0 },
    { nome: 'Peças produzidas', valor: totalPecasKg.toFixed(1) + ' kg (' + totalPecas + ' peças)', cor: '#70AD47', pct: totalTriturado > 0 ? (totalPecasKg / totalTriturado * 100) : 0 },
    { nome: 'Pacotes produzidos', valor: totalPacotes + ' pacotes', cor: '#5B9BD5', pct: 100 }
  ];

  document.getElementById('fluxoEtapas').innerHTML = etapas.map(e => `
    <div class="fluxo-etapa">
      <div class="fluxo-info"><span>${e.nome}</span><strong>${e.valor}</strong></div>
      <div class="fluxo-barra"><div class="fluxo-preenchido" style="width:${Math.min(e.pct, 100)}%;background:${e.cor}"></div></div>
    </div>
  `).join('') + `
    <div class="fluxo-saldos">
      <div class="card"><span>Aguardando trituração</span><strong>${saldoTrituracao.toFixed(1)} kg</strong></div>
      <div class="card"><span>Aguardando produção de peças</span><strong>${saldoProducao.toFixed(1)} kg</strong></div>
    </div>`;

  criarChart('chartFluxo', {
    type: 'bar',
    data: {
      labels: ['Tampinhas', 'Triturado', 'Peças (kg)'],
      datasets: [{
        label: 'Volume (kg)',
        data: [totalTampinhas, totalTriturado, totalPecasKg],
        backgroundColor: ['#F47920', '#003087', '#70AD47']
      }]
    },
    options: { responsive: true, plugins: { legend: { display: false } } }
  });
}

// ---------- BLOCO 5: CORES ----------

// Pega a lista de cores da planilha e usa new Set(...) para
// REMOVER duplicadas automaticamente.
function obterCores() {
  return [...new Set((cache.dados.cadastro || []).map(r => r.cor).filter(Boolean))];
}

// Preenche TODOS os menus suspensos de cor do site de uma vez
// (querySelectorAll pega todos os select de cor).
// Por isso, quando você cadastra uma cor, ela aparece em todos
// os formulários — impossível criar duplicidade.
function atualizarCores() {
  const cores = obterCores();
  document.querySelectorAll('select[name="cor"]').forEach(sel => {
    const atual = sel.value;
    sel.innerHTML = '<option value="">Selecione a cor</option>' +
      cores.map(c => `<option value="${c}">${c}</option>`).join('');
    sel.value = atual;
  });
  const lista = document.getElementById('listaCoresCadastradas');
  if (lista) {
    lista.innerHTML = cores.length
      ? cores.map(c => `<li>${c}</li>`).join('')
      : '<li class="vazio">Nenhuma cor cadastrada ainda</li>';
  }
}

// ---------- BLOCO 6: ENVIAR DADOS (o caminho inverso) ----------

// Em vez de ler, GRAVA. Empacota a tabela, os dados e a senha
// num JSON e envia pelo método POST.
// A SENHA SÓ É EXIGIDA NO CADASTRO DE CORES — as demais etapas
// (tampinhas, triturado, peças, pacotes) gravam livremente.
// Se o servidor responder que a senha está errada, o site apaga
// a senha salva e pergunta de novo na próxima.
async function enviar(tabela, dados, senhaInformada) {
  // Só o cadastro de cores precisa de senha.
  const precisaSenha = (tabela === 'cadastro');
  let senha = senhaInformada || senhaAdmin;
  if (precisaSenha && !senha) {
    senha = prompt('Digite a senha de administrador:') || '';
    if (!senha) return { ok: false, erro: 'Senha não informada' };
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ tabela, dados, senha: senha })
  });
  const resultado = await res.json();
  // Só guarda a senha no navegador quando ela foi realmente usada
  // (cadastro de cores). Assim os outros formulários não a salvam.
  if (resultado.ok && precisaSenha) {
    senhaAdmin = senha;
    localStorage.setItem('senhaAdmin', senha);
  } else if ((resultado.erro || '').includes('Senha')) {
    localStorage.removeItem('senhaAdmin');
    senhaAdmin = '';
  }
  return resultado;
}

// ---------- BLOCO 7: LIGAÇÕES ELÉTRICAS (eventos) ----------

// Cada botão de aba ganha um "ouvinte": quando clicado, esconde
// todas as telas e mostra só a escolhida.
function mudarAba(nome) {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === nome));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === nome));
  if (nome === 'fluxo') renderFluxo();
}

// O link "+ Inserir nova cor" leva o usuário para a aba de cores.
function initNovaCor() {
  document.querySelectorAll('.nova-cor').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      mudarAba(link.dataset.alvo || 'cores');
    });
  });
}

// Liga os botões das abas aos seus ouvintes de clique.
function initTabs() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => mudarAba(btn.dataset.tab));
  });
}

// Cada formulário ganha um ouvinte de "submit". Ele:
// 1) impede o recarregamento da página (e.preventDefault)
// 2) coleta os campos com FormData
// 3) envia pela função enviar()
// 4) atualiza o dashboard
// É por isso que os formulários dos alunos funcionam sem
// JavaScript novo: ele detecta qualquer form com data-tabela.
function initForms() {
  document.querySelectorAll('.form').forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const tabela = form.dataset.tabela;
      const dados = {};
      new FormData(form).forEach((v, k) => dados[k] = v);
      try {
        const res = await enviar(tabela, dados);
        if (res.ok) {
          mostrarToast(tabela === 'cadastro' ? 'Cor cadastrada com sucesso!' : 'Registro salvo com sucesso!');
          form.reset();
          await carregarDados(true);
          renderDashboard();
        } else {
          mostrarToast('Erro ao salvar: ' + (res.erro || 'desconhecido'), true);
        }
      } catch (err) {
        mostrarToast('Erro ao salvar registro', true);
      }
    });
  });
}

// Redesenha o dashboard inteiro com os dados atuais.
function renderDashboard() {
  const dados = dadosFiltrados();
  renderKpis(dados);
  renderCharts(dados);
  atualizarCores();
}

// ---------- INICIALIZAÇÃO (roda sozinho ao abrir a página) ----------
// Liga os botões, busca os dados, desenha o dashboard e agenda
// a atualização automática a cada 30 segundos (setInterval).
(async function init() {
  initTabs();
  initForms();
  initNovaCor();
  document.getElementById('selPeriodo').addEventListener('change', renderDashboard);
  await carregarDados();
  renderDashboard();
  setInterval(async () => { await carregarDados(true); renderDashboard(); }, CACHE_TTL);
})();

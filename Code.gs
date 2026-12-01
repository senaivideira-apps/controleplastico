// ============================================================
// CONTROLE DE PRODUÇÃO — SENAI SC
// Arquivo: Code.gs (o "motor" que roda no Google)
// Este código mora DENTRO da planilha e faz 3 trabalhos:
// preparar as abas, ENTREGAR dados (leitura) e RECEBER
// dados (gravação) — com senha APENAS no cadastro de cores.
// ============================================================

// ---------- BLOCO 1: CONFIGURAÇÃO (o "mapa" do sistema) ----------

// SHEETS é a tradução entre o nome "interno" usado no site
// (ex.: 'tampinhas') e o nome REAL da aba na planilha.
// Se um dia você renomear uma aba, é só ajustar aqui.
const SHEETS = {
  cadastro: 'Cadastro',
  tampinhas: 'Tampinhas',
  triturado: 'Material_Triturado',
  pecas: 'Pecas_Produzidas',
  pacotes: 'Pacotes_Produzidos'
};

// HEADERS define as colunas de cada aba, na ordem certa.
// É por aqui que o sistema sabe em que ordem gravar os dados.
const HEADERS = {
  cadastro: ['cor'],
  tampinhas: ['data', 'cor', 'kg'],
  triturado: ['data', 'cor', 'peso'],
  pecas: ['data', 'cor', 'peso', 'quantidade'],
  pacotes: ['data', 'descricao', 'quantidade']
};

// ---------- BLOCO 2: PREPARAR A PLANILHA ----------

// Cria as abas que faltam e escreve o cabeçalho (título das
// colunas) na primeira linha, em negrito, azul e letra branca.
// Só executa se a aba estiver vazia — não apaga dados existentes.
// Você roda essa função UMA VEZ, à mão, no editor do Apps Script.
function inicializarPlanilha() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  for (const [key, nome] of Object.entries(SHEETS)) {
    let sheet = ss.getSheetByName(nome);
    if (!sheet) sheet = ss.insertSheet(nome); // cria a aba se não existir
    const headers = HEADERS[key];
    if (sheet.getLastRow() === 0) { // aba vazia? escreve o cabeçalho
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#003087').setFontColor('#ffffff');
    }
  }
}

// ---------- BLOCO 3: ENTREGAR DADOS (o doGet = leitura) ----------

// doGet roda quando o site faz um GET na URL do Apps Script.
// Ele percorre TODAS as abas e devolve tudo em JSON.
// A leitura é aberta (sem senha) — aceitável porque os dados
// são de produção, não pessoais.
function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const result = {};
  for (const [key, nome] of Object.entries(SHEETS)) {
    const sheet = ss.getSheetByName(nome);
    if (!sheet) { result[key] = []; continue; } // aba sumiu? devolve lista vazia
    const values = sheet.getDataRange().getValues(); // lê tudo de uma vez
    const headers = values.shift() || []; // a primeira linha é o cabeçalho
    // Transforma cada linha [dado1, dado2...] em objeto
    // { data: ..., cor: ..., kg: ... } — mais fácil de usar no site.
    result[key] = values.map(row => {
      const obj = {};
      headers.forEach((h, i) => obj[h] = row[i]);
      return obj;
    });
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- BLOCO 4: RECEBER DADOS (o doPost = gravação) ----------

// doPost roda quando o site faz um POST (ao clicar em "Salvar").
// A ordem de segurança é sempre a mesma:
// 1) valida a SENHA (só no cadastro de cores!)
// 2) valida a TABELA  3) valida os DADOS  4) só então grava.
// Qualquer falha interrompe e devolve erro.
function doPost(e) {
  const body = JSON.parse(e.postData.contents); // desembrulha o pacote enviado pelo site

  // 1. Valida a senha — MAS APENAS no cadastro de cores.
  // Tampinhas, triturado, peças e pacotes gravam livremente.
  // A senha fica nas "Propriedades do script" (nunca no código).
  // Se não estiver configurada, cores não podem ser cadastradas.
  if (body.tabela === 'cadastro') {
    const senhaCorreta = PropertiesService.getScriptProperties().getProperty('ADMIN_PASS');
    if (!senhaCorreta || body.senha !== senhaCorreta) {
      return respond({ ok: false, erro: 'Senha incorreta ou não configurada' });
    }
  }

  // 2. Valida a tabela: o nome enviado pelo site precisa existir no mapa SHEETS.
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS[body.tabela]);
  if (!sheet) return respond({ ok: false, erro: 'Tabela inválida' });

  // 3. Valida os dados (função do Bloco 5).
  const erro = validarDados(body.tabela, body.dados);
  if (erro) return respond({ ok: false, erro: erro });

  // 4. Grava: monta a linha na MESMA ordem dos HEADERS e
  // anexa no final da aba. Campos ausentes viram vazio.
  const headers = HEADERS[body.tabela];
  const row = headers.map(h => body.dados[h] !== undefined ? body.dados[h] : '');
  sheet.appendRow(row);
  return respond({ ok: true });
}

// ---------- BLOCO 5: VALIDAÇÃO (o "porteiro" dos dados) ----------

// Confere cada tipo de registro antes de gravar.
// Isso protege contra envio direto à API, burlando o site.
function validarDados(tabela, d) {
  if (!d) return 'Dados ausentes';

  // Cadastro de cor: só precisa do nome da cor preenchido.
  if (tabela === 'cadastro') {
    if (!d.cor || String(d.cor).trim() === '') return 'Cor é obrigatória';
    return null; // null = sem erro, pode passar
  }

  // Data: precisa existir e ser uma data de verdade.
  if (!d.data || isNaN(new Date(d.data).getTime())) return 'Data inválida';

  // Campos numéricos: cada etapa tem seus campos.
  // Ex.: tampinhas usa 'kg'; peças usa 'peso' e 'quantidade'.
  const numericos = { tampinhas: ['kg'], triturado: ['peso'], pecas: ['peso', 'quantidade'], pacotes: ['quantidade'] };
  for (const campo of (numericos[tabela] || [])) {
    const v = parseFloat(d[campo]);
    if (isNaN(v) || v < 0) return 'Campo ' + campo + ' deve ser número positivo';
  }

  // Campos de texto obrigatórios por etapa:
  // as etapas com material exigem cor; pacotes exige descrição.
  if (tabela !== 'pacotes' && (!d.cor || String(d.cor).trim() === '')) return 'Cor é obrigatória';
  if (tabela === 'pacotes' && (!d.descricao || String(d.descricao).trim() === '')) return 'Descrição é obrigatória';

  return null; // passou em todas as checagens
}

// ---------- BLOCO 6: RESPONDER (o "recibo") ----------

// Padroniza toda resposta do servidor em JSON.
// O site lê esse recibo para saber se deu certo (ok: true)
// ou mostrar o erro no toast (ok: false + mensagem).
function respond(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
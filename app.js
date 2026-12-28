/* =============================================================================
   Portal KZ Planejamento — app.js
   Versao: 1.0.0  (KZ App Standard v1.7)

   Ponto unico de entrada dos controles da KZ Planejamento:
   login (Firebase), escolha da obra, controles liberados e gestao de acessos.

   PERFIS
   - Gestor geral: cria obras, nomeia gestores de obra, ve tudo.
   - Gestor da obra: equipe e controles da propria obra.
   - Admin / Editor / Leitor: por obra e por controle.
   Quem garante as permissoes sao as regras do Firestore (firestore.rules).

   ESTRUTURA
   00. Configuracao
   01. Estado e carregamento do perfil
   02. Utilitarios
   03. Pagina: Minhas obras
   04. Pagina: Controles da obra (abrir)
   05. Pagina: Equipe da obra (gestor)
   06. Pagina: Configurar controles da obra (gestor)
   07. Pagina: Obras (gestor geral)
   08. Pagina: Usuarios (gestor geral)
   09. Montagem do aplicativo
   ========================================================================== */

import {
  h, conteudoLogo, montarAplicativo, criarPainel, criarKpi, criarChips, criarBadge, criarAlerta, criarCard, criarIcone,
  criarTabela, criarFormulario, criarModal, fecharModais, confirmar, solicitarValor, criarBotao, comCarregamento, toast, notificar,
} from './compartilhado/componentes.js';

import { formatarData, ordenar, normalizarTexto, lerImagemComoDataURL, interpretarConfigFirebase } from './compartilhado/funcionalidades.js';

import {
  iniciarFirebase, observarLogin, sair, carregarPerfil, garantirCadastro,
  criarTelaLogin, criarTelaAviso, abrirPainelSessao,
  PAPEIS, papelNoControle, codigoObra, criarObra, atualizarObra, atualizarControlesObra,
  listarMembros, salvarMembro, removerMembro, buscarUsuarioPorEmail, listarUsuarios,
  contarDocumentos, migrarColecao, cadastrarPessoa, enviarEmailDeSenha,
  lerIdentidadePortal, salvarIdentidadePortal, listarVersoesControle,
} from './compartilhado/acesso-kz.js';


/* =============================================================================
   00. CONFIGURACAO
   ========================================================================== */

/** Projeto Firebase da KZ (configuracao publica; a seguranca esta nas regras). */
const FIREBASE = {
  apiKey: 'AIzaSyCk1hdv3h8A2gDOcaZDRuRtceDiG2bvXOc',
  authDomain: 'kz-planejamento-e-custos.firebaseapp.com',
  projectId: 'kz-planejamento-e-custos',
  storageBucket: 'kz-planejamento-e-custos.firebasestorage.app',
  messagingSenderId: '755715307647',
  appId: '1:755715307647:web:6573d0437b23b880bae74a',
};

const MARCA_PADRAO = { logo: 'KZ', titulo: 'Portal KZ Planejamento' };
const CHAVE_MARCA = 'kz-portal-marca';
/** Titulo e logo do Portal: o escolhido no Controlador (config/portal), guardado tambem neste aparelho
 *  para a tela de login ja abrir com ele. Vazio = padrao KZ. */
let MARCA = (() => {
  try { const m = JSON.parse(localStorage.getItem(CHAVE_MARCA) || 'null'); if (m) return { logo: m.logo || MARCA_PADRAO.logo, titulo: m.titulo || MARCA_PADRAO.titulo }; } catch (_) { /* sem cache */ }
  return { ...MARCA_PADRAO };
})();
document.title = MARCA.titulo;

/** Aplica titulo/logo novos: guarda no aparelho e atualiza a tela de login e a aba. */
function aplicarMarca(dados) {
  const anterior = JSON.stringify(MARCA);
  MARCA = { logo: (dados && dados.logo) || MARCA_PADRAO.logo, titulo: (dados && dados.titulo) || MARCA_PADRAO.titulo };
  try { localStorage.setItem(CHAVE_MARCA, JSON.stringify(MARCA)); } catch (_) { /* aparelho sem espaco: segue sem cache */ }
  atualizarTituloDaAba();
  const logo = telaLogin.elemento.querySelector('.ctc-landing__logo');
  if (logo) logo.replaceChildren(conteudoLogo(MARCA.logo));
  const titulo = telaLogin.elemento.querySelector('.ctc-landing__title');
  if (titulo) titulo.textContent = MARCA.titulo;
  // Portal ja aberto com o titulo/logo antigo (guardado no aparelho): monta de novo com o novo
  if (app && anterior !== JSON.stringify(MARCA)) montarPortal(app.paginaAtual());
}
const ENDERECO = 'https://kzplanejamentoecustos-boop.github.io/';
const PORTAL_URL = `${ENDERECO}PortalKZ/`;

/** Controles basicos que toda obra nova recebe (o gestor pode desativar ou incluir proprios). */
const CONTROLES_BASICOS = {
  efetivo: { nome: 'Controle de Efetivo', url: `${ENDERECO}Efetivo/` },
  custos: { nome: 'Controle de Custos', url: `${ENDERECO}Controledecustos/` },
  medicao: { nome: 'Controle de Medição', url: `${ENDERECO}Controledemedi-o/` },
  faturamento: { nome: 'Faturamento Direto', url: `${ENDERECO}FaturamentoDireto/` },
  histograma: { nome: 'Histograma de Mão de Obra', url: `${ENDERECO}Histogramas/` },
  suprimentos: { nome: 'Plano de Suprimentos', url: `${ENDERECO}PLANODESUPRIMENTOS/` },
  cronograma: { nome: 'Cronograma Gerencial', url: `${ENDERECO}CronogramaGerencial/` },
  organograma: { nome: 'Organograma', url: `${ENDERECO}organograma/` },
  'relatorio-fotografico': { nome: 'Relatório Fotográfico', url: `${ENDERECO}RelatorioFotografico/` },
  'relatorio-bexup': { nome: 'Relatório BEXUP', url: `${ENDERECO}RELATORIOBEXUP/` },
  rdo: { nome: 'RDO — Relatório Diário de Obra', url: `${ENDERECO}rdo/` },
  combustivel: { nome: 'Controle de Combustível', url: `${ENDERECO}controle-de-combustivel/` },
};

/**
 * Migracao dos dados de antes do Portal (todos eram da WSF3).
 * Cada controle entra aqui quando o aplicativo dele passa a ler obras/{obra}/{controle}.
 */
const OBRA_MIGRACAO = 'wsf3';
const MIGRACOES = [
  { controle: 'efetivo', nome: 'Controle de Efetivo', origem: 'Controle de Efetivo' },
  { controle: 'faturamento', nome: 'Faturamento Direto (versões salvas)', origem: 'ctc_faturamento_direto_versoes', comConteudo: true },
];

/** Controles basicos que ja gravam os dados separados por obra (obras/{obra}/{controle}). Inclua aqui ao adaptar um. */
const CONTROLES_POR_OBRA = new Set(['efetivo', 'faturamento', 'rdo', 'combustivel', 'custos', 'medicao', 'organograma']);

const VARIANTE_PAPEL ={ admin: 'solid', editor: 'info', leitor: 'neutral' };
const CHAVE_OBRA = 'kz-portal-obra';
const CHAVE_DONO = 'kz-portal-dono';   // de quem sao a obra e os recentes guardados neste aparelho


/* =============================================================================
   01. ESTADO E CARREGAMENTO DO PERFIL
   ========================================================================== */

let usuarioAtual = null;   // usuario do Firebase Auth
let perfil = null;         // { uid, email, nome, gestorGeral, obras: [...] }
let obraAtual = null;      // item de perfil.obras
let app = null;
let telaAguardando = null;

const telaLogin = criarTelaLogin({
  logo: MARCA.logo,
  titulo: MARCA.titulo,
  subtitulo: 'Acesso às obras e aplicativos',
  permitirCriarConta: false,
});

function limparTela() {
  telaLogin.remover();
  if (telaAguardando) { telaAguardando.remover(); telaAguardando = null; }
  if (app) { app.destruir(); app = null; }
  atualizarTituloDaAba();
}

/** Titulo da aba do navegador: "Aplicativos · WSF3 — Portal KZ Planejamento" (ajuda quem abre varias abas). */
function atualizarTituloDaAba() {
  const titulo = app && app.main.querySelector('h1');
  const partes = titulo ? [titulo.textContent, PAGINAS_DA_OBRA.includes(app.paginaAtual()) && obraAtual ? obraAtual.sigla : null].filter(Boolean) : [];
  document.title = partes.length ? `${partes.join(' · ')} — ${MARCA.titulo}` : MARCA.titulo;
}

/* ---------- Botao "Voltar" do navegador e do celular ----------
 * Cada troca de pagina e cada janela aberta guardam um passo no historico, com a obra daquela aba:
 *   history.state = { obra, janela }
 * Voltar fecha a janela aberta ou mostra a pagina anterior. Janela fechada pelo "x" deixa o passo dela
 * para tras: ele e reaproveitado pela proxima pagina ou pulado no proximo Voltar.
 */
let passoDeJanela = Boolean(window.history.state && window.history.state.janela);   // o passo atual e de uma janela?
window.history.scrollRestoration = 'manual';   // cada pagina abre no topo

function gravarPasso(pagina, { novo = false, janela = false } = {}) {
  const estado = { obra: obraAtual ? obraAtual.id : null, janela };
  window.history[novo && !passoDeJanela ? 'pushState' : 'replaceState'](estado, '', `#${pagina}`);
  passoDeJanela = janela;
}

document.addEventListener('ctc-modal-aberto', () => {
  if (passoDeJanela) return;
  window.history.pushState({ ...window.history.state, janela: true }, '', window.location.href);
  passoDeJanela = true;
});

const PAGINAS_DA_OBRA = ['controles', 'equipe', 'config-controles'];

window.addEventListener('popstate', (e) => {
  const estado = e.state || {};
  const vinhaDeJanela = passoDeJanela;
  passoDeJanela = Boolean(estado.janela);
  const fechou = fecharModais() > 0;
  if (!app || !perfil) {
    if (!fechou && !usuarioAtual) window.history.back();   // tela de login: nao ha pagina anterior para mostrar
    return;
  }
  // So as paginas da obra voltam para a obra daquele passo; em "Minhas obras" continua a ultima aberta.
  const pedida = window.location.hash.slice(1);
  const anterior = obraAtual;
  const obra = PAGINAS_DA_OBRA.includes(pedida) && perfil.obras.find((o) => o.id === estado.obra);
  if (obra) obraAtual = obra;
  let pagina = pedida;
  if (!paginaPermitida(pagina)) { obraAtual = anterior; pagina = app.paginaAtual(); }   // passo ou endereco sem permissao: fica onde esta
  if (pagina === app.paginaAtual() && obraAtual === anterior) {
    if (pedida !== pagina) gravarPasso(pagina);
    else if (!fechou && vinhaDeJanela && !passoDeJanela) window.history.back();   // passo de janela ja fechada: volta mais um
    return;
  }
  if (obraAtual !== anterior) guardarObra(obraAtual.id);
  montarPortal(pagina);
  window.scrollTo(0, 0);
});

/** Tela de espera (abrindo o Portal, carregando as obras), no lugar da pagina em branco. */
function mostrarEspera(texto) {
  limparTela();
  const tela = h('div', { class: 'ctc-landing' }, h('div', { class: 'ctc-landing__card' },
    h('div', { class: 'ctc-landing__brand' },
      h('div', { class: 'ctc-landing__logo' }, conteudoLogo(MARCA.logo)),
      h('h1', { class: 'ctc-landing__title' }, MARCA.titulo)),
    h('div', { class: 'kz-espera', role: 'status' }, h('span', { class: 'ctc-spinner', 'aria-hidden': 'true' }), texto)));
  document.body.append(tela);
  telaAguardando = { remover: () => tela.remove() };
}

const CODIGOS_SEM_CONEXAO = ['unavailable', 'deadline-exceeded', 'auth/network-request-failed'];

/**
 * O Portal nao abriu: a tela fica ate a pessoa tentar de novo. Quem ja entrou continua conectado
 * (voltar ao login nao resolve: o Firebase nao avisa de novo quando a mesma pessoa entra).
 * erro = null: o proprio Firebase nao carregou.
 */
function mostrarFalha(erro = null) {
  limparTela();
  const semConexao = !erro || CODIGOS_SEM_CONEXAO.includes(erro.code);
  const textos = semConexao
    ? { aviso: 'Sem conexão com a nuvem', mensagem: `${usuarioAtual ? 'Você continua conectado e não precisa digitar a senha de novo. ' : ''}Confira a internet e toque em "Tentar de novo".` }
    : { aviso: 'Não foi possível abrir o Portal', mensagem: `${erro.message} Se continuar, fale com o gestor.` };
  telaAguardando = criarTelaAviso({
    logo: MARCA.logo, titulo: MARCA.titulo, ...textos,
    acoes: [criarBotao({
      texto: 'Tentar de novo', variante: 'primary', bloco: true,
      onClick: () => {
        // sem internet, recarregar trocaria esta tela pela pagina de erro do navegador
        if (navigator.onLine === false) toast.aviso('O aparelho ainda está sem internet');
        else window.location.reload();
      },
    })],
    onSair: usuarioAtual ? sairDoPortal : null,
  });
}

async function sairDoPortal() {
  try { await sair(); } catch (erro) { toast.erro('Não foi possível sair', erro.message); }
}

/** (Re)carrega o perfil e mostra a tela certa. pagina: pagina a abrir depois. Retorna true se carregou. */
async function recarregar(pagina) {
  if (!usuarioAtual) return false;
  const quem = usuarioAtual;
  if (!app) mostrarEspera('Carregando suas obras…');
  try {
    const novo = await carregarPerfil(quem);
    if (!novo.temCadastro) {
      await garantirCadastro(quem);
      novo.temCadastro = true;
    }
    if (usuarioAtual !== quem) return false;   // saiu (ou trocou de conta) enquanto carregava
    perfil = novo;
  } catch (erro) {
    if (usuarioAtual !== quem) return false;
    // Portal ja aberto: mantem a tela e so avisa
    if (app) toast.erro('Não foi possível atualizar', erro.message);
    else mostrarFalha(erro);
    return false;
  }

  limparTela();
  const chegando = !window.history.state;   // abriu o Portal agora (F5 e Voltar ja tem o passo guardado)
  const outraPessoa = esquecerPessoaAnterior(quem.uid);
  // Todo mundo com login entra. Quem nao e gestor ve so "Minhas obras" e os controles liberados;
  // a obra so aparece se a pessoa tiver acesso a pelo menos um controle dela.
  // Obra encerrada: so o gestor geral continua vendo (mesma regra dos controles abertos pelo link direto).
  const comAcesso = perfil.obras.filter((o) => ehGestorDaObra(o) || listaControles(o).some((c) => papelNoControle(o.membro, c.id)));
  const visivel = (o) => o.situacao !== 'encerrada' || perfil.gestorGeral;
  // Encerradas no fim; "Lote 9" antes de "Lote 18".
  perfil.obras = comAcesso.filter(visivel).sort((a, b) => (a.situacao === 'encerrada') - (b.situacao === 'encerrada')
    || String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true }));
  perfil.encerradas = comAcesso.filter((o) => !visivel(o)).map((o) => o.nome);   // para explicar por que sumiram

  const salva = lerObraSalva();
  obraAtual = perfil.obras.find((o) => o.id === (obraAtual && obraAtual.id))
    || perfil.obras.find((o) => o.id === (window.history.state && window.history.state.obra))   // a obra desta aba
    || perfil.obras.find((o) => o.id === salva)
    || perfil.obras[0] || null;
  // Sem pagina pedida (F5, link direto, login): fica na pagina do # da URL, se ela estiver no menu desta pessoa.
  const doHash = window.location.hash.slice(1);
  let destino = pagina || (paginaPermitida(doHash) ? doHash : 'inicio');
  // Quem tem uma obra so entra direto nos aplicativos dela ("Obras" continua no menu e na barra).
  if (!pagina && destino === 'inicio' && (chegando || outraPessoa) && perfil.obras.length === 1 && liberadosNaObra(obraAtual).length) destino = 'controles';
  montarPortal(destino);
  return true;
}

/** A pagina aparece no menu desta pessoa, com a obra atual? */
function paginaPermitida(id) {
  if (id === 'inicio') return true;
  if (id === 'controles') return Boolean(obraAtual);
  if (id === 'equipe' || id === 'config-controles') return Boolean(obraAtual) && ehGestorDaObra(obraAtual);
  if (id === 'obras' || id === 'controlador' || id === 'usuarios' || id === 'migracao') return Boolean(perfil && perfil.gestorGeral);
  return false;
}


/* =============================================================================
   02. UTILITARIOS
   ========================================================================== */

/** Aparelho dividido: quem entra depois nao herda a pagina, a obra e os recentes de quem usou antes. */
function esquecerPessoaAnterior(uid) {
  let mudou = false;
  try {
    const dono = localStorage.getItem(CHAVE_DONO);
    if (dono && dono !== uid) {
      localStorage.removeItem(CHAVE_OBRA);
      localStorage.removeItem(CHAVE_RECENTES);
      obraAtual = null;
      gravarPasso('inicio');
      mudou = true;
    }
    localStorage.setItem(CHAVE_DONO, uid);
  } catch { /* sem armazenamento: nada guardado para esquecer */ }
  return mudou;
}

function lerObraSalva() {
  try { return localStorage.getItem(CHAVE_OBRA); } catch { return null; }
}
function guardarObra(id) {
  try { localStorage.setItem(CHAVE_OBRA, id); } catch { /* preferencia opcional */ }
}

const ehGestorDaObra = (obra) => Boolean(perfil.gestorGeral || (obra && obra.membro && obra.membro.gestor));

function selecionarObra(obra, pagina = 'controles') {
  obraAtual = obra;
  guardarObra(obra.id);
  gravarPasso(pagina, { novo: true });
  montarPortal(pagina);
  window.scrollTo(0, 0);
}

function listaControles(obra, { comObsoletos = false } = {}) {
  // Um controle que entrou depois na lista de basicos (ex.: rdo) conta como basico tambem nas obras antigas,
  // a menos que o gestor tenha escolhido o tipo na edicao (tipoEscolhido).
  // Controle obsoleto (obsoleto: true) some de "Minhas obras", dos aplicativos e dos acessos;
  // so aparece em "Controles da obra" (comObsoletos), onde o gestor pode reativar.
  return ordenar(Object.entries((obra && obra.controles) || {})
    .filter(([, c]) => comObsoletos || !c.obsoleto)
    .map(([id, c]) => ({
      id, ...c, basico: c.tipoEscolhido ? Boolean(c.basico) : Boolean(c.basico || CONTROLES_BASICOS[id]),
    })), 'nome');
}

/** Aplicativos da obra que esta pessoa pode abrir. */
const liberadosNaObra = (obra) => listaControles(obra).filter((c) => papelNoControle(obra.membro, c.id));

function badgePapel(papel) {
  return papel ? criarBadge({ texto: PAPEIS[papel] || papel, variante: VARIANTE_PAPEL[papel] }) : criarBadge({ texto: 'Sem acesso', variante: 'neutral' });
}

/** Resumo legivel das permissoes de um membro. */
function resumoAcesso(membro, obra) {
  if (membro.gestor) return 'Gestor da obra (todos os aplicativos)';
  const papeis = membro.papeis || {};
  const partes = [];
  if (papeis['*']) partes.push(`Todos: ${PAPEIS[papeis['*']]}`);
  listaControles(obra).forEach((c) => {
    const p = papeis[c.id];
    if (p === 'nenhum') partes.push(`${c.nome}: sem acesso`);
    else if (p) partes.push(`${c.nome}: ${PAPEIS[p]}`);
  });
  return partes.join(' · ') || 'Sem acesso a aplicativos';
}

/** Painel que mostra "Carregando..." e depois o conteudo de uma funcao assincrona. */
function painelAssincrono(config, carregar) {
  const painel = criarPainel({ ...config, conteudo: h('p', { class: 'ctc-text-muted ctc-text-sm' }, 'Carregando…') });
  carregar()
    .then((conteudo) => painel.definirConteudo(conteudo))
    .catch((erro) => painel.definirConteudo(criarAlerta({ tipo: 'danger', titulo: 'Erro ao carregar', mensagem: erro.message })));
  return painel;
}

function validarLink(valor) {
  try {
    const u = new URL(valor);
    return u.protocol === 'https:' ? true : 'Use um endereço que comece com https://';
  } catch {
    return 'Endereço inválido.';
  }
}


/* =============================================================================
   02b. LANCADOR DE APLICATIVOS (icones e cores de cada controle)
   ========================================================================== */

/**
 * Desenho (SVG 24x24) de cada controle, em duas tonalidades:
 *  - traco branco (forma principal);
 *  - class="f": preenchimento branco translucido (da volume);
 *  - class="a" / "af": destaque na cor --kz-destaque (traco / preenchimento).
 */
const ICONES_APP = {
  // Efetivo: equipe com capacete
  efetivo: '<path class="f" d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6z"/><circle class="f" cx="9" cy="8.6" r="3"/><circle cx="9" cy="8.6" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.6 14.3c3 .3 5.4 2.6 5.4 5.7"/><path class="a" d="M5.4 7.4a3.6 3.6 0 017.2 0zM4.6 7.4h8.8"/>',
  // Custos: moeda com cifrao em destaque
  custos: '<circle class="f" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6.4" stroke-opacity=".45"/><path class="a" d="M14.4 9.6c-.5-.8-1.4-1.3-2.4-1.3-1.4 0-2.4.8-2.4 1.8 0 2.6 4.8 1.4 4.8 3.9 0 1-1 1.8-2.4 1.8-1.1 0-2.1-.5-2.6-1.4M12 6.9v1.4M12 15.7v1.4"/>',
  // Medicao: regua com cota em destaque
  medicao: '<rect class="f" x="2.5" y="10" width="19" height="9" rx="1.6"/><rect x="2.5" y="10" width="19" height="9" rx="1.6"/><path d="M6 10v3.6M9.5 10v2.2M13 10v3.6M16.5 10v2.2M20 10v3.6"/><path class="a" d="M4 5.5h16M4 4v3M20 4v3"/>',
  // Faturamento: nota fiscal com total em destaque
  faturamento: '<path class="f" d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.4z"/><path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.4V3z"/><path d="M9 7.5h6M9 11h6"/><path class="a" d="M9 15h6"/>',
  // Histograma: barras subindo com linha de tendencia
  histograma: '<path d="M3 21h18"/><rect class="f" x="5" y="15" width="3" height="6"/><rect class="f" x="10.5" y="11.5" width="3" height="9.5"/><rect class="f" x="16" y="8" width="3" height="13"/><rect x="5" y="15" width="3" height="6"/><rect x="10.5" y="11.5" width="3" height="9.5"/><rect x="16" y="8" width="3" height="13"/><path class="a" d="M4 11.5l5-3.5 4 1.5L19.5 3.5M16 3.5h3.5V7"/>',
  // Suprimentos: caixa com fita em destaque
  suprimentos: '<path class="f" d="M12 3l8 4.5-8 4.5-8-4.5z"/><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/><path class="a" d="M8 5.25l8 4.5v3.5"/>',
  // Cronograma: calendario com barras de Gantt
  cronograma: '<path class="f" d="M3 6.5a2 2 0 012-2h14a2 2 0 012 2V9H3z"/><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v3M16 3v3"/><path class="a" d="M6.5 13h6"/><path d="M10 16.5h7.5"/>',
  // Organograma: diretoria em destaque
  organograma: '<rect class="f" x="3" y="16" width="6" height="5" rx="1"/><rect class="f" x="15" y="16" width="6" height="5" rx="1"/><rect class="af" x="9" y="3" width="6" height="5" rx="1" fill-opacity=".9"/><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  // Relatorio fotografico: camera com flash em destaque
  'relatorio-fotografico': '<path class="f" d="M4 7.5h3l1.7-2.5h6.6L17 7.5h3a1 1 0 011 1V19a1 1 0 01-1 1H4a1 1 0 01-1-1V8.5a1 1 0 011-1z"/><path d="M4 7.5h3l1.7-2.5h6.6L17 7.5h3a1 1 0 011 1V19a1 1 0 01-1 1H4a1 1 0 01-1-1V8.5a1 1 0 011-1z"/><circle cx="12" cy="13.3" r="3.6"/><circle class="af" cx="12" cy="13.3" r="1.4"/><circle class="af" cx="18" cy="10.4" r=".9"/>',
  // Relatorio BEXUP: prancheta com presilha em destaque
  'relatorio-bexup': '<rect class="f" x="5" y="4" width="14" height="17" rx="2"/><rect x="5" y="4" width="14" height="17" rx="2"/><rect class="a" x="9" y="2.5" width="6" height="3.2" rx="1"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>',
  // Atividades: lista com marcacoes em destaque
  atividades: '<rect class="f" x="4" y="3.5" width="16" height="17.5" rx="2"/><rect x="4" y="3.5" width="16" height="17.5" rx="2"/><path class="a" d="M7.5 9l1.5 1.5L11.5 8M7.5 15l1.5 1.5 2.5-2.5"/><path d="M14 9.5h3M14 15.5h3"/>',
  // RDO: capacete de obra (destaque) sobre a folha do relatorio
  rdo: '<path class="f" d="M5 11h14v9a1 1 0 01-1 1H6a1 1 0 01-1-1z"/><path d="M6 21h12a1 1 0 001-1V11"/><path d="M5 11v9a1 1 0 001 1"/><path d="M8.5 15h7M8.5 18h4.5"/><path class="af" d="M6 11a6 6 0 0112 0z" fill-opacity=".9"/><path class="a" d="M4 11h16M6 11a6 6 0 0112 0M10.5 5.3V8M13.5 5.3V8"/>',
  // Combustivel: bomba de diesel com visor em destaque
  combustivel: '<rect class="f" x="4" y="3.5" width="10" height="17" rx="1.5"/><rect x="4" y="3.5" width="10" height="17" rx="1.5"/><rect class="af" x="6.5" y="6.5" width="5" height="4" rx=".6" fill-opacity=".9"/><path d="M3 20.5h12"/><path d="M14 9h2.5a1.5 1.5 0 011.5 1.5V16a1.5 1.5 0 003 0V8.5L18.5 6"/>',
  // 3D Obra: cubo em perspectiva com face de cima preenchida
  '3d': '<path class="f" d="M12 2.8l8 4.6-8 4.6-8-4.6z"/><path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6z"/><path d="M4 7.4l8 4.6 8-4.6M12 12v9.2"/><path class="a" d="M8 5.1l8 4.6" stroke-dasharray="1.5 2"/>',
  // Dragagem: draga sobre a agua, cacamba em destaque
  dragagem: '<path class="f" d="M3 15h13l-1.8 3.2H5.2z"/><path d="M3 15h13l-1.8 3.2H5.2L3 15z"/><path d="M6 15v-4h5v4M11 11l6-6"/><path class="a" d="M17 5l2.5 4.5h-3z"/><path d="M2 21c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/>',
  // Padronizador de BM: folha com conferencia em destaque
  padronizador: '<path class="f" d="M7 3h7l4 4v14H7a1 1 0 01-1-1V4a1 1 0 011-1z"/><path d="M7 3h7l4 4v14H7a1 1 0 01-1-1V4a1 1 0 011-1z"/><path d="M14 3v4h4"/><path class="a" d="M9 12.5l2 2 4-4"/><path d="M9 18h6"/>',
  // Ponto: relogio com ponteiros em destaque
  ponto: '<circle class="f" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="M12 5.4v1.2M12 17.4v1.2M5.4 12h1.2M17.4 12h1.2"/><path class="a" d="M12 8v4l3 2"/>',
  padrao: '<rect class="af" x="3.5" y="3.5" width="7" height="7" rx="1.5" fill-opacity=".9"/><rect class="f" x="13.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
};
/** Cor de cada controle (classes kz-cor-N do portal.css); cada controle com a sua. */
const COR_APP = {
  efetivo: 2, custos: 5, medicao: 3, faturamento: 1, histograma: 4, suprimentos: 7,
  cronograma: 11, organograma: 12, 'relatorio-fotografico': 6, 'relatorio-bexup': 13, atividades: 14,
  rdo: 9, combustivel: 10, '3d': 15, dragagem: 16, padronizador: 17, ponto: 18,
};

/** Chave do icone: pelo codigo do controle ou, nos controles proprios, pelo nome. */
function chaveApp(controle) {
  if (controle.icone && ICONES_APP[controle.icone]) return controle.icone;   // escolhido no Controlador
  if (ICONES_APP[controle.id]) return controle.id;
  // sem acentos, para "Relatório", "Combustível" etc. casarem com as chaves
  const nome = String(controle.nome || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (nome.includes('atividade')) return 'atividades';
  if (nome.includes('diario de obra') || /\brdo\b/.test(nome)) return 'rdo';
  if (nome.includes('combustivel') || nome.includes('diesel')) return 'combustivel';
  if (/\b3d\b/.test(nome)) return '3d';
  if (nome.includes('dragagem')) return 'dragagem';
  if (nome.includes('padronizador') || /\bbm\b/.test(nome)) return 'padronizador';
  return Object.keys(ICONES_APP).find((k) => nome.includes(k.split('-')[0])) || 'padrao';
}

/** Cor do icone: a escolhida no Controlador ou a padrao do controle. */
function corApp(controle, chave, i = 0) {
  const n = Number(controle && controle.cor);
  return n >= 1 && n <= 18 ? n : (COR_APP[chave] || (i % 8) + 1);
}

function iconeApp(chave, cor) {
  const caixa = h('span', { class: `kz-app__icone kz-cor-${cor}`, 'aria-hidden': 'true' });
  caixa.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONES_APP[chave]}</svg>`;
  return caixa;
}

/** Faixa colorida no topo da pagina. */
function faixaBoasVindas(titulo, texto, acao) {
  return h('div', { class: 'kz-boas-vindas' },
    h('div', {}, h('p', { class: 'kz-boas-vindas__titulo' }, titulo), h('p', { class: 'kz-boas-vindas__texto' }, texto)),
    acao ? h('div', { class: 'kz-boas-vindas__acao' }, acao) : null);
}

/** plural(2, 'versão salva', 'versões salvas') -> '2 versões salvas' */
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function primeiroNome() {
  return String(perfil.nome || '').split(/[\s.@]/)[0].replace(/^./, (l) => l.toUpperCase());
}


/* =============================================================================
   03. PAGINA: MINHAS OBRAS
   ========================================================================== */

function saudacao() {
  const hora = new Date().getHours();
  return hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
}

/** Cor da capa: sai do codigo da obra, entao nao muda quando outra obra entra ou sai da lista. */
const CORES_OBRA = [7, 2, 4, 1, 3, 11, 12, 15];
const corObra = (obra) => CORES_OBRA[[...obra.id].reduce((t, l) => (t * 31 + l.charCodeAt(0)) >>> 0, 0) % CORES_OBRA.length];

/** Cartao grande da obra: capa colorida com a sigla + nome + icones dos aplicativos liberados. */
function cartaoObra(obra) {
  const liberados = liberadosNaObra(obra);
  const encerrada = obra.situacao === 'encerrada';
  const mostrar = liberados.slice(0, 6);
  const resto = liberados.length - mostrar.length;
  // So depois de abrir de verdade, e se houver mais de uma obra para diferenciar.
  const ultimaAberta = perfil.obras.length > 1 && lerObraSalva() === obra.id;
  const soConsulta = liberados.length > 0 && liberados.every((c) => papelNoControle(obra.membro, c.id) === 'leitor');
  const papel = perfil.gestorGeral ? 'Acesso de gestor geral'
    : ehGestorDaObra(obra) ? 'Você é gestor desta obra'
      : soConsulta ? 'Você só consulta nesta obra' : 'Você faz parte desta obra';

  return h('button', { type: 'button', class: `kz-obra kz-cor-${corObra(obra)}`, onClick: () => selecionarObra(obra), title: `Entrar em ${obra.nome}` },
    h('span', { class: 'kz-obra__capa' },
      h('span', { class: 'kz-obra__sigla' }, obra.sigla || obra.id),
      h('span', { class: 'kz-obra__etiquetas' },
        ultimaAberta ? h('span', { class: 'kz-obra__etiqueta' }, 'Última aberta') : null,
        h('span', { class: `kz-obra__etiqueta ${encerrada ? '' : 'kz-obra__etiqueta--ativa'}` }, encerrada ? 'Encerrada' : '● Ativa'))),
    h('span', { class: 'kz-obra__corpo' },
      h('span', { class: 'kz-obra__nome' }, obra.nome),
      h('span', { class: 'kz-obra__info' }, papel),
      h('span', { class: 'kz-obra__mini' },
        ...mostrar.map((c, j) => { const k = chaveApp(c); return iconeApp(k, corApp(c, k, j)); }),
        resto > 0 ? h('span', { class: 'kz-obra__mais' }, `+${resto}`) : null),
      h('span', { class: 'kz-obra__rodape' },
        h('span', {}, plural(liberados.length, 'aplicativo', 'aplicativos')),
        h('span', { class: 'kz-obra__entrar' }, 'Entrar →'))));
}

/** Quem entrou e nao tem obra: o que passar ao gestor e como conferir se ja foi liberado. */
function avisoSemObra() {
  const botao = criarBotao({
    texto: 'Verificar de novo', variante: 'primary',
    onClick: () => comCarregamento(botao, async () => {
      if (await recarregar('inicio') && !perfil.obras.length) toast.info('Ainda não há obra liberada', 'Fale com o gestor da obra e verifique de novo depois.');
    }),
  });
  return h('div', { class: 'kz-vazio' },
    perfil.encerradas.length ? h('p', {}, `${textoEncerradas()} Se precisar consultar, fale com o gestor geral.`) : null,
    h('p', {}, 'Para liberar uma obra, passe ao gestor o e-mail desta conta:'),
    h('p', { class: 'kz-vazio__email' }, perfil.email),
    botao);
}

const textoEncerradas = () => `${perfil.encerradas.length === 1 ? 'Obra encerrada, que não aparece mais aqui' : 'Obras encerradas, que não aparecem mais aqui'}: ${perfil.encerradas.join(', ')}.`;

function paginaInicio() {
  const obras = perfil.obras;
  const ativas = obras.filter((o) => o.situacao !== 'encerrada').length;
  const papel = perfil.gestorGeral ? 'Gestor geral' : (obras.some((o) => o.membro.gestor) ? 'Gestor de obra' : 'Equipe');

  const faixa = h('div', { class: 'kz-boas-vindas kz-boas-vindas--grande' },
    h('div', {},
      h('p', { class: 'kz-boas-vindas__titulo' }, `${saudacao()}, ${primeiroNome()}!`),
      h('p', { class: 'kz-boas-vindas__texto' }, obras.length ? 'Escolha a obra para ver os seus aplicativos.'
        : perfil.gestorGeral ? 'Crie a primeira obra para começar.' : 'Ainda não há obras liberadas para você.')),
    h('div', { class: 'kz-numeros' },
      h('span', { class: 'kz-numero' }, h('strong', {}, String(obras.length)), obras.length === 1 ? 'obra' : 'obras'),
      h('span', { class: 'kz-numero' }, h('strong', {}, String(ativas)), ativas === 1 ? 'ativa' : 'ativas'),
      h('span', { class: 'kz-numero kz-numero--texto' }, h('strong', {}, papel), 'seu perfil')));

  const cartoes = obras.map(cartaoObra);
  const listaObras = obras.length
    ? h('div', { class: 'kz-obras' }, cartoes)
    : perfil.gestorGeral ? null : avisoSemObra();
  const encerradas = obras.length && perfil.encerradas.length ? h('p', { class: 'ctc-text-muted ctc-text-sm' }, textoEncerradas()) : null;
  const titulo = obras.length > 1 ? h('h2', { class: 'kz-secao' }, `${obras.length} obras`) : null;

  // Busca por nome ou sigla: so com muitas obras.
  const nadaAchado = h('p', { class: 'kz-busca__nada', role: 'status' });
  const busca = obras.length > 6 ? h('div', { class: 'kz-busca' }, criarIcone('busca'), h('input', {
    type: 'search', class: 'kz-busca__campo', placeholder: 'Buscar obra', 'aria-label': 'Buscar obra por nome ou sigla',
    onInput: (e) => {
      const digitado = e.target.value.trim();
      const palavras = normalizarTexto(digitado).split(/\s+/).filter(Boolean);
      cartoes.forEach((c, i) => {
        const texto = normalizarTexto(`${obras[i].sigla || obras[i].id} ${obras[i].nome}`);
        c.hidden = !palavras.every((p) => texto.includes(p));
      });
      nadaAchado.textContent = cartoes.every((c) => c.hidden) ? `Nenhuma obra com "${digitado}". Confira o nome ou apague a busca.` : '';
    },
  })) : null;

  // Quem nao e gestor ve so a lista de obras.
  if (!souGestor()) return [faixa, busca, titulo, nadaAchado, listaObras, encerradas];

  return [
    faixa,
    obras.length || !perfil.gestorGeral ? null : criarAlerta({
      tipo: 'info',
      titulo: 'Nenhuma obra cadastrada',
      mensagem: 'Crie a primeira obra em Gestão geral > Cadastro de obras.',
      acoes: perfil.gestorGeral ? [{ texto: 'Ir para o cadastro de obras', onClick: () => app.navegar('obras') }] : [],
    }),
    busca,
    titulo,
    nadaAchado,
    listaObras,
    encerradas,
  ];
}


/* =============================================================================
   04. PAGINA: CONTROLES DA OBRA
   ========================================================================== */

const CHAVE_RECENTES = 'kz-portal-recentes';

/** Ultimos aplicativos abertos neste aparelho: [{ obra, id }] (mais recente primeiro). */
function lerRecentes() {
  try { return JSON.parse(localStorage.getItem(CHAVE_RECENTES) || '[]'); } catch { return []; }
}

function registrarRecente(obra, controle) {
  try {
    const lista = lerRecentes().filter((r) => !(r.obra === obra.id && r.id === controle.id));
    lista.unshift({ obra: obra.id, id: controle.id });
    localStorage.setItem(CHAVE_RECENTES, JSON.stringify(lista.slice(0, 8)));
  } catch { /* sem armazenamento: so nao lembra */ }
}

/*
 * Versoes da nuvem escolhidas no Portal. O controle recebe no link ?versao=
 *   ultima -> abre a versao salva mais recente (clique direto no botao do controle)
 *   <id>   -> abre a versao escolhida na engrenagem
 *   nova   -> inicia o controle nesta obra (so o gestor da obra ou o gestor geral; pede confirmacao se ja houver versoes)
 * Entra aqui cada controle que ja foi ajustado para ler ?versao=.
 */
const CONTROLES_COM_VERSAO = new Set(['efetivo']);
// Tambem pelo endereco: na obra o controle pode ter outro codigo (ex.: controle-de-efetivo-r01).
const ENDERECOS_COM_VERSAO = ['/efetivo/', '/controle-de-efetivo/', '/controle-de-combustivel/', '/organograma/', '/faturamentodireto/', '/controledemedi-o/', '/controle-de-requisicoes/', '/medicao-cliente', '/controledecustos'];
const temVersoes = (c) => {
  const url = String(c.url || '').toLowerCase();
  const suporta = CONTROLES_COM_VERSAO.has(c.id) || ENDERECOS_COM_VERSAO.some((e) => url.includes(e));
  // So lista quando as versoes ficam na nuvem do Portal (nuvem de outro projeto: o controle abre como antes).
  const externa = c.nuvem && c.nuvem.projectId && c.nuvem.projectId !== FIREBASE.projectId;
  return suporta && !externa;
};

let aoAbrirControle = null;   // a pagina aberta atualiza os "Usados recentemente"

function abrirControle(obra, controle, versao) {
  registrarRecente(obra, controle);
  if (aoAbrirControle) aoAbrirControle();
  const url = new URL(controle.url);
  url.searchParams.set('obra', obra.id);
  const qual = versao || (temVersoes(controle) ? 'ultima' : '');
  if (qual) url.searchParams.set('versao', qual);
  window.open(url.toString(), '_blank', 'noopener');
}

/** Junta os nomes de campo dos dois formatos (padrao KZ: nome/salvoEm/autor; Efetivo: label/updatedAt/updatedBy). */
const versaoDaNuvem = (d) => ({
  id: d.id,
  nome: d.label || d.nome || d.id,
  data: d.updatedAt || d.salvoEm || d.createdAt || '',
  autor: d.updatedBy || d.autor || d.createdBy || '',
  pessoas: d.people && typeof d.people === 'object' ? Object.keys(d.people).length : null,
  valida: Boolean(d.people && typeof d.people === 'object') || Boolean(d.salvoEm),
});

/** Desenho de engrenagem (a biblioteca so tem o icone de ajustes). */
function iconeEngrenagem() {
  const s = h('span', { class: 'kz-engrenagem', 'aria-hidden': 'true' });
  s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>';
  return s;
}

/** Engrenagem do controle: lista as versoes da nuvem da obra para abrir uma delas (ou iniciar vazia). */
function abrirVersoesControle(obra, c) {
  const gestor = ehGestorDaObra(obra);
  const lista = h('div', { class: 'kz-versoes' }, h('div', { class: 'kz-versoes__vazio' }, 'Buscando as versões salvas na nuvem…'));
  const modal = criarModal({
    titulo: `${c.nome} — versões na nuvem`,
    destruirAoFechar: true,
    conteudo: [h('p', { class: 'ctc-text-muted ctc-text-sm' }, `Obra ${obra.sigla || obra.id}. Escolha a versão que o aplicativo vai abrir.`), lista],
    acoes: [
      { texto: 'Fechar', variante: 'ghost' },
      // So o gestor da obra (ou o gestor geral) inicia um controle novo; com versoes ja salvas, pede confirmacao.
      gestor ? { texto: 'Iniciar aplicativo nesta obra', icone: 'mais', variante: 'outline', fechar: false, onClick: () => iniciarControle() } : null,
    ].filter(Boolean),
  });
  let qtdVersoes = null;   // null = ainda lendo a nuvem, ou a leitura falhou
  async function iniciarControle() {
    if (!ehGestorDaObra(obra)) return false;
    // Sem saber se ja ha versoes, nao inicia: abriria uma base em branco sem pedir confirmacao.
    if (qtdVersoes === null) {
      toast.aviso('Ainda não dá para iniciar', 'O Portal precisa ler antes as versões salvas desta obra. Espere a lista aparecer; se deu erro, feche e abra de novo.');
      return false;
    }
    if (qtdVersoes) {
      const ok = await confirmar({
        titulo: `Iniciar o ${c.nome} do zero em ${obra.sigla || obra.id}?`,
        mensagem: `Esta obra já tem ${plural(qtdVersoes, 'versão salva', 'versões salvas')} do ${c.nome}. Será criada uma base nova em branco; as versões antigas continuam guardadas, mas o botão do aplicativo passa a abrir a nova (a mais recente).`,
        textoConfirmar: 'Iniciar mesmo assim', perigo: true,
      });
      if (!ok) return false;
    }
    abrirControle(obra, c, 'nova');
    modal.fechar();
    return false;
  }
  modal.abrir();
  listarVersoesControle(obra.id, c.id).then((docs) => {
    const versoes = docs.map(versaoDaNuvem).filter((v) => v.valida).sort((x, y) => String(y.data).localeCompare(String(x.data)));
    qtdVersoes = versoes.length;
    if (!versoes.length) {
      lista.replaceChildren(h('div', { class: 'kz-versoes__vazio' }, criarIcone('info'),
        gestor ? 'Nenhuma versão salva ainda. Use "Iniciar aplicativo nesta obra" para começar.' : 'Nenhuma versão salva ainda. Peça ao gestor da obra para iniciar o aplicativo.'));
      return;
    }
    lista.replaceChildren(...versoes.map((v, i) => h('button', {
      type: 'button', class: `kz-versao${i === 0 ? ' kz-versao--ultima' : ''}`,
      onClick: () => { abrirControle(obra, c, v.id); modal.fechar(); },
    },
    h('span', { class: 'kz-versao__icone' }, criarIcone(i === 0 ? 'check' : 'documento')),
    h('span', { class: 'kz-versao__textos' },
      h('span', { class: 'kz-versao__nome' }, v.nome, i === 0 ? h('span', { class: 'kz-versao__selo' }, 'Mais recente') : null),
      h('span', { class: 'kz-versao__meta' }, [
        v.data ? `Salva em ${formatarData(v.data, 'data-hora')}` : null,
        v.autor ? `por ${v.autor}` : null,
        v.pessoas !== null ? `${v.pessoas} pessoas` : null,
      ].filter(Boolean).join(' · '))),
    h('span', { class: 'kz-versao__abrir' }, 'Abrir', criarIcone('chevron-direita')))));
  }).catch((erro) => {
    lista.replaceChildren(criarAlerta({ tipo: 'danger', titulo: 'Não foi possível ler a nuvem', mensagem: erro.message }));
  });
}

function paginaControles() {
  if (!obraAtual) return [criarAlerta({ tipo: 'info', mensagem: 'Escolha uma obra em "Minhas obras".' })];
  const obra = obraAtual;
  const liberados = liberadosNaObra(obra);
  const antigos = liberados.filter((c) => CONTROLES_BASICOS[c.id] && !CONTROLES_POR_OBRA.has(c.id));

  // Cada controle e um "aplicativo": icone colorido + nome; um clique abre o controle.
  const botaoApp = (c, i) => {
    const papel = papelNoControle(obra.membro, c.id);
    const chave = chaveApp(c);
    const cor = corApp(c, chave, i);
    const botao = h('button', { type: 'button', class: `kz-app kz-cor-${cor}`, onClick: () => abrirControle(obra, c),
      title: temVersoes(c) ? `Abrir ${c.nome} na última versão salva` : `Abrir ${c.nome}` },
      c.basico ? null : h('span', { class: 'kz-app__marca' }, 'Da obra'),
      iconeApp(chave, cor),
      h('span', { class: 'kz-app__nome' }, c.nome),
      h('span', { class: 'kz-app__papel' }, PAPEIS[papel] || papel));
    if (!temVersoes(c)) return botao;
    // Engrenagem (no celular e no tablet, a palavra "Versões" embaixo do nome): escolher a versao da nuvem (ou iniciar vazia, so gestor).
    return h('div', { class: 'kz-app-caixa' }, botao,
      h('button', { type: 'button', class: 'kz-app__engrenagem', title: `Escolher a versão de ${c.nome}`, 'aria-label': `Escolher a versão de ${c.nome}`,
        onClick: () => abrirVersoesControle(obra, c) }, iconeEngrenagem(), h('span', { class: 'kz-app__versoes' }, 'Versões')));
  };
  const cartoes = liberados.map(botaoApp);

  // Usados recentemente neste aparelho (so desta obra e so os que a pessoa ainda pode abrir).
  // Com poucos aplicativos nao aparece: so repetiria a lista de baixo.
  const temMuitos = liberados.length > 4;
  const blocoRecentes = h('section', { class: 'kz-bloco' });
  let buscando = false;
  const desenharRecentes = () => {
    const recentes = temMuitos ? lerRecentes().filter((r) => r.obra === obra.id)
      .map((r) => liberados.find((c) => c.id === r.id)).filter(Boolean).slice(0, 4) : [];
    const tinhaFoco = blocoRecentes.contains(document.activeElement);
    blocoRecentes.replaceChildren(...(recentes.length ? [
      h('h2', { class: 'kz-bloco__titulo' }, 'Usados recentemente'),
      h('div', { class: 'kz-apps kz-apps--recentes' }, recentes.map((c) => botaoApp(c, liberados.indexOf(c)))),
    ] : []));
    blocoRecentes.hidden = buscando || !recentes.length;
    if (tinhaFoco) { const b = blocoRecentes.querySelector('.kz-app'); if (b) b.focus({ preventScroll: true }); }
  };
  desenharRecentes();
  aoAbrirControle = desenharRecentes;

  // Busca: filtra os icones pelo nome enquanto digita (sem diferenciar acento, maiuscula e ordem das palavras).
  const nadaAchado = h('p', { class: 'kz-busca__nada', role: 'status' });
  const busca = h('input', {
    type: 'search', class: 'kz-busca__campo', placeholder: 'Buscar aplicativo', 'aria-label': 'Buscar aplicativo',
    onInput: (e) => {
      const digitado = e.target.value.trim();
      const palavras = normalizarTexto(digitado).split(/\s+/).filter(Boolean);
      buscando = palavras.length > 0;
      cartoes.forEach((b, i) => { b.hidden = !palavras.every((p) => normalizarTexto(liberados[i].nome).includes(p)); });
      nadaAchado.textContent = cartoes.every((b) => b.hidden) ? `Nenhum aplicativo com "${digitado}". Confira o nome ou apague a busca.` : '';
      blocoRecentes.hidden = buscando || !blocoRecentes.childElementCount;
    },
  });

  return [
    faixaBoasVindas(obra.nome, liberados.length ? 'Toque em um aplicativo para abrir.' : 'Nenhum aplicativo liberado para você nesta obra.'),
    temMuitos ? h('div', { class: 'kz-busca' }, criarIcone('busca'), busca) : null,
    blocoRecentes,
    criarPainel({
      titulo: 'Meus aplicativos', icone: 'painel', tag: obra.sigla,
      conteudo: liberados.length
        ? [nadaAchado, h('div', { class: 'kz-apps' }, cartoes)]
        : h('p', { class: 'ctc-text-muted' }, 'Nenhum aplicativo liberado para você nesta obra. Fale com o gestor da obra.'),
    }).elemento,
    // So o gestor ve, e so enquanto houver controle basico que ainda nao separa os dados por obra.
    antigos.length && ehGestorDaObra(obra) ? criarAlerta({
      tipo: 'warning',
      titulo: 'Confira a obra antes de salvar',
      mensagem: `${antigos.length === 1 ? 'Este aplicativo ainda usa' : 'Estes aplicativos ainda usam'} os mesmos dados em todas as obras: ${antigos.map((c) => c.nome).join(', ')}.`,
    }) : null,
  ];
}


/* =============================================================================
   05. PAGINA: EQUIPE DA OBRA (gestor)
   ========================================================================== */

/**
 * Abre o editor de acesso de uma pessoa encontrada pelo e-mail ou pela lista de contas.
 * Se ela ja for da obra, carrega os acessos atuais (e avisa), para nao apaga-los ao salvar.
 */
async function abrirEditorPessoa(obra, pessoa, aoSalvar, senhaProvisoria = '') {
  let existente = null;
  try {
    existente = (await listarMembros(obra.id)).find((m) => m.uid === pessoa.uid) || null;
  } catch (erro) {
    toast.erro('Não foi possível conferir a equipe da obra', erro.message);
    return;
  }
  if (!existente) {
    abrirEditorMembro(obra, { uid: pessoa.uid, nome: pessoa.nome, email: pessoa.email, papeis: {} }, aoSalvar, senhaProvisoria);
    return;
  }
  if (existente.gestor && !perfil.gestorGeral) {
    toast.aviso(`${existente.nome || pessoa.nome} já é gestor desta obra`, 'Só o gestor geral altera o acesso de um gestor.');
    return;
  }
  abrirEditorMembro(obra, { ...existente, nome: existente.nome || pessoa.nome, email: existente.email || pessoa.email },
    aoSalvar, senhaProvisoria, true);
}

/** Editor de acesso de uma pessoa na obra. membro: existente ou { uid, nome, email } novo. */
function abrirEditorMembro(obra, membro, aoSalvar, senhaProvisoria = '', avisarJaMembro = false) {
  const papeis = membro.papeis || {};
  const opcoesPadrao = [
    { valor: '', texto: 'Sem acesso' },
    ...Object.entries(PAPEIS).map(([valor, texto]) => ({ valor, texto })),
  ];
  const opcoesControle = [
    { valor: '', texto: 'Igual ao padrão' },
    { valor: 'nenhum', texto: 'Sem acesso' },
    ...Object.entries(PAPEIS).map(([valor, texto]) => ({ valor, texto })),
  ];
  const controles = listaControles(obra);

  const campos = [
    perfil.gestorGeral ? {
      nome: 'gestor', tipo: 'checkbox', larguraTotal: true, valor: Boolean(membro.gestor),
      rotulo: 'Gestor desta obra (libera pessoas e aplicativos da obra; acessa todos os aplicativos)',
    } : null,
    {
      nome: 'padrao', rotulo: 'Padrão para todos os aplicativos da obra', tipo: 'select', larguraTotal: true,
      opcoes: opcoesPadrao, valor: papeis['*'] || '',
      dica: 'Leitor: só vê · Editor: vê e salva · Admin: vê, salva e exclui',
    },
    ...controles.map((c) => ({ nome: `c_${c.id}`, rotulo: c.nome, tipo: 'select', opcoes: opcoesControle, valor: papeis[c.id] || '' })),
  ].filter(Boolean);

  const formulario = criarFormulario({
    colunas: 2,
    semBotoes: true,
    campos,
    onEnviar: async (v) => {
      const novos = {};
      // Mantem o acesso aos controles obsoletos (nao aparecem no formulario), para valer de novo se forem reativados.
      listaControles(obra, { comObsoletos: true }).filter((c) => c.obsoleto && papeis[c.id]).forEach((c) => { novos[c.id] = papeis[c.id]; });
      if (v.padrao) novos['*'] = v.padrao;
      controles.forEach((c) => { if (v[`c_${c.id}`]) novos[c.id] = v[`c_${c.id}`]; });
      try {
        await salvarMembro(obra.id, {
          uid: membro.uid, nome: membro.nome, email: membro.email,
          gestor: perfil.gestorGeral ? Boolean(v.gestor) : false,
          papeis: novos,
        }, perfil.email);
        modal.fechar();
        toast.sucesso('Acesso salvo', `${membro.nome} — ${obra.sigla}`);
        aoSalvar();
        abrirLinksAcesso(obra, { ...membro, gestor: perfil.gestorGeral ? Boolean(v.gestor) : false, papeis: novos }, senhaProvisoria);
      } catch (erro) {
        toast.erro('Acesso não salvo', erro.message);
      }
    },
  });

  const modal = criarModal({
    titulo: `Acesso de ${membro.nome} — ${obra.sigla}`,
    tamanho: 'lg',
    destruirAoFechar: true,
    conteudo: [
      avisarJaMembro ? criarAlerta({
        tipo: 'info',
        titulo: `${membro.nome} já faz parte desta obra.`,
        mensagem: 'Os acessos atuais foram carregados abaixo; altere só o que precisar.',
      }) : null,
      h('p', { class: 'ctc-text-muted ctc-text-sm' }, membro.email),
      formulario.elemento,
    ],
    acoes: [
      membro.email ? {
        texto: 'Reenviar e-mail de senha', variante: 'ghost', fechar: false,
        onClick: () => reenviarEmailDeSenha(membro),
      } : null,
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Salvar acesso', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ].filter(Boolean),
  });
  modal.abrir();
}

/** Reenvia o e-mail para a pessoa criar (ou trocar) a senha. */
async function reenviarEmailDeSenha(membro) {
  const ok = await confirmar({
    titulo: 'Reenviar e-mail de senha?',
    mensagem: `Vamos enviar para ${membro.email} um e-mail para ${membro.nome || 'a pessoa'} criar uma senha nova. A senha atual deixa de valer quando a nova for criada.`,
    textoConfirmar: 'Reenviar',
  });
  if (!ok) return;
  try {
    await enviarEmailDeSenha(membro.email);
    notificar({
      tipo: 'success', duracao: 0,
      titulo: 'E-mail reenviado',
      mensagem: `Enviado para ${membro.email}. Se não chegar em alguns minutos, peça para olhar o spam e a quarentena (remetente noreply@kz-planejamento-e-custos.firebaseapp.com).`,
    });
  } catch (erro) {
    toast.erro('E-mail não enviado', erro.message);
  }
}

/** Link direto de um controle numa obra (sem passar pelo Portal). */
function linkControle(obra, controle) {
  const url = new URL(controle.url);
  url.searchParams.set('obra', obra.id);
  return url.toString();
}

async function copiar(texto, rotulo = 'Copiado') {
  try { await navigator.clipboard.writeText(texto); toast.sucesso(rotulo); }
  catch { toast.aviso('Não foi possível copiar', 'Selecione o texto e copie com Ctrl+C.'); }
}

/**
 * Mostra os links dos controles liberados para a pessoa nesta obra, prontos para enviar.
 * senhaProvisoria (opcional) entra so na mensagem copiada; nao e guardada.
 */
function abrirLinksAcesso(obra, membro, senhaProvisoria = '') {
  const liberados = listaControles(obra)
    .map((c) => ({ ...c, papel: papelNoControle(membro, c.id) }))
    .filter((c) => c.papel);
  const linhas = liberados.map((c) => `• ${c.nome} (${PAPEIS[c.papel]}): ${linkControle(obra, c)}`);
  const mensagem = [
    `Olá, ${String(membro.nome || '').split(' ')[0]}! Seu acesso na obra ${obra.nome} (${obra.sigla}):`,
    '',
    ...linhas,
    '',
    `Login: ${membro.email}`,
    senhaProvisoria ? `Senha provisória: ${senhaProvisoria}` : 'Senha: a que você criou (ou use "Esqueci a senha" na tela de login).',
  ].join('\n');

  criarModal({
    titulo: `Links de acesso — ${membro.nome}`,
    tamanho: 'lg',
    destruirAoFechar: true,
    conteudo: liberados.length ? [
      criarAlerta({ tipo: 'info', mensagem: 'Envie para a pessoa só estes links (por e-mail ou WhatsApp). Ela entra direto no aplicativo, com o login dela, sem ver este painel.' }),
      criarTabela({
        dados: liberados, altura: 'auto', compacta: true,
        colunas: [
          { campo: 'nome', titulo: 'Aplicativo' },
          { campo: 'papel', titulo: 'Perfil', render: (v) => badgePapel(v) },
          { campo: 'url', titulo: 'Link', ordenavel: false, classe: 'ctc-mono', formatar: (_, c) => linkControle(obra, c) },
          {
            campo: 'acoes', titulo: '', ordenavel: false, classe: 'ctc-col--actions',
            render: (_, c) => criarBotao({ texto: 'Copiar', variante: 'ghost', tamanho: 'sm', onClick: () => copiar(linkControle(obra, c), 'Link copiado') }),
          },
        ],
      }).elemento,
      h('p', { class: 'ctc-text-sm ctc-text-muted' }, 'Mensagem pronta (com todos os links e o login):'),
      h('pre', { class: 'ctc-mono ctc-text-sm' }, mensagem),
    ] : [criarAlerta({ tipo: 'warning', mensagem: 'Esta pessoa ainda não tem nenhum aplicativo liberado nesta obra.' })],
    acoes: [
      { texto: 'Fechar', variante: 'outline' },
      liberados.length ? { texto: 'Copiar mensagem', icone: 'documento', variante: 'primary', fechar: false, onClick: () => copiar(mensagem, 'Mensagem copiada') } : null,
    ].filter(Boolean),
  }).abrir();
}

/**
 * O e-mail ja tem login no Firebase, mas a pessoa nunca entrou no Portal (sem cadastro).
 * O Portal nao consegue ver esse login; a saida e mandar o e-mail de acesso: no primeiro
 * login o cadastro e criado e a pessoa aparece em Usuarios / "Adicionar pessoa".
 */
function abrirContaSemCadastro(email, nome) {
  criarModal({
    titulo: 'Este e-mail já tem login',
    destruirAoFechar: true,
    conteudo: [
      h('p', {}, `${email} já tem um login antigo no Firebase, sem cadastro na KZ (provavelmente de uma tentativa anterior). O painel não consegue reaproveitar esse login.`),
      criarAlerta({
        tipo: 'info',
        titulo: 'Como resolver (1 minuto)',
        mensagem: 'No console do Firebase: Authentication > Usuários > procure este e-mail > ⋮ > Excluir conta. Depois volte aqui e use "Cadastrar pessoa nova" de novo.',
      }),
    ],
    acoes: [
      { texto: 'Entendi', variante: 'primary' },
    ],
  }).abrir();
}

/**
 * Cadastra uma pessoa nova pelo Portal (sem ela precisar clicar em "Criar conta")
 * e em seguida abre o acesso dela na obra.
 */
function abrirCadastroPessoa(obra, aoSalvar, emailInicial = '') {
  const formulario = criarFormulario({
    colunas: 1,
    semBotoes: true,
    valores: { email: emailInicial, modo: 'provisoria' },
    campos: [
      { nome: 'nome', rotulo: 'Nome completo', obrigatorio: true, regras: { minCaracteres: 3, maxCaracteres: 80 } },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true },
      {
        nome: 'modo', rotulo: 'Senha', tipo: 'radio', obrigatorio: true,
        opcoes: [
          { valor: 'provisoria', texto: 'Definir uma senha provisória (vai junto com os links)' },
          { valor: 'email', texto: 'Enviar e-mail para a pessoa criar a própria senha' },
        ],
      },
      {
        nome: 'senha', rotulo: 'Senha provisória (se escolheu essa opção)', tipo: 'senha',
        dica: 'Mínimo 8 caracteres. Ela pode trocar depois em "Esqueci a senha" na tela de login do aplicativo.',
        regras: { validar: (v, valores) => (valores.modo !== 'provisoria' || String(v || '').length >= 8 ? true : 'Informe ao menos 8 caracteres.') },
        atributos: { autocomplete: 'new-password' },
      },
    ],
    onEnviar: async (v) => {
      let pessoa;
      try {
        pessoa = await cadastrarPessoa({ nome: v.nome, email: v.email, senha: v.modo === 'provisoria' ? v.senha : null });
      } catch (erro) {
        if (erro.code === 'conta-sem-cadastro') {
          modal.fechar();
          abrirContaSemCadastro(v.email, v.nome);
          return;
        }
        if (erro.code === 'auth/admin-restricted-operation') {
          formulario.definirErro('email', 'O Firebase está com a criação de contas desligada. Um gestor geral precisa ligar em Firebase > Authentication > Configurações > Ações do usuário > "Ativar criação (inscrição)". Depois, clique em Cadastrar de novo.');
          return;
        }
        formulario.definirErro('email', erro.message);
        return;
      }
      modal.fechar();
      if (pessoa.jaExistia) {
        toast.info('Esta pessoa já tem conta', `${pessoa.nome} — defina o acesso dela na ${obra.sigla}.`);
      } else if (v.modo === 'email') {
        try {
          await enviarEmailDeSenha(pessoa.email);
          notificar({
            tipo: 'success', duracao: 0,
            titulo: `Conta criada: ${pessoa.nome}`,
            mensagem: `Enviamos para ${pessoa.email} um e-mail para criar a senha (veja também o spam). Em seguida, defina o acesso e envie os links dos aplicativos.`,
          });
        } catch (erro) {
          toast.aviso('Conta criada, mas o e-mail não foi enviado', `${erro.message} Use "Esqueci a senha" no login ou defina uma senha provisória.`);
        }
      } else {
        toast.sucesso(`Conta criada: ${pessoa.nome}`, 'Agora defina o acesso; em seguida aparecem os links para enviar.');
      }
      await abrirEditorPessoa(obra, pessoa, aoSalvar,
        !pessoa.jaExistia && v.modo === 'provisoria' ? v.senha : '');
    },
  });
  const modal = criarModal({
    titulo: `Cadastrar pessoa nova — ${obra.sigla}`,
    destruirAoFechar: true,
    conteudo: [
      criarAlerta({ tipo: 'info', mensagem: 'A conta é criada agora; em seguida você define o acesso nesta obra e recebe os links diretos dos aplicativos para enviar à pessoa. Ela não precisa acessar este painel. Você continua logado com a sua conta.' }),
      formulario.elemento,
    ],
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Cadastrar', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

async function adicionarPessoa(obra, aoSalvar, emailInicial = '') {
  const email = await solicitarValor({ titulo: 'Adicionar pessoa à obra', rotulo: 'E-mail da pessoa', tipo: 'email', valor: emailInicial, obrigatorio: true, textoConfirmar: 'Procurar' });
  if (!email) return;
  try {
    const encontrado = await buscarUsuarioPorEmail(email);
    if (!encontrado) {
      criarModal({
        titulo: 'Conta não encontrada',
        tamanho: 'sm',
        destruirAoFechar: true,
        conteudo: h('p', {}, `Não há conta para ${email}. Você pode cadastrar a pessoa agora.`),
        acoes: [
          { texto: 'Cancelar', variante: 'outline' },
          { texto: 'Cadastrar agora', variante: 'primary', onClick: () => abrirCadastroPessoa(obra, aoSalvar, email) },
        ],
      }).abrir();
      return;
    }
    await abrirEditorPessoa(obra, encontrado, aoSalvar);
  } catch (erro) {
    toast.erro('Não foi possível procurar', erro.message);
  }
}

/** Acessos de um membro: controle + papel (gestor = todos os controles). */
function acessosDoMembro(membro, obra) {
  if (membro.gestor) return [{ todos: true, nome: 'Todos os aplicativos', papel: 'gestor' }];
  const papeis = membro.papeis || {};
  const itens = [];
  if (papeis['*']) itens.push({ todos: true, nome: 'Todos os aplicativos', papel: papeis['*'] });
  listaControles(obra).forEach((c) => { if (papeis[c.id]) itens.push({ controle: c, nome: c.nome, papel: papeis[c.id] }); });
  return itens;
}

const ROTULO_ACESSO = { gestor: 'Gestor', admin: 'Admin', editor: 'Editor', leitor: 'Leitor', nenhum: 'Sem acesso' };

/** Papel efetivo de um membro num controle (gestor > especifico > todos). */
function papelEfetivoEquipe(membro, controle) {
  if (membro.gestor) return 'gestor';
  const p = membro.papeis || {};
  return p[controle.id] || p['*'] || null;
}

/** Iniciais e cor fixa (pelo e-mail) para o avatar da pessoa. */
function avatarPessoa(linha) {
  const partes = String(linha.nome || linha.email || '?').replace(/[._]/g, ' ').trim().split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  const iniciais = ((partes[0] || '?')[0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  const base = String(linha.email || linha.nome || '');
  let soma = 0; for (const ch of base) soma = (soma + ch.charCodeAt(0)) % 997;
  return h('span', { class: `kz-avatar kz-cor-${(soma % 8) + 1}${linha.gestor ? ' kz-avatar--gestor' : ''}`, 'aria-hidden': 'true' }, iniciais);
}

function acoesMembro(obra, linha, atualizar) {
  const podeMexer = perfil.gestorGeral || !linha.gestor;
  return h('div', { class: 'ctc-btn-group' },
    criarBotao({ texto: 'Links', icone: 'documento', variante: 'ghost', tamanho: 'sm', titulo: `Links de acesso de ${linha.nome}`, onClick: () => abrirLinksAcesso(obra, linha) }),
    criarBotao({ icone: 'editar', variante: 'ghost', tamanho: 'sm', titulo: `Editar acesso de ${linha.nome}`, desabilitado: !podeMexer, onClick: () => abrirEditorMembro(obra, linha, atualizar) }),
    criarBotao({
      icone: 'lixeira', variante: 'ghost', tamanho: 'sm', titulo: `Remover ${linha.nome} da obra`, desabilitado: !podeMexer || linha.uid === perfil.uid,
      onClick: async () => {
        const ok = await confirmar({ titulo: `Remover ${linha.nome}?`, mensagem: `A pessoa perde o acesso a todos os aplicativos da ${obra.sigla}. Os dados não são apagados.`, textoConfirmar: 'Remover', perigo: true });
        if (!ok) return;
        try { await removerMembro(obra.id, linha.uid); toast.sucesso('Acesso removido', linha.nome); atualizar(); }
        catch (erro) { toast.erro('Não removido', erro.message); }
      },
    }));
}

const LETRA_PAPEL = { gestor: 'G', admin: 'A', editor: 'E', leitor: 'L', nenhum: '×' };

function paginaEquipe() {
  const obra = obraAtual;
  if (!obra || !ehGestorDaObra(obra)) return [criarAlerta({ tipo: 'warning', mensagem: 'Somente o gestor da obra acessa esta página.' })];
  const atualizar = () => app.navegar('equipe');

  const painel = painelAssincrono({ titulo: `Equipe — ${obra.nome}`, icone: 'usuario', tag: obra.sigla, semEspaco: true }, async () => {
    const controles = listaControles(obra);
    const membros = ordenar(await listarMembros(obra.id), 'nome').map((m) => {
      const efetivos = controles.map((c) => ({ controle: c, papel: papelEfetivoEquipe(m, c) }));
      const qtd = efetivos.filter((e) => e.papel && e.papel !== 'nenhum').length;
      return { ...m, efetivos, qtd, grupo: m.gestor ? 'gestor' : (qtd ? 'membro' : 'sem'), acessoTexto: resumoAcesso(m, obra) };
    });
    const conta = (g) => membros.filter((m) => m.grupo === g).length;

    // Resumo compacto no topo
    const resumo = h('div', { class: 'kz-resumo' },
      h('span', { class: 'kz-resumo__item' }, h('b', {}, membros.length), ' pessoas'),
      h('span', { class: 'kz-resumo__item' }, h('b', {}, conta('gestor')), ' gestores'),
      h('span', { class: 'kz-resumo__item' }, h('b', {}, conta('membro')), ' membros'),
      h('span', { class: `kz-resumo__item${conta('sem') ? ' kz-resumo__item--alerta' : ''}` }, h('b', {}, conta('sem')), ' sem acesso'));

    // Matriz pessoa x controle: letra do papel em cada celula
    const cab = h('tr', {}, h('th', { class: 'kz-matriz__pessoa' }, 'Pessoa'),
      controles.map((c, i) => {
        const k = chaveApp(c);
        return h('th', { class: 'kz-matriz__ctrl', title: c.nome }, iconeApp(k, corApp(c, k, i)), h('span', {}, c.nome.replace(/^Controle de /, '')));
      }),
      h('th', { class: 'kz-matriz__acoes' }, ''));
    const linhas = membros.map((m) => ({
      m,
      el: h('tr', { class: m.grupo === 'sem' ? 'kz-matriz--sem' : '' },
        h('td', { class: 'kz-matriz__pessoa' }, h('div', { class: 'kz-pessoa' }, avatarPessoa(m),
          h('div', { class: 'kz-pessoa__textos' }, h('span', { class: 'kz-pessoa__nome' }, m.nome || '—'), h('span', { class: 'kz-pessoa__email', title: m.email || '' }, m.email || '')))),
        m.efetivos.map((e) => h('td', { class: 'kz-matriz__cel' }, e.papel
          ? h('span', { class: `kz-letra kz-papel--${e.papel}`, title: `${e.controle.nome}: ${ROTULO_ACESSO[e.papel] || e.papel}` }, LETRA_PAPEL[e.papel] || '?')
          : h('span', { class: 'kz-matriz__vazio', title: `${e.controle.nome}: não liberado` }, '·'))),
        h('td', { class: 'kz-matriz__acoes' }, acoesMembro(obra, m, atualizar))),
    }));
    const total = h('tr', { class: 'kz-matriz__total' }, h('td', { class: 'kz-matriz__pessoa' }, 'Pessoas com acesso'),
      controles.map((c) => h('td', { class: 'kz-matriz__cel' }, String(membros.filter((m) => { const p = papelEfetivoEquipe(m, c); return p && p !== 'nenhum'; }).length))),
      h('td', { class: 'kz-matriz__acoes' }, ''));
    const vazio = h('div', { class: 'kz-matriz__nada' }, criarIcone('busca'), h('b', {}, 'Ninguém encontrado'), h('span', {}, 'Use "Adicionar pessoa" ou mude o filtro.'));
    vazio.hidden = true;
    const matriz = membros.length
      ? h('div', { class: 'kz-matriz' }, h('table', {}, h('thead', {}, cab), h('tbody', {}, linhas.map((l) => l.el)), h('tfoot', {}, total)))
      : h('div', { class: 'kz-matriz__nada' }, criarIcone('usuario'), h('b', {}, 'Ninguém na equipe ainda'), h('span', {}, 'Use "Adicionar pessoa" para liberar alguém.'));

    // Filtro rapido + busca (nome, e-mail ou controle)
    let grupo = ''; let termo = '';
    const aplicar = () => {
      const t = termo.toLowerCase();
      let visiveis = 0;
      linhas.forEach(({ m, el }) => {
        const ok = (!grupo || m.grupo === grupo) && (!t || `${m.nome || ''} ${m.email || ''} ${m.acessoTexto}`.toLowerCase().includes(t));
        el.hidden = !ok; if (ok) visiveis += 1;
      });
      vazio.hidden = visiveis > 0;
    };
    const chips = criarChips({
      rotulo: 'Filtrar equipe', valor: '',
      opcoes: [
        { valor: '', texto: `Todos (${membros.length})` },
        { valor: 'gestor', texto: `Gestores (${conta('gestor')})` },
        { valor: 'membro', texto: `Membros (${conta('membro')})` },
        { valor: 'sem', texto: `Sem acesso (${conta('sem')})` },
      ],
      onMudar: (v) => { grupo = v; aplicar(); },
    });
    const busca = h('label', { class: 'kz-busca kz-equipe__busca' }, criarIcone('busca'),
      h('input', { type: 'search', class: 'kz-busca__campo', placeholder: 'Buscar por nome, e-mail ou aplicativo', 'aria-label': 'Buscar na equipe', onInput: (e) => { termo = e.target.value.trim(); aplicar(); } }));
    const legenda = h('div', { class: 'kz-legenda' }, h('span', { class: 'kz-legenda__titulo' }, 'Papéis:'),
      ['gestor', 'admin', 'editor', 'leitor', 'nenhum'].map((p) => h('span', { class: `kz-legenda__item kz-papel--${p}` }, h('b', { class: 'kz-letra' }, LETRA_PAPEL[p]), ROTULO_ACESSO[p])));

    return h('div', { class: 'kz-equipe' },
      h('div', { class: 'kz-equipe__barra' }, resumo, busca),
      h('div', { class: 'kz-equipe__barra' }, chips.elemento, legenda),
      matriz,
      vazio);
  });

  return [
    criarAlerta({
      tipo: 'info',
      mensagem: perfil.gestorGeral
        ? 'Como gestor geral, você também pode nomear o gestor desta obra (caixa "Gestor desta obra" ao editar).'
        : 'Você libera pessoas e aplicativos somente nesta obra. Gestores da obra são nomeados pelos gestores gerais.',
    }),
    painel.elemento,
  ];
}


/* =============================================================================
   06. PAGINA: CONFIGURAR CONTROLES DA OBRA (gestor)
   ========================================================================== */

async function gravarControles(obra, controles, mensagem) {
  // Grava so o que mudou em relacao ao que estava na tela (nao a lista inteira),
  // para nao apagar o que outro gestor salvou nesse meio tempo.
  const antes = obra.controles || {};
  const alterados = {};
  Object.entries(controles).forEach(([id, c]) => { if (JSON.stringify(antes[id]) !== JSON.stringify(c)) alterados[id] = c; });
  const removidos = Object.keys(antes).filter((id) => !(id in controles));
  try {
    if (Object.keys(alterados).length || removidos.length) {
      await atualizarControlesObra(obra.id, alterados, removidos, perfil.email);
    }
    toast.sucesso(mensagem, obra.sigla);
    await recarregar('config-controles');
  } catch (erro) {
    toast.erro('Não foi possível salvar', erro.message);
  }
}

function abrirAtivarBasicos(obra) {
  const faltando = Object.entries(CONTROLES_BASICOS).filter(([id]) => !(obra.controles || {})[id]);
  if (!faltando.length) { toast.info('Todos os aplicativos básicos já estão ativos'); return; }
  const formulario = criarFormulario({
    colunas: 2,
    semBotoes: true,
    campos: faltando.map(([id, c]) => ({ nome: id, rotulo: c.nome, tipo: 'checkbox', valor: true })),
    onEnviar: async (v) => {
      const controles = { ...(obra.controles || {}) };
      faltando.forEach(([id, c]) => { if (v[id]) controles[id] = { ...c, basico: true }; });
      modal.fechar();
      await gravarControles(obra, controles, 'Aplicativos ativados');
    },
  });
  const modal = criarModal({
    titulo: 'Ativar aplicativos básicos',
    destruirAoFechar: true,
    conteudo: formulario.elemento,
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Ativar marcados', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

/** Nuvem do controle: firebaseConfig guardado em obras/{obra}.controles.{id}.nuvem (o controle le e salva nele). */
const CAMPOS_NUVEM = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
const textoNuvem = (nuvem) => (nuvem && nuvem.projectId
  ? `const firebaseConfig = {\n${CAMPOS_NUVEM.filter((k) => nuvem[k]).map((k) => `  ${k}: "${nuvem[k]}",`).join('\n')}\n};`
  : '');
const resumoNuvem = (c) => (c.nuvem && c.nuvem.projectId
  ? (c.nuvem.projectId === FIREBASE.projectId ? 'Nuvem: Portal KZ' : `Nuvem: ${c.nuvem.projectId}`)
  : 'Nuvem: não definida');

function abrirControleProprio(obra, existente = null) {
  const formulario = criarFormulario({
    colunas: 1,
    semBotoes: true,
    valores: existente
      ? { nome: existente.nome, url: existente.url, tipo: existente.basico ? 'basico' : 'proprio', nuvem: textoNuvem(existente.nuvem) }
      : { tipo: 'proprio' },
    campos: [
      { nome: 'nome', rotulo: 'Nome do aplicativo', obrigatorio: true, regras: { minCaracteres: 3, maxCaracteres: 60 } },
      { nome: 'url', rotulo: 'Link do aplicativo', obrigatorio: true, placeholder: 'https://kzplanejamentoecustos-boop.github.io/...', regras: { validar: validarLink } },
      {
        nome: 'tipo', rotulo: 'Tipo', tipo: 'select', obrigatorio: true,
        opcoes: [{ valor: 'proprio', texto: 'Próprio da obra' }, { valor: 'basico', texto: 'Básico' }],
        dica: 'Próprio da obra: feito só para esta obra. Básico: aplicativo padrão, usado em todas as obras.',
      },
      {
        nome: 'nuvem', rotulo: 'Nuvem do aplicativo (firebaseConfig)', tipo: 'textarea',
        placeholder: 'Cole aqui o código do console do Firebase:\nconst firebaseConfig = {\n  apiKey: "...",\n  projectId: "...",\n  appId: "..."\n};',
        dica: 'Opcional. Onde o aplicativo salva as versões desta obra. Em branco: o aplicativo usa a nuvem que já vem no código dele. Console do Firebase > Configurações do projeto > Seus apps.',
      },
    ],
    onEnviar: async ({ nome, url, tipo, nuvem }) => {
      let configNuvem = null;
      if (String(nuvem || '').trim()) {
        const leitura = interpretarConfigFirebase(nuvem);
        if (!leitura.valido) { formulario.definirErro('nuvem', leitura.erros.join(' ')); return; }
        configNuvem = Object.fromEntries(CAMPOS_NUVEM.filter((k) => leitura.config[k]).map((k) => [k, leitura.config[k]]));
      }
      const id = existente ? existente.id : codigoObra(nome);
      const controles = { ...(obra.controles || {}) };
      if (!existente && (controles[id] || CONTROLES_BASICOS[id] || id === 'membros')) {
        formulario.definirErro('nome', 'Já existe um aplicativo com esse nome nesta obra.');
        return;
      }
      controles[id] = { ...(existente ? controles[id] || {} : {}), nome, url, basico: tipo === 'basico', tipoEscolhido: true };
      if (configNuvem) controles[id].nuvem = configNuvem; else delete controles[id].nuvem;
      modal.fechar();
      await gravarControles(obra, controles, existente ? 'Aplicativo atualizado' : 'Aplicativo cadastrado');
    },
  });
  const modal = criarModal({
    titulo: existente ? `Editar ${existente.nome}` : 'Cadastrar aplicativo da obra',
    destruirAoFechar: true,
    conteudo: [
      existente && existente.obsoleto ? criarAlerta({
        tipo: 'warning', titulo: 'Aplicativo obsoleto',
        mensagem: 'Ele não aparece em "Minhas obras" nem nos aplicativos desta obra. Clique em "Reativar" para ele voltar.',
      }) : null,
      criarAlerta({ tipo: 'info', mensagem: 'O aplicativo é feito no padrão KZ e publicado no GitHub. Aqui você cadastra o nome, o link, o tipo (próprio da obra ou básico) e, se quiser, a nuvem onde ele salva.' }),
      formulario.elemento,
    ],
    acoes: [
      existente ? {
        texto: existente.obsoleto ? 'Reativar' : 'Obsoleto',
        icone: existente.obsoleto ? 'check' : 'olho',
        variante: existente.obsoleto ? 'success' : 'warning',
        fechar: false,
        onClick: () => marcarObsoleto(obra, existente, !existente.obsoleto, modal),
      } : null,
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Salvar', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ].filter(Boolean),
  });
  modal.abrir();
}

/** Marca (ou desmarca) o controle como obsoleto: nao apaga nada, so esconde das obras. */
async function marcarObsoleto(obra, controle, obsoleto, modal) {
  const ok = await confirmar(obsoleto
    ? { titulo: `Marcar ${controle.nome} como obsoleto?`, mensagem: 'Ele some de "Minhas obras" e dos aplicativos desta obra para todos. Nada é apagado: os dados e os acessos continuam guardados e voltam se você reativar.', textoConfirmar: 'Marcar como obsoleto' }
    : { titulo: `Reativar ${controle.nome}?`, mensagem: 'Ele volta a aparecer em "Minhas obras" e nos aplicativos desta obra, com os acessos de antes.', textoConfirmar: 'Reativar' });
  if (!ok) return;
  const controles = { ...(obra.controles || {}) };
  const atual = { ...(controles[controle.id] || {}) };
  if (obsoleto) atual.obsoleto = true; else delete atual.obsoleto;
  controles[controle.id] = atual;
  modal.fechar();
  await gravarControles(obra, controles, obsoleto ? 'Aplicativo marcado como obsoleto' : 'Aplicativo reativado');
}

/** O controle e o RDO quando o link aponta para .../rdo/ (mesma regra usada pelo app RDO). */
const ehControleRdo = (c) => /\/rdo(\/|$|[?#.-])/i.test(String((c && c.url) || ''));

const LADOS_APROVACAO = [
  { lado: 'contratada', rotulo: '1ª aprovação — Contratada' },
  { lado: 'contratante', rotulo: '2ª aprovação — Contratante' },
];

/** Gestor define os e-mails dos 2 aprovadores do RDO: obra.controles[id].aprovadores. */
async function abrirAprovadoresRdo(obra, controle) {
  let membros = [];
  try { membros = ordenar(await listarMembros(obra.id), 'nome'); } catch (erro) { toast.erro('Não foi possível ler a equipe', erro.message); }
  const atuais = controle.aprovadores || {};
  const daEquipe = (email) => membros.some((m) => String(m.email || '').toLowerCase() === email);
  const opcoes = membros.filter((m) => m.email).map((m) => ({ valor: String(m.email).toLowerCase(), texto: `${m.nome || m.email} · ${m.email}` }));
  const valores = {};
  LADOS_APROVACAO.forEach(({ lado }) => {
    const email = String(atuais[lado] || '').toLowerCase();
    valores[`equipe_${lado}`] = daEquipe(email) ? email : '';
    valores[`outro_${lado}`] = email && !daEquipe(email) ? email : '';
  });
  const formulario = criarFormulario({
    colunas: 1,
    semBotoes: true,
    valores,
    campos: LADOS_APROVACAO.flatMap(({ lado, rotulo }) => [
      { nome: `equipe_${lado}`, rotulo, tipo: 'select', placeholder: '— escolha na equipe da obra —', opcoes },
      { nome: `outro_${lado}`, rotulo: 'ou digite outro e-mail', tipo: 'email', placeholder: 'nome@empresa.com.br' },
    ]),
    onEnviar: async (v) => {
      const aprovadores = {};
      for (const { lado } of LADOS_APROVACAO) {
        aprovadores[lado] = String(v[`outro_${lado}`] || v[`equipe_${lado}`] || '').trim().toLowerCase();
      }
      if (aprovadores.contratada && aprovadores.contratada === aprovadores.contratante) {
        formulario.definirErro('outro_contratante', 'Use pessoas diferentes para a 1ª e a 2ª aprovação.');
        return;
      }
      const controles = { ...(obra.controles || {}) };
      controles[controle.id] = { ...(controles[controle.id] || {}), aprovadores };
      modal.fechar();
      await gravarControles(obra, controles, 'Aprovadores do RDO salvos');
      const semAcesso = LADOS_APROVACAO.map(({ lado }) => aprovadores[lado]).filter(Boolean).filter((email) => {
        const m = membros.find((x) => String(x.email || '').toLowerCase() === email);
        return !m || !['editor', 'admin'].includes(papelNoControle(m, controle.id));
      });
      if (semAcesso.length) toast.aviso('Confira a equipe', `${semAcesso.join(' e ')} precisa(m) estar na equipe da obra com papel Editor ou Admin no RDO para conseguir aprovar.`);
    },
  });
  const modal = criarModal({
    titulo: `Aprovadores do RDO — ${obra.sigla}`,
    destruirAoFechar: true,
    conteudo: [
      criarAlerta({ tipo: 'info', mensagem: 'Só estas pessoas conseguem aprovar os relatórios desta obra: primeiro a contratada, depois o contratante. Elas precisam estar na equipe com papel Editor ou Admin no RDO. Se preencher "outro e-mail", ele vale no lugar da escolha da lista.' }),
      formulario.elemento,
    ],
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Salvar', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

function paginaConfigControles() {
  const obra = obraAtual;
  if (!obra || !ehGestorDaObra(obra)) return [criarAlerta({ tipo: 'warning', mensagem: 'Somente o gestor da obra acessa esta página.' })];

  const todos = listaControles(obra, { comObsoletos: true }).map((c) => ({ ...c, grupo: c.obsoleto ? 'obsoleto' : (c.basico ? 'basico' : 'proprio') }));
  const conta = (g) => todos.filter((c) => c.grupo === g).length;
  const ativos = todos.filter((c) => !c.obsoleto);
  const obsoletos = todos.filter((c) => c.obsoleto);
  const icone = (c, i) => { const k = chaveApp(c); return iconeApp(k, corApp(c, k, i)); };
  const badgeTipo = (c) => (c.basico ? criarBadge({ texto: 'Básico', variante: 'info' }) : criarBadge({ texto: 'Próprio da obra', variante: 'warning' }));
  const aprovadoresDefinidos = (c) => LADOS_APROVACAO.filter(({ lado }) => (c.aprovadores || {})[lado]).length;
  const semModal = { fechar() {} };

  const desativar = async (c) => {
    const ok = await confirmar({ titulo: `Desativar ${c.nome}?`, mensagem: 'O aplicativo some do portal desta obra. Os dados gravados não são apagados e voltam se você ativar de novo.', textoConfirmar: 'Desativar', perigo: true });
    if (!ok) return;
    const controles = { ...(obra.controles || {}) };
    delete controles[c.id];
    await gravarControles(obra, controles, 'Aplicativo desativado');
  };
  const bAprov = (c) => (ehControleRdo(c) ? criarBotao({ texto: 'Aprovadores', icone: 'usuario', variante: 'outline', tamanho: 'sm', titulo: 'Definir quem aprova o RDO', onClick: () => abrirAprovadoresRdo(obra, c) }) : null);
  const bEditar = (c) => criarBotao({ icone: 'editar', variante: 'ghost', tamanho: 'sm', titulo: `Editar ${c.nome}`, onClick: () => abrirControleProprio(obra, c) });
  const bObsoleto = (c) => criarBotao({
    texto: c.obsoleto ? 'Reativar' : undefined, icone: c.obsoleto ? 'check' : 'olho', variante: c.obsoleto ? 'success' : 'ghost', tamanho: 'sm',
    titulo: c.obsoleto ? `Reativar ${c.nome}` : `Marcar ${c.nome} como obsoleto`, onClick: () => marcarObsoleto(obra, c, !c.obsoleto, semModal),
  });
  const bDesativar = (c) => criarBotao({ icone: 'lixeira', variante: 'ghost', tamanho: 'sm', titulo: `Desativar ${c.nome}`, onClick: () => desativar(c) });

  // Filtro rapido + busca (nome ou codigo)
  let grupo = ''; let termo = '';
  const itens = []; const secoes = [];
  const registra = (el, c) => { el.dataset.ctl = c.id; itens.push({ el, c }); return el; };
  const nada = h('div', { class: 'kz-cfg-nada' }, criarIcone('busca'), h('b', {}, 'Nenhum aplicativo encontrado'), h('span', {}, 'Mude o filtro ou a busca.'));
  nada.hidden = true;
  const aplicar = () => {
    const t = termo.toLowerCase();
    itens.forEach(({ el, c }) => { el.hidden = !((!grupo || c.grupo === grupo) && (!t || `${c.nome} ${c.id}`.toLowerCase().includes(t))); });
    secoes.forEach((s) => { s.hidden = !s.querySelector('[data-ctl]:not([hidden])'); });
    nada.hidden = itens.some(({ el }) => !el.hidden);
  };
  const chips = criarChips({
    rotulo: 'Filtrar aplicativos', valor: '',
    opcoes: [
      { valor: '', texto: `Todos (${todos.length})` },
      { valor: 'basico', texto: `Básicos (${conta('basico')})` },
      { valor: 'proprio', texto: `Próprios da obra (${conta('proprio')})` },
      { valor: 'obsoleto', texto: `Obsoletos (${conta('obsoleto')})` },
    ],
    onMudar: (v) => { grupo = v; aplicar(); },
  });
  const busca = h('label', { class: 'kz-busca kz-equipe__busca' }, criarIcone('busca'),
    h('input', { type: 'search', class: 'kz-busca__campo', placeholder: 'Buscar por nome ou código', 'aria-label': 'Buscar aplicativo', onInput: (e) => { termo = e.target.value.trim(); aplicar(); } }));
  const resumo = h('div', { class: 'kz-resumo' },
    h('span', { class: 'kz-resumo__item' }, h('b', {}, ativos.length), ' ativos'),
    h('span', { class: 'kz-resumo__item' }, h('b', {}, conta('basico')), ' básicos'),
    h('span', { class: 'kz-resumo__item' }, h('b', {}, conta('proprio')), ' próprios'),
    h('span', { class: `kz-resumo__item${obsoletos.length ? ' kz-resumo__item--alerta' : ''}` }, h('b', {}, obsoletos.length), ' obsoletos'));

  // Ativos: icones grandes como na tela inicial (clique no icone abre o controle)
  const tile = (c, i) => registra(h('article', { class: 'kz-cfg-tile' },
    c.basico ? null : h('span', { class: 'kz-app__marca' }, 'Da obra'),
    h('button', { type: 'button', class: 'kz-cfg-tile__abrir', title: `Abrir ${c.nome}`, onClick: () => abrirControle(obra, c) },
      icone(c, i), h('span', { class: 'kz-cfg-tile__nome' }, c.nome)),
    ehControleRdo(c)
      ? h('span', { class: `kz-cfg-tile__aviso${aprovadoresDefinidos(c) === LADOS_APROVACAO.length ? '' : ' kz-cfg-tile__aviso--falta'}` }, `Aprovadores: ${aprovadoresDefinidos(c)} de ${LADOS_APROVACAO.length}`)
      : h('code', { class: 'kz-cfg-cod' }, c.id),
    h('code', { class: 'kz-cfg-cod', title: 'Onde o aplicativo salva as versões desta obra' }, resumoNuvem(c)),
    h('div', { class: 'kz-cfg-tile__acoes' }, bAprov(c), bEditar(c), bObsoleto(c), bDesativar(c))), c);
  const secAtivos = h('section', { class: 'kz-cfg-sec' },
    h('h3', { class: 'kz-cfg-sec__tit' }, `Ativos na obra (${ativos.length})`, h('span', { class: 'kz-cfg-sec__dica' }, 'clique no ícone para abrir o aplicativo')),
    ativos.length
      ? h('div', { class: 'kz-cfg-tiles' }, ativos.map((c) => tile(c, todos.indexOf(c))))
      : h('div', { class: 'kz-cfg-nada' }, criarIcone('tabela'), h('b', {}, 'Nenhum aplicativo ativo'), h('span', {}, 'Use "Ativar aplicativos básicos" ou "Cadastrar aplicativo".')));
  if (ativos.length) secoes.push(secAtivos);

  // Obsoletos: bloco separado, com Reativar
  const secObs = obsoletos.length ? h('section', { class: 'kz-cfg-sec kz-cfg-sec--obs' },
    h('h3', { class: 'kz-cfg-sec__tit' }, `Obsoletos (${obsoletos.length})`, h('span', { class: 'kz-cfg-sec__dica' }, 'escondidos de todos; os dados continuam guardados')),
    h('div', { class: 'kz-cfg-lista' }, obsoletos.map((c) => registra(h('div', { class: 'kz-cfg-lista__item' }, icone(c, todos.indexOf(c)),
      h('div', { class: 'kz-cfg-textos' }, h('span', { class: 'kz-cfg-nome' }, c.nome), h('code', { class: 'kz-cfg-cod' }, c.id)),
      badgeTipo(c), h('span', { class: 'kz-cfg-espaco' }), bObsoleto(c), bEditar(c), bDesativar(c)), c)))) : null;
  if (secObs) secoes.push(secObs);

  return [h('div', { class: 'kz-equipe kz-cfg' },
    h('div', { class: 'kz-equipe__barra' }, resumo, busca),
    chips.elemento,
    secAtivos, secObs, nada)];
}


/* =============================================================================
   07b. PAGINA: CONTROLADOR (gestor geral) — nome, icone e cor dos controles
   Grava em cada obra que tem o controle (controles.<id>.nome / .icone / .cor),
   entao a mudanca vale para todas as obras. Obra nova copia o que foi escolhido aqui.
   ========================================================================== */

const NOME_ICONE = {
  efetivo: 'Efetivo', custos: 'Custos', medicao: 'Medição', faturamento: 'Faturamento', histograma: 'Histograma',
  suprimentos: 'Suprimentos', cronograma: 'Cronograma', organograma: 'Organograma', 'relatorio-fotografico': 'Fotográfico',
  'relatorio-bexup': 'BEXUP', atividades: 'Atividades', rdo: 'RDO', combustivel: 'Combustível', '3d': '3D',
  dragagem: 'Dragagem', padronizador: 'Padronizador', ponto: 'Ponto', padrao: 'Padrão',
};
const TOTAL_CORES = 18;

/** Todos os controles de todas as obras, juntos pelo codigo (um item por controle). */
function controlesDeTodasObras() {
  const mapa = new Map();
  (perfil.obras || []).forEach((o) => listaControles(o, { comObsoletos: true }).forEach((c) => {
    const item = mapa.get(c.id) || { id: c.id, nome: c.nome, url: c.url, basico: c.basico, obras: [] };
    item.obras.push(o);
    if (c.personalizado) { item.nome = c.nome; item.icone = c.icone; item.cor = c.cor; item.personalizado = true; }
    mapa.set(c.id, item);
  }));
  Object.entries(CONTROLES_BASICOS).forEach(([id, c]) => {
    if (!mapa.has(id)) mapa.set(id, { id, nome: c.nome, url: c.url, basico: true, obras: [] });
  });
  return ordenar([...mapa.values()], 'nome');
}

/** O que o Controlador escolheu para um controle (usado ao criar obra nova). */
function personalizacaoDoControle(id) {
  const item = controlesDeTodasObras().find((c) => c.id === id && c.personalizado);
  if (!item) return {};
  const p = { nome: item.nome, personalizado: true };
  if (item.icone) p.icone = item.icone;
  if (item.cor) p.cor = item.cor;
  return p;
}

function paginaControlador() {
  const itens = controlesDeTodasObras();
  const busca = h('input', {
    type: 'search', class: 'kz-busca__campo', placeholder: 'Buscar aplicativo', 'aria-label': 'Buscar aplicativo',
    onInput: (e) => {
      const t = e.target.value.trim().toLowerCase();
      grade.querySelectorAll('.kz-ctl').forEach((el) => { el.hidden = Boolean(t) && !el.dataset.nome.includes(t); });
    },
  });
  const grade = h('div', { class: 'kz-ctls' }, itens.map((c, i) => {
    const k = chaveApp(c);
    const semObra = !c.obras.length;
    return h('article', { class: `kz-ctl kz-cor-${corApp(c, k, i)}`, 'data-nome': c.nome.toLowerCase() },
      h('div', { class: 'kz-ctl__marca' }, iconeApp(k, corApp(c, k, i))),
      h('div', { class: 'kz-ctl__textos' },
        h('span', { class: 'kz-ctl__nome' }, c.nome),
        h('span', { class: 'kz-ctl__info' },
          c.basico ? 'Básico' : 'Próprio da obra', ' · ',
          semObra ? 'em nenhuma obra' : `${c.obras.length} ${c.obras.length === 1 ? 'obra' : 'obras'}`,
          c.personalizado ? h('span', { class: 'kz-ctl__selo' }, 'Personalizado') : null)),
      criarBotao({
        texto: 'Editar', icone: 'editar', variante: 'outline', tamanho: 'sm', desabilitado: semObra,
        titulo: semObra ? 'Ative este aplicativo em uma obra para poder editar' : `Mudar nome e logo de ${c.nome}`,
        onClick: () => abrirEditorControlador(c, i),
      }));
  }));
  const ehImagem = /^(data:image|https?:|\.?\/)/.test(String(MARCA.logo));
  const identidade = criarPainel({
    titulo: 'Título e logo do Portal', icone: 'painel',
    conteudo: h('div', { class: 'kz-marca' },
      h('div', { class: 'kz-marca__previa' },
        h('div', { class: 'kz-marca__logo' }, conteudoLogo(MARCA.logo)),
        h('div', { class: 'kz-marca__textos' },
          h('span', { class: 'kz-marca__titulo' }, MARCA.titulo),
          h('span', { class: 'kz-marca__sub' }, ehImagem ? 'Logo: imagem enviada' : 'Logo: texto padrão KZ'))),
      h('div', { class: 'kz-marca__info' }, 'Aparece no topo do Portal, no alto do Menu e na tela de entrada (login), para todos.'),
      criarBotao({ texto: 'Editar título e logo', icone: 'editar', variante: 'primary', onClick: abrirEditorMarca })),
  }).elemento;
  return [
    identidade,
    criarAlerta({ tipo: 'info', mensagem: 'Aqui você muda o nome e o logo (ícone e cor) de cada aplicativo. A mudança vale para todas as obras que usam o aplicativo e para as obras novas.' }),
    criarPainel({
      titulo: 'Controlador', icone: 'editar', tag: `${itens.length} aplicativos`, semEspaco: true,
      conteudo: h('div', { class: 'kz-controlador' },
        h('label', { class: 'kz-busca kz-controlador__busca' }, criarIcone('busca'), busca),
        grade),
    }).elemento,
  ];
}

/** Editor do titulo e da logo do Portal (config/portal). */
function abrirEditorMarca() {
  let logo = /^(data:image|https?:)/.test(String(MARCA.logo)) ? MARCA.logo : '';
  let titulo = MARCA.titulo;
  const previaLogo = h('div', { class: 'kz-marca__logo kz-marca__logo--grande' });
  const previaTitulo = h('span', { class: 'kz-marca-topo__titulo' });
  const botaoRemover = criarBotao({ texto: 'Voltar ao KZ', icone: 'lixeira', variante: 'ghost', tamanho: 'sm', onClick: () => { logo = ''; desenhar(); } });
  const desenhar = () => {
    previaLogo.replaceChildren(conteudoLogo(logo || MARCA_PADRAO.logo));
    previaTitulo.textContent = titulo || MARCA_PADRAO.titulo;
    botaoRemover.disabled = !logo;
  };
  const entrada = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', class: 'ctc-hidden', tabindex: '-1', 'aria-hidden': 'true' });
  entrada.addEventListener('change', async () => {
    const arquivo = entrada.files[0];
    entrada.value = '';
    if (!arquivo) return;
    try { logo = await lerImagemComoDataURL(arquivo, { ladoMaximo: 320 }); desenhar(); }
    catch (erro) { toast.erro('Imagem não carregada', erro.message); }
  });
  const campo = h('input', { type: 'text', class: 'ctc-input', value: titulo, maxlength: 60, 'aria-label': 'Título do Portal', onInput: (e) => { titulo = e.target.value; erro.textContent = ''; desenhar(); } });
  const erro = h('span', { class: 'kz-ctl-erro' });
  desenhar();

  const modal = criarModal({
    titulo: 'Título e logo do Portal', tamanho: 'md', destruirAoFechar: true,
    conteudo: [
      h('div', { class: 'kz-marca-topo' }, h('div', { class: 'kz-marca-topo__marca' }, previaLogo, previaTitulo), h('span', { class: 'kz-marca-topo__dica' }, 'Prévia do topo')),
      h('label', { class: 'kz-ctl-rotulo' }, 'Título', campo, erro),
      h('div', { class: 'kz-ctl-rotulo' }, 'Logo',
        h('div', { class: 'kz-marca__botoes' },
          criarBotao({ texto: 'Enviar imagem da logo', icone: 'upload', variante: 'outline', tamanho: 'sm', onClick: () => entrada.click() }),
          botaoRemover),
        h('span', { class: 'kz-marca__dica' }, 'PNG, JPG, GIF, WEBP ou SVG. A imagem é reduzida automaticamente. Fundo transparente fica melhor no topo azul.'),
        entrada),
    ],
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      {
        texto: 'Salvar para todos', variante: 'primary', icone: 'check',
        onClick: async () => {
          const limpo = titulo.trim();
          if (limpo.length < 3) { erro.textContent = 'Use pelo menos 3 letras.'; campo.focus(); return false; }
          try {
            await salvarIdentidadePortal({ titulo: limpo, logo }, perfil.email);
            toast.sucesso('Título e logo salvos', 'Já aparecem para todos.');
            modal.fechar();
            aplicarMarca({ titulo: limpo, logo });   // monta o Portal de novo com o titulo/logo novos
          } catch (e) {
            toast.erro('Não foi possível salvar', e.message);
          }
          return false;
        },
      },
    ],
  });
  modal.abrir();
}

function abrirEditorControlador(item, indice) {
  let icone = item.icone || null;
  let cor = item.cor || null;
  let nome = item.nome;

  const chaveAtual = () => (icone && ICONES_APP[icone] ? icone : chaveApp({ id: item.id, nome }));
  const corAtual = () => corApp({ cor }, chaveAtual(), indice);

  const previa = h('div', { class: 'kz-ctl-previa' });
  const galeria = h('div', { class: 'kz-ctl-galeria', role: 'radiogroup', 'aria-label': 'Ícone' });
  const cores = h('div', { class: 'kz-ctl-cores', role: 'radiogroup', 'aria-label': 'Cor' });

  const desenhar = () => {
    const k = chaveAtual(); const n = corAtual();
    previa.replaceChildren(
      h('div', { class: `kz-ctl-previa__app kz-cor-${n}` }, iconeApp(k, n), h('span', { class: 'kz-ctl-previa__nome' }, nome || 'Nome do aplicativo')),
      h('span', { class: 'kz-ctl-previa__dica' }, icone || cor ? 'Logo escolhido' : 'Logo automático (pelo nome)'));
    galeria.replaceChildren(...Object.keys(ICONES_APP).map((chave) => h('button', {
      type: 'button', class: `kz-ctl-galeria__item${chave === k ? ' kz-ctl--sel' : ''}`, role: 'radio', 'aria-checked': String(chave === k), title: NOME_ICONE[chave] || chave,
      onClick: () => { icone = chave; desenhar(); },
    }, iconeApp(chave, n), h('span', {}, NOME_ICONE[chave] || chave))));
    cores.replaceChildren(...Array.from({ length: TOTAL_CORES }, (_, j) => j + 1).map((num) => h('button', {
      type: 'button', class: `kz-ctl-cores__item kz-cor-${num}${num === n ? ' kz-ctl--sel' : ''}`, role: 'radio', 'aria-checked': String(num === n), title: `Cor ${num}`,
      onClick: () => { cor = num; desenhar(); },
    })));
  };

  const campoNome = h('input', {
    type: 'text', class: 'ctc-input', value: nome, maxlength: 60, 'aria-label': 'Nome do aplicativo',
    onInput: (e) => { nome = e.target.value; desenhar(); },
  });
  const erroNome = h('span', { class: 'kz-ctl-erro' });
  desenhar();

  const modal = criarModal({
    titulo: `Controlador — ${item.nome}`, tamanho: 'lg', destruirAoFechar: true,
    conteudo: [
      h('div', { class: 'kz-ctl-editor' },
        previa,
        h('div', { class: 'kz-ctl-editor__campos' },
          h('label', { class: 'kz-ctl-rotulo' }, 'Nome do aplicativo', campoNome, erroNome),
          h('div', { class: 'kz-ctl-rotulo' }, 'Ícone', galeria),
          h('div', { class: 'kz-ctl-rotulo' }, 'Cor', cores))),
      h('p', { class: 'kz-ctl-aviso' }, `Vale para ${item.obras.length} ${item.obras.length === 1 ? 'obra' : 'obras'}: ${item.obras.map((o) => o.sigla).join(', ')}.`),
    ],
    acoes: [
      { texto: 'Usar logo automático', variante: 'ghost', onClick: () => { icone = null; cor = null; desenhar(); return false; } },
      { texto: 'Cancelar', variante: 'outline', onClick: () => true },
      {
        texto: 'Salvar em todas as obras', variante: 'primary', icone: 'check',
        onClick: async () => {
          const limpo = nome.trim();
          if (limpo.length < 3) { erroNome.textContent = 'Use pelo menos 3 letras.'; campoNome.focus(); return false; }
          try {
            await Promise.all(item.obras.map((o) => {
              const atual = { ...((o.controles || {})[item.id] || {}) };
              delete atual.icone; delete atual.cor;
              const novo = { ...atual, nome: limpo, personalizado: true };
              if (icone) novo.icone = icone;
              if (cor) novo.cor = cor;
              return atualizarControlesObra(o.id, { [item.id]: novo }, [], perfil.email);
            }));
            toast.sucesso('Aplicativo atualizado', `${limpo} em ${item.obras.length} ${item.obras.length === 1 ? 'obra' : 'obras'}`);
            modal.fechar();
            await recarregar('controlador');
          } catch (erro) {
            toast.erro('Não foi possível salvar', erro.message);
          }
          return false;
        },
      },
    ],
  });
  modal.abrir();
}


/* =============================================================================
   07. PAGINA: OBRAS (gestor geral)
   ========================================================================== */

function abrirNovaObra() {
  const formulario = criarFormulario({
    colunas: 2,
    semBotoes: true,
    campos: [
      { nome: 'nome', rotulo: 'Nome da obra', obrigatorio: true, larguraTotal: true, regras: { minCaracteres: 3, maxCaracteres: 100 } },
      {
        nome: 'sigla', rotulo: 'Sigla (vira o código da obra)', obrigatorio: true, placeholder: 'Ex.: WSF3',
        regras: { maxCaracteres: 12, validar: (v) => (codigoObra(v) && codigoObra(v) !== 'membros' ? true : 'Use letras e números.') },
        dica: 'O código não muda depois de criado.',
      },
      ...Object.entries(CONTROLES_BASICOS).map(([id, c]) => ({ nome: `c_${id}`, rotulo: c.nome, tipo: 'checkbox', valor: true })),
    ],
    onEnviar: async (v) => {
      const codigo = codigoObra(v.sigla);
      const controles = {};
      Object.entries(CONTROLES_BASICOS).forEach(([id, c]) => { if (v[`c_${id}`]) controles[id] = { ...c, ...personalizacaoDoControle(id), basico: true }; });
      try {
        await criarObra({ codigo, nome: v.nome.trim(), sigla: v.sigla.trim().toUpperCase(), controles, autor: perfil.email });
        modal.fechar();
        toast.sucesso('Obra criada', `${v.nome} (código ${codigo}). Agora adicione a equipe.`);
        obraAtual = { id: codigo };
        guardarObra(codigo);
        await recarregar('equipe');
      } catch (erro) {
        formulario.definirErro('sigla', erro.message);
      }
    },
  });
  const modal = criarModal({
    titulo: 'Nova obra',
    tamanho: 'lg',
    destruirAoFechar: true,
    conteudo: [
      h('p', { class: 'ctc-text-sm ctc-text-muted' }, 'Aplicativos básicos que a obra recebe (o gestor da obra pode mudar depois):'),
      formulario.elemento,
    ],
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Criar obra', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

function abrirEditarObra(obra) {
  const formulario = criarFormulario({
    colunas: 1,
    semBotoes: true,
    valores: { nome: obra.nome, situacao: obra.situacao || 'ativa' },
    campos: [
      { nome: 'nome', rotulo: 'Nome da obra', obrigatorio: true, regras: { minCaracteres: 3, maxCaracteres: 100 } },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'select', opcoes: [{ valor: 'ativa', texto: 'Ativa' }, { valor: 'encerrada', texto: 'Encerrada' }] },
    ],
    onEnviar: async (v) => {
      try {
        await atualizarObra(obra.id, { nome: v.nome.trim(), situacao: v.situacao }, perfil.email);
        modal.fechar();
        toast.sucesso('Obra atualizada', obra.sigla);
        await recarregar('obras');
      } catch (erro) {
        toast.erro('Não salvo', erro.message);
      }
    },
  });
  const modal = criarModal({
    titulo: `Editar ${obra.sigla}`,
    tamanho: 'sm',
    destruirAoFechar: true,
    conteudo: formulario.elemento,
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Salvar', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

function paginaObras() {
  if (!perfil.gestorGeral) return [criarAlerta({ tipo: 'warning', mensagem: 'Somente gestores gerais acessam esta página.' })];
  const tabela = criarTabela({
    dados: perfil.obras.map((o) => ({ ...o, qtdControles: Object.keys(o.controles || {}).length })),
    altura: 'auto',
    vazio: { titulo: 'Nenhuma obra', mensagem: 'Use "Nova obra".' },
    colunas: [
      { campo: 'sigla', titulo: 'Sigla', fixa: true },
      { campo: 'nome', titulo: 'Obra' },
      { campo: 'id', titulo: 'Código', classe: 'ctc-mono' },
      { campo: 'situacao', titulo: 'Situação', render: (v) => (v === 'encerrada' ? criarBadge({ texto: 'Encerrada', variante: 'neutral' }) : criarBadge({ texto: 'Ativa', variante: 'success' })) },
      { campo: 'qtdControles', titulo: 'Aplicativos', tipo: 'numero' },
      { campo: 'criadoEm', titulo: 'Criada em', formatar: (v) => (v ? formatarData(v) : '—') },
      {
        campo: 'acoes', titulo: '', ordenavel: false, classe: 'ctc-col--actions',
        render: (_, o) => h('div', { class: 'ctc-btn-group' },
          criarBotao({ texto: 'Equipe', variante: 'ghost', tamanho: 'sm', onClick: () => selecionarObra(o, 'equipe') }),
          criarBotao({ icone: 'editar', variante: 'ghost', tamanho: 'sm', titulo: `Editar ${o.sigla}`, onClick: () => abrirEditarObra(o) })),
      },
    ],
  });
  return [criarPainel({ titulo: 'Obras', icone: 'painel', semEspaco: true, conteudo: tabela.elemento }).elemento];
}


/* =============================================================================
   08. PAGINA: USUARIOS (gestor geral)
   ========================================================================== */

/** Escolhe a obra e abre o editor de acesso da pessoa nela. */
function escolherObraPara(usuario) {
  const formulario = criarFormulario({
    colunas: 1,
    semBotoes: true,
    campos: [{
      nome: 'obra', rotulo: 'Obra', tipo: 'select', obrigatorio: true, placeholder: 'Selecione',
      opcoes: perfil.obras.map((o) => ({ valor: o.id, texto: `${o.sigla} — ${o.nome}` })),
    }],
    onEnviar: ({ obra: id }) => {
      const obra = perfil.obras.find((o) => o.id === id);
      modal.fechar();
      if (obra) abrirEditorPessoa(obra, usuario, () => app.navegar('usuarios'));
    },
  });
  const modal = criarModal({
    titulo: `Adicionar ${usuario.nome} a uma obra`,
    tamanho: 'sm',
    destruirAoFechar: true,
    conteudo: formulario.elemento,
    acoes: [
      { texto: 'Cancelar', variante: 'outline' },
      { texto: 'Continuar', variante: 'primary', fechar: false, onClick: () => formulario.enviar() },
    ],
  });
  modal.abrir();
}

function paginaUsuarios() {
  if (!perfil.gestorGeral) return [criarAlerta({ tipo: 'warning', mensagem: 'Somente gestores gerais acessam esta página.' })];

  const painel = painelAssincrono({ titulo: 'Contas cadastradas', icone: 'usuario', semEspaco: true }, async () => {
    const [usuarios, membrosPorObra] = await Promise.all([
      listarUsuarios(),
      Promise.all(perfil.obras.map(async (o) => ({ obra: o, membros: await listarMembros(o.id) }))),
    ]);
    const linhas = usuarios.map((u) => {
      const obras = membrosPorObra.filter(({ membros }) => membros.some((m) => m.uid === u.uid)).map(({ obra }) => obra.sigla);
      return { ...u, obras: obras.join(', '), qtd: obras.length };
    });
    return criarTabela({
      dados: ordenar(linhas, [{ campo: 'qtd' }, { campo: 'nome' }]),
      altura: 'auto',
      compacta: true,
      vazio: { titulo: 'Nenhuma conta', mensagem: 'As contas aparecem aqui quando um gestor cadastra a pessoa em Equipe da obra > "Cadastrar pessoa nova".' },
      linhaVariante: (l) => (l.qtd ? null : 'warning'),
      colunas: [
        { campo: 'nome', titulo: 'Nome' },
        { campo: 'email', titulo: 'E-mail' },
        { campo: 'criadoEm', titulo: 'Conta criada', formatar: (v) => (v ? formatarData(v, 'data-hora') : '—') },
        { campo: 'obras', titulo: 'Obras', render: (v) => (v ? v : criarBadge({ texto: 'Aguardando liberação', variante: 'warning' })) },
        {
          campo: 'acoes', titulo: '', ordenavel: false, classe: 'ctc-col--actions',
          render: (_, l) => criarBotao({
            texto: 'Adicionar a obra', variante: 'ghost', tamanho: 'sm', desabilitado: !perfil.obras.length,
            onClick: () => escolherObraPara(l),
          }),
        },
      ],
    }).elemento;
  });

  return [
    criarAlerta({ tipo: 'info', mensagem: 'Linhas em amarelo: contas sem nenhuma obra (aguardando liberação).' }),
    painel.elemento,
  ];
}


/* =============================================================================
   08b. PAGINA: MIGRACAO DOS DADOS ANTIGOS (gestor geral)
   ========================================================================== */

function paginaMigracao() {
  if (!perfil.gestorGeral) return [criarAlerta({ tipo: 'warning', mensagem: 'Somente gestores gerais acessam esta página.' })];
  const obra = perfil.obras.find((o) => o.id === OBRA_MIGRACAO);
  if (!obra) {
    return [criarAlerta({ tipo: 'warning', titulo: `Obra "${OBRA_MIGRACAO.toUpperCase()}" não encontrada`, mensagem: 'Crie a obra com a sigla WSF3 em Gestão geral > Obras antes de migrar.' })];
  }

  const painel = painelAssincrono({ titulo: `Dados antigos → ${obra.sigla}`, icone: 'upload', semEspaco: true }, async () => {
    const linhas = await Promise.all(MIGRACOES.map(async (m) => {
      const [antigos, naObra] = await Promise.all([
        contarDocumentos([m.origem]).catch((erro) => `erro: ${erro.message}`),
        contarDocumentos(['obras', obra.id, m.controle]).catch((erro) => `erro: ${erro.message}`),
      ]);
      return { ...m, antigos, naObra };
    }));
    return criarTabela({
      dados: linhas,
      altura: 'auto',
      compacta: true,
      colunas: [
        { campo: 'nome', titulo: 'Aplicativo' },
        { campo: 'origem', titulo: 'Coleção antiga', classe: 'ctc-mono' },
        { campo: 'antigos', titulo: 'Documentos antigos' },
        { campo: 'naObra', titulo: `Documentos na ${obra.sigla}` },
        {
          campo: 'acoes', titulo: '', ordenavel: false, classe: 'ctc-col--actions',
          render: (_, m) => {
            const botao = criarBotao({ texto: 'Migrar', icone: 'upload', variante: 'primary', tamanho: 'sm' });
            botao.addEventListener('click', async () => {
              const ok = await confirmar({
                titulo: `Migrar ${m.nome} para ${obra.sigla}?`,
                mensagem: `Copia os documentos de "${m.origem}" para a obra ${obra.sigla}. A coleção antiga não é alterada. Documentos que já foram editados na obra depois da cópia não são sobrescritos.`,
                textoConfirmar: 'Migrar',
              });
              if (!ok) return;
              botao.disabled = true;
              try {
                const r = await migrarColecao({
                  origem: m.origem, obra: obra.id, controle: m.controle, comConteudo: Boolean(m.comConteudo),
                  onProgresso: (feitos, total) => { botao.textContent = `${feitos}/${total}…`; },
                });
                toast.sucesso('Migração concluída', `${m.nome}: ${plural(r.copiados, 'copiado', 'copiados')}, ${plural(r.ignorados, 'mantido', 'mantidos')} (já mais novos na obra), de ${r.total}.`);
              } catch (erro) {
                toast.erro('Migração interrompida', erro.message);
              }
              app.navegar('migracao');
            });
            return botao;
          },
        },
      ],
    }).elemento;
  });

  return [
    criarAlerta({
      tipo: 'info',
      titulo: 'Como funciona',
      mensagem: 'Os dados de antes do Portal eram todos da WSF3. Aqui eles são copiados para dentro da obra, aplicativo por aplicativo, conforme cada aplicativo é adaptado. Pode rodar de novo sem duplicar. As coleções antigas ficam intactas como backup até você conferir.',
    }),
    painel.elemento,
  ];
}


/* =============================================================================
   09. MONTAGEM DO APLICATIVO
   ========================================================================== */

function abrirAjuda() {
  criarModal({
    titulo: 'Sobre o Portal KZ',
    destruirAoFechar: true,
    conteudo: [
      h('p', {}, 'Ponto de acesso aos aplicativos da KZ Planejamento (Controle de Efetivo, RDO e outros). Em "Minhas obras" aparecem as obras em que você tem acesso a algum aplicativo; ao abrir a obra, você vê só os aplicativos liberados para você. Os gestores também liberam aqui a equipe e os aplicativos da obra.'),
      criarAlerta({
        tipo: 'info',
        titulo: 'Perfis',
        mensagem: 'Gestor geral: cria obras e nomeia gestores. Gestor da obra: libera a equipe e os aplicativos da obra. Admin: vê, salva e exclui. Editor: vê e salva. Leitor: só vê.',
      }),
      criarAlerta({
        tipo: 'success',
        titulo: 'Segurança',
        mensagem: 'Nos aplicativos que separam os dados por obra, as permissões são conferidas também pela nuvem, não só por esta tela. Os que ainda usam os mesmos dados em todas as obras não têm essa conferência.',
      }),
    ],
    acoes: [{ texto: 'Fechar', variante: 'primary' }],
  }).abrir();
}

function descricaoPerfil() {
  if (perfil.gestorGeral) return 'Gestor geral';
  if (obraAtual && obraAtual.membro.gestor) return `Gestor da obra ${obraAtual.sigla}`;
  return obraAtual ? `Obra ${obraAtual.sigla}` : '';
}

function montarPortal(paginaInicial = 'inicio') {
  limparTela();
  // a pagina pedida vence o #id antigo da URL (o menu sincroniza com o #)
  const estado = window.history.state;
  const mesmoPasso = window.location.hash === `#${paginaInicial}` && estado && estado.obra === (obraAtual ? obraAtual.id : null);
  gravarPasso(paginaInicial, { janela: Boolean(mesmoPasso && passoDeJanela) });
  const obra = obraAtual;
  const gestorObra = ehGestorDaObra(obra);

  const itensObra = obra ? [
    { id: 'controles', texto: 'Aplicativos', icone: 'tabela' },
    gestorObra ? { id: 'equipe', texto: 'Equipe da obra', icone: 'usuario' } : null,
    gestorObra ? { id: 'config-controles', texto: 'Configurar aplicativos', icone: 'configuracao' } : null,
  ].filter(Boolean) : [];

  const secoes = [
    { titulo: 'Início', itens: [{ id: 'inicio', texto: 'Minhas obras', icone: 'painel' }] },
    obra ? { titulo: `Obra ${obra.sigla}`, itens: itensObra } : null,
    perfil.gestorGeral ? {
      titulo: 'Gestão geral',
      itens: [
        { id: 'obras', texto: 'Cadastro de obras', icone: 'configuracao' },
        { id: 'controlador', texto: 'Controlador', icone: 'editar' },
        { id: 'usuarios', texto: 'Usuários', icone: 'usuario' },
        { id: 'migracao', texto: 'Migração de dados', icone: 'upload' },
      ],
    } : null,
  ].filter(Boolean);

  const caminhoObra = obra ? [`Obra ${obra.sigla}`] : [];
  const paginas = {
    inicio: { titulo: 'Minhas obras', caminho: ['Início'], render: paginaInicio },
    controles: {
      titulo: 'Aplicativos', caminho: caminhoObra, render: paginaControles,
      // sem menu, quem nao e gestor volta para as obras por este botao
      acoes: souGestor() ? [] : [{ texto: 'Minhas obras', icone: 'chevron-esquerda', variante: 'outline', classe: 'kz-so-computador', onClick: () => app.navegar('inicio') }],
    },
    equipe: {
      titulo: 'Equipe da obra', caminho: caminhoObra, render: paginaEquipe,
      acoes: gestorObra ? [
        { texto: 'Adicionar pessoa (já tem conta)', icone: 'usuario', variante: 'outline', onClick: () => adicionarPessoa(obra, () => app.navegar('equipe')) },
        { texto: 'Cadastrar pessoa nova', icone: 'mais', variante: 'primary', onClick: () => abrirCadastroPessoa(obra, () => app.navegar('equipe')) },
      ] : [],
    },
    'config-controles': {
      titulo: 'Configurar aplicativos', caminho: caminhoObra, render: paginaConfigControles,
      acoes: gestorObra ? [
        { texto: 'Ativar aplicativos básicos', icone: 'check', variante: 'outline', onClick: () => abrirAtivarBasicos(obra) },
        { texto: 'Cadastrar aplicativo', icone: 'mais', variante: 'primary', onClick: () => abrirControleProprio(obra) },
      ] : [],
    },
    obras: {
      titulo: 'Cadastro de obras', caminho: ['Gestão geral'], render: paginaObras,
      acoes: perfil.gestorGeral ? [{ texto: 'Nova obra', icone: 'mais', variante: 'primary', onClick: abrirNovaObra }] : [],
    },
    controlador: { titulo: 'Controlador', caminho: ['Gestão geral'], render: paginaControlador },
    usuarios: { titulo: 'Usuários', caminho: ['Gestão geral'], render: paginaUsuarios },
    migracao: { titulo: 'Migração de dados', caminho: ['Gestão geral'], render: paginaMigracao },
  };

  // So existem as paginas do menu desta pessoa (digitar #equipe na URL nao abre nada para quem nao pode).
  Object.keys(paginas).forEach((id) => { if (!paginaPermitida(id)) delete paginas[id]; });

  const botaoSessao = criarBotao({
    texto: `${perfil.nome} · ${descricaoPerfil() || 'Usuário'}`,
    icone: 'usuario',
    variante: 'outline',
    titulo: 'Minha conta: nome, senha e sessão',
    onClick: () => abrirPainelSessao({
      perfil,
      descricao: descricaoPerfil(),
      onSair: sairDoPortal,
      onNomeAlterado: () => recarregar(app ? app.paginaAtual() : 'inicio'),
    }),
  });

  app = montarAplicativo({
    marca: { logo: MARCA.logo, titulo: MARCA.titulo, subtitulo: descricaoPerfil() },
    cabecalho: {
      titulo: MARCA.titulo,
      subtitulo: obra ? `${obra.nome} (${obra.sigla})` : '',
      acoes: [
        souGestor() ? { texto: 'Ajuda', icone: 'info', variante: 'outline', onClick: abrirAjuda } : null,
        botaoSessao,
        { texto: 'Sair', icone: 'sair', variante: 'outline', titulo: 'Sair do Portal KZ neste navegador', onClick: sairDoPortal },
      ].filter(Boolean),
    },
    menu: { secoes },
    paginas,
    paginaInicial: paginas[paginaInicial] ? paginaInicial : 'inicio',
  });

  // Trocar de pagina guarda o passo (para o Voltar), abre no topo e acerta a barra de baixo.
  // Mostrar de novo a mesma pagina (ex.: depois de salvar) nao muda nada disso.
  const mostrar = app.navegar;
  app.navegar = (id) => {
    const mudou = Boolean(paginas[id]) && id !== app.paginaAtual();
    if (mudou) gravarPasso(id, { novo: true });
    mostrar(id);
    if (mudou) { window.scrollTo(0, 0); marcarBarra(); atualizarTituloDaAba(); }
  };

  // Quem nao e gestor ve so as obras e os controles: sem o botao "Menu" e sem o painel do menu.
  if (!souGestor()) {
    const botaoMenu = app.elemento.querySelector('.ctc-header__menu-toggle');
    if (botaoMenu) botaoMenu.remove();
    const painelMenu = app.elemento.querySelector('.ctc-sidebar');
    if (painelMenu) painelMenu.remove();
  }

  // Barra inferior (celular e tablet), como num aplicativo: Obras, Aplicativos e Conta.
  const iconeBarra = (svg) => { const s = h('span', { class: 'kz-barra__icone', 'aria-hidden': 'true' }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`; return s; };
  const itensBarra = [
    { id: 'inicio', texto: 'Obras', svg: '<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9.5 21v-6h5v6"/>', onClick: () => app.navegar('inicio') },
    obra ? { id: 'controles', texto: 'Aplicativos', svg: ICONES_APP.padrao, onClick: () => app.navegar('controles') } : null,
    { id: 'conta', texto: 'Conta', svg: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>', onClick: () => botaoSessao.click() },
  ].filter(Boolean);
  const barra = h('nav', { class: 'kz-barra', 'aria-label': 'Navegação' },
    itensBarra.map((it) => h('button', { type: 'button', class: 'kz-barra__item', 'data-pagina': it.id, onClick: () => { it.onClick(); marcarBarra(); } },
      iconeBarra(it.svg), h('span', { class: 'kz-barra__texto' }, it.texto))));
  const marcarBarra = () => barra.querySelectorAll('.kz-barra__item').forEach((b) => {
    const atual = b.dataset.pagina === (app && app.paginaAtual());
    b.classList.toggle('kz-barra__item--ativo', atual);
    if (atual) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  marcarBarra();
  if (ouvinteBarra) window.removeEventListener('hashchange', ouvinteBarra);
  ouvinteBarra = marcarBarra;
  window.addEventListener('hashchange', ouvinteBarra);
  app.elemento.append(barra);
  app.elemento.classList.add('kz-com-barra');
  atualizarTituloDaAba();
}

let ouvinteBarra = null;

/** Gestor geral ou gestor de alguma obra (ve o menu e as paginas de gestao). */
function souGestor() {
  return Boolean(perfil && (perfil.gestorGeral || perfil.obras.some((o) => o.membro && o.membro.gestor)));
}

/* Inicio: carrega o Firebase e acompanha o login. */
(async () => {
  mostrarEspera('Abrindo o Portal…');
  // Demorou demais: mostra "Tentar de novo", mas segue esperando (se a internet voltar, o Portal abre sozinho).
  const demora = setTimeout(() => mostrarFalha(), 20000);
  try {
    await iniciarFirebase(FIREBASE);
    lerIdentidadePortal().then(aplicarMarca).catch(() => { /* sem titulo/logo salvos: fica o atual */ });
  } catch (erro) {
    clearTimeout(demora);
    mostrarFalha();
    return;
  }
  await observarLogin((usuario) => {
    clearTimeout(demora);
    // Saiu ou trocou de conta (aqui ou em outra aba): nada da pessoa anterior fica na tela.
    if (perfil && (!usuario || usuario.uid !== perfil.uid)) { fecharModais(); perfil = null; limparTela(); }
    usuarioAtual = usuario;
    if (!usuario) {
      perfil = null;
      limparTela();
      telaLogin.mostrar();
      return;
    }
    recarregar();
  });
})();

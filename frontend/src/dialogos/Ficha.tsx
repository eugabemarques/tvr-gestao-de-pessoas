/** Ficha do colaborador: dados pessoais, cursos e ASO, embarques, vacinas e fichas internas (Docs Toveri), com anexos por campo. */
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Chip, Dialogo } from "../componentes/Comuns";
import { IcAncora, IcClipe, IcDados, IcFechar, IcLapis, IcLivro, IcLixeira, IcOk, IcPasta, IcPessoa, IcVacina } from "../componentes/Icones";
import { alternarInativo, cursosPreenchidos, formDe, pendenciasColab, removerColab, salvarColab, validarColab, validarCursosFicha, type FormColab } from "../dominio/cadastros";
import { DATA_MAX, diaIso, diaOuNulo, fmt, toDay } from "../dominio/datas";
import { projetosDoSetor } from "../dominio/projetos";
import { extrairDoDocumento, faltamPrincipais, juntarLeituras, leituraDaIA, ROTULO_LIDO, tipoLeitura, type CampoLido, type Leitura } from "../dominio/leitura";
import {
  ACEITOS,
  anosValidade,
  campoObrigatorio,
  campoToveri,
  cursosDo,
  DOCS_TOVERI,
  curCampo,
  docsDo,
  emPreAdmissao,
  erroArq,
  pedeBase,
  pedeDado,
  reqInfo,
  setor,
  setoresComEscala,
  SETORES,
  syncReqCur,
  VACDOC,
  VACS,
  type LinhaCurso,
  type SecaoFicha,
} from "../dominio/documentos";
import {
  apagarCompensacao,
  apagarEmbarque,
  compensacoes,
  corrigirEmbarque,
  erroCompensacao,
  fimCompensacao,
  folgasNaoGozadas,
  registrarCompensacao,
  saldoFolga,
  diasIda,
  diasStandBy,
  idaDasDatas,
  diasVolta,
  erroCorrecao,
  etapas,
  etapasPeriodo,
  nomeBarco,
  periodos,
  pessoa,
  registrarPeriodo,
  situacaoPeriodo,
  SB_MAX,
  TI_PADRAO,
  TV_PADRAO,
  escalaLivre,
  type CorrecaoEmbarque,
  type Periodo,
} from "../dominio/escala";
import { iniciais, porNome, unesc } from "../dominio/texto";
import type { ChaveVacina, Documento, Estado, Pessoa } from "../dominio/tipos";
import { ANOS_NORUEGUES, courseState, isExame, NORUEGUES, somaAnos, stAso } from "../dominio/validade";
import { loja, perfil, T, toast, useEstado } from "../loja";
import { blobDoc, guardar, lerComIA, SessaoExpirada } from "../servidor/api";

type Secao = SecaoFicha | "embarques" | "toveri";

/** Campos validados que ficam na seção Embarques. */
const DA_SECAO_EMBARQUES = new Set(["cida", "cdata", "cdias", "cvolta", "cfi", "cff"]);

interface Ctx {
  docs: Documento[];
  req: string[];
  anexar: (campo: string) => void;
  removerDoc: (campo: string) => void;
  /** Pode tirar este anexo? No perfil Edição, sem exclusão, só os anexados agora (ainda não salvos). */
  podeTirar: (d: Documento) => boolean;
  /** Com a leitura automática desligada, lê o documento já anexado quando a pessoa pedir. */
  ler?: (campo: string) => void;
}

/** Leitura automática dos documentos anexados (preferência de cada navegador; ligada por padrão). */
const CHAVE_LEITURA = "toveri-leitura-auto";
const lerPreferenciaLeitura = (): boolean => {
  try {
    return localStorage.getItem(CHAVE_LEITURA) !== "0";
  } catch {
    return true;
  }
};

/**
 * Clipe de anexo. Sem arquivo, abre a escolha do arquivo. Com arquivo, abre um menu pequeno (sobre a ficha, sem
 * mexer no tamanho da página) com o nome do arquivo e as opções Trocar arquivo, Ler documento e Remover.
 */
function Clip({ ctx, anexo, rotulo, ariaPrefixo = "Anexar documento: " }: { ctx: Ctx; anexo: string; rotulo: string; ariaPrefixo?: string }) {
  const d = ctx.docs.find((x) => x.campo === anexo);
  const req = campoObrigatorio(ctx.req, anexo) && !d;
  const [menu, setMenu] = useState(false);
  const caixa = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // fecha só o menu, não a ficha (sem o preventDefault o Esc também fecharia a janela)
        e.preventDefault();
        e.stopPropagation();
        setMenu(false);
      }
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc, true);
    };
  }, [menu]);
  const acao = (f: () => void) => () => {
    setMenu(false);
    f();
  };
  return (
    <span className="clipw" ref={caixa}>
      <button
        type="button"
        className={"clip" + (d ? " on" : "") + (req ? " req" : "")}
        aria-label={(d ? "Documento anexado: " : ariaPrefixo) + rotulo}
        aria-haspopup={d ? "menu" : undefined}
        aria-expanded={d ? menu : undefined}
        title={d ? "Anexado: " + d.name : "Anexar documento"}
        onClick={(e) => {
          e.preventDefault();
          if (d) setMenu((m) => !m);
          else ctx.anexar(anexo);
        }}
      >
        <IcClipe />
      </button>
      {d && menu ? (
        <span className="clipmenu" role="menu">
          <span className="cmnome" title={d.name}>
            {d.name}
          </span>
          <button type="button" role="menuitem" onClick={acao(() => ctx.anexar(anexo))}>
            Trocar arquivo
          </button>
          {ctx.ler && d.fid && tipoLeitura(anexo) ? (
            <button type="button" role="menuitem" onClick={acao(() => ctx.ler?.(anexo))}>
              Ler documento
            </button>
          ) : null}
          {ctx.podeTirar(d) ? (
            <button type="button" role="menuitem" className="cmtirar" onClick={acao(() => ctx.removerDoc(anexo))}>
              Remover
            </button>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

function RTag({ ctx, anexo }: { ctx: Ctx; anexo: string }) {
  if (!campoObrigatorio(ctx.req, anexo)) return null;
  const ok = ctx.docs.some((x) => x.campo === anexo);
  return <span className={"rtag " + (ok ? "ok" : "pend")}>{ok ? "Documento anexado" : "Documento obrigatório"}</span>;
}

/** Um campo da ficha, com clipe de anexo e situação do documento quando houver. */
function Campo(props: { ctx: Ctx; id?: string; rotulo: string; w2?: boolean; anexo?: string; semDoc?: boolean; aria?: string; children: ReactNode }) {
  const { ctx, id, rotulo, w2, anexo, semDoc, aria, children } = props;
  return (
    <div className={"ff" + (w2 ? " w2" : "")}>
      <label htmlFor={id}>
        {rotulo}
        {anexo && !semDoc ? <RTag ctx={ctx} anexo={anexo} /> : null}
      </label>
      <div className="fin">
        {children}
        {anexo ? <Clip ctx={ctx} anexo={anexo} rotulo={aria || rotulo} /> : null}
      </div>
    </div>
  );
}

function Anexar({ ctx, anexo }: { ctx: Ctx; anexo: string }) {
  const d = ctx.docs.find((x) => x.campo === anexo);
  return (
    <button type="button" className={"fattach" + (d ? " on" : "")} onClick={() => ctx.anexar(anexo)}>
      {d ? d.name : "Clique para anexar o documento"}
    </button>
  );
}

/** Campos da correção de um embarque registrado (datas como na tela Registrar embarque). */
interface FormCorrecao {
  data: string;
  dias: string;
  dobra: string;
  ida: string;
  /** Dias de stand-by entre o translado de ida e o embarque. */
  sb: string;
  volta: string;
  barco: string;
}

const formCorrecao = (x: Periodo): FormCorrecao => {
  const e = etapasPeriodo(x);
  return { data: diaIso(x.ini), dias: String(x.dias), dobra: String(x.dobra || 0), ida: diaIso(e.ida), sb: String(x.sb || 0), volta: diaIso(e.volta), barco: x.boat != null ? String(x.boat) : "" };
};

/**
 * Muda um campo da correção. Ao mudar a data de embarque, os translados acompanham (mesma distância);
 * ao mudar dias a bordo ou dobra, o translado de volta acompanha o novo último dia a bordo.
 */
function mudarCorrecao(c: FormCorrecao, k: keyof FormCorrecao, v: string): FormCorrecao {
  const n = { ...c, [k]: v };
  if (k === "data" && c.data && v) {
    const d = toDay(v) - toDay(c.data);
    if (Number.isFinite(d) && d) {
      if (c.ida) n.ida = diaIso(toDay(c.ida) + d);
      if (c.volta) n.volta = diaIso(toDay(c.volta) + d);
    }
  }
  if ((k === "dias" || k === "dobra") && c.volta) {
    const bordo = (x: FormCorrecao) => (Number(x.dias) || 0) + (Number(x.dobra) || 0);
    const d = bordo(n) - bordo(c);
    if (Number.isFinite(d) && d) n.volta = diaIso(toDay(c.volta) + d);
  }
  return n;
}

/** Leva a linha em edição (ou a confirmação) para a vista e, se pedido, põe o foco num campo. */
const mostrarEdicao = (foco?: string) =>
  setTimeout(() => {
    const l = document.querySelectorAll("#fembs tr.emb-ed");
    l[l.length - 1]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (foco) (document.querySelector(foco) as HTMLElement | null)?.focus({ preventScroll: true });
  }, 0);

function lerCorrecao(c: FormCorrecao): CorrecaoEmbarque {
  const ini = c.data ? toDay(c.data) : NaN,
    dias = Number(c.dias),
    dobra = c.dobra.trim() ? Number(c.dobra) : 0,
    sb = c.sb.trim() ? Number(c.sb) : 0;
  return {
    ini,
    dias,
    dobra,
    boat: c.barco ? +c.barco : null,
    ti: idaDasDatas(ini, c.ida ? toDay(c.ida) : null, sb),
    sb,
    tv: c.volta ? toDay(c.volta) - (ini + dias + dobra - 1) : TV_PADRAO,
  };
}

/**
 * Embarques do colaborador (todos registrados pelo RH; o sistema não prevê embarques). Quem corrige embarques pode corrigir ou apagar os registrados;
 * a correção é gravada na hora e fica na auditoria do servidor com o valor antigo e o novo.
 */
function EmbarquesFicha({ S, p, aoAlterar }: { S: Estado; p: Pessoa | undefined; aoAlterar: () => void }) {
  const [editando, setEditando] = useState<Periodo | null>(null);
  const [fc, setFc] = useState<FormCorrecao | null>(null);
  const [erroC, setErroC] = useState("");
  const [apagando, setApagando] = useState<number | null>(null);
  if (!p) return <p className="empty">Salve o colaborador para ver os embarques.</p>;
  if (p.embark == null) return <p className="empty">Sem escala definida.</p>;
  // só os embarques já iniciados (a partir do translado de ida) e os registrados: sem previsão futura
  const per = periodos(p, S.hist, T).filter((x) => x.src === "Registrado" || etapasPeriodo(x).ida <= T);
  if (!per.length) return <p className="empty">Nenhum embarque iniciado. O primeiro começa em {fmt(etapas(p.embark, (p.dias || 0) + (p.dobra || 0), diasIda(p), diasVolta(p), diasStandBy(p)).ida)} (translado de ida).</p>;
  const livre = escalaLivre(p);
  const admin = perfil.corrigeEmbarques; // lápis, lixeira e Dobra nos embarques da ficha
  const registrados = per.filter((x) => x.src === "Registrado").length;
  const cols = admin ? 7 : 6;

  /** Abre a edição de um embarque; `foco`: campo que recebe o cursor ("#cedobra" no botão Dobra). */
  const abrir = (x: Periodo, foco = "#cedata") => {
    setApagando(null);
    setErroC("");
    setEditando(x);
    setFc(formCorrecao(x));
    mostrarEdicao(foco);
  };
  const fechar = () => {
    setEditando(null);
    setFc(null);
    setErroC("");
  };
  const salvar = () => {
    if (editando == null || !fc) return;
    const c = lerCorrecao(fc);
    const er = erroCorrecao(S, p.id, editando.ini, c);
    if (er) return setErroC(er);
    // embarque lançado pela escala da ficha (ainda não registrado): registra e depois corrige
    loja.mutar((E) => {
      registrarPeriodo(E, p.id, editando);
      return corrigirEmbarque(E, p.id, editando.ini, c);
    });
    fechar();
    aoAlterar();
    toast(c.dobra !== editando.dobra && c.ini === editando.ini && c.dias === editando.dias ? "Dobra registrada." : "Embarque corrigido.");
  };
  const apagar = (ini: number) => {
    const ok = loja.mutar((E) => apagarEmbarque(E, p.id, ini));
    setApagando(null);
    if (!ok) return toast("O colaborador precisa ter ao menos um embarque registrado. Corrija-o em vez de apagar.");
    aoAlterar();
    toast("Embarque apagado.");
  };
  const campo = (k: keyof FormCorrecao, rotulo: string, tipo: "date" | "number") => (
    <div className="ff">
      <label htmlFor={"ce" + k}>{rotulo}</label>
      <div className="fin">
        <input id={"ce" + k} type={tipo} min={tipo === "number" ? 0 : undefined} value={fc ? fc[k] : ""} onChange={(e) => fc && setFc(mudarCorrecao(fc, k, e.target.value))} />
      </div>
    </div>
  );

  return (
    <table>
      <thead>
        <tr>
          <th>Nº</th>
          <th>A bordo</th>
          <th>Dias</th>
          <th>{livre ? "Volta" : "Folga até"}</th>
          <th>Barco</th>
          <th>Situação</th>
          {admin ? <th aria-label="Ações" /> : null}
        </tr>
      </thead>
      <tbody>
        {per.map((x, i) => {
          const e = etapasPeriodo(x),
            s = situacaoPeriodo(x, T),
            reg = x.src === "Registrado",
            ord = i + 1 + "º";
          return (
            <Fragment key={i}>
              <tr className={editando?.ini === x.ini || (apagando === x.ini && reg) ? "emb-ed" : undefined}>
                <td>
                  <b>{ord}</b>
                </td>
                <td>
                  {fmt(x.ini) + " a " + fmt(e.ultimoBordo)}
                  <div className="mute">
                    {(reg ? "Registrado" : "Pela escala") +
                      " · translado " +
                      fmt(e.ida) +
                      (e.volta > e.ultimoBordo ? " e " + fmt(e.volta) : "") +
                      (x.sb ? " · stand-by " + x.sb + (x.sb > 1 ? " dias" : " dia") : "")}
                  </div>
                </td>
                <td>
                  {e.A}
                  {x.dobra ? <div className="mute">{"dobra +" + x.dobra}</div> : null}
                </td>
                <td>{fmt(livre ? e.volta : e.folgaFim)}</td>
                <td>{unesc(nomeBarco(S, x.boat)) || <span className="mute">—</span>}</td>
                <td>
                  {s === "Agendado" ? (
                    <Chip k="warn">Agendado</Chip>
                  ) : s === "Translado" ? (
                    <Chip k="warn">Translado</Chip>
                  ) : s === "Stand-by" ? (
                    <Chip k="warn">Stand-by</Chip>
                  ) : s === "Embarcado" ? (
                    <Chip k="sea">Embarcado</Chip>
                  ) : s === "Folga" ? (
                    <Chip k="ok">Folga</Chip>
                  ) : (
                    <span className="mute">Concluído</span>
                  )}
                </td>
                {admin ? (
                  <td className="emb-acoes">
                    <button type="button" className="ghost emb-dobra" title="Adicionar ou ajustar a dobra deste embarque" aria-label={"Dobra do " + ord + " embarque"} onClick={() => abrir(x, "#cedobra")}>
                      Dobra
                    </button>
                    <button type="button" className="clip" title="Editar embarque" aria-label={"Editar o " + ord + " embarque"} onClick={() => abrir(x)}>
                      <IcLapis />
                    </button>
                    {reg ? (
                      <>
                        <button
                          type="button"
                          className="clip emb-apagar"
                          title={registrados < 2 ? "O colaborador precisa ter ao menos um embarque registrado" : "Apagar embarque"}
                          aria-label={"Apagar o " + ord + " embarque"}
                          disabled={registrados < 2}
                          onClick={() => {
                            fechar();
                            setApagando(x.ini);
                            mostrarEdicao();
                          }}
                        >
                          <IcLixeira />
                        </button>
                      </>
                    ) : null}
                  </td>
                ) : null}
              </tr>
              {admin && reg && apagando === x.ini ? (
                <tr className="emb-ed">
                  <td colSpan={cols}>
                    <div className="emb-conf">
                      <span>{"Apagar o " + ord + " embarque (" + fmt(x.ini) + ")? A escala passa a seguir o embarque registrado mais recente."}</span>
                      <button type="button" className="ghost" onClick={() => setApagando(null)}>
                        Cancelar
                      </button>
                      <button type="button" className="emb-perigo" onClick={() => apagar(x.ini)}>
                        Apagar embarque
                      </button>
                    </div>
                  </td>
                </tr>
              ) : null}
              {admin && editando?.ini === x.ini && fc ? (
                <tr className="emb-ed">
                  <td colSpan={cols}>
                    <h4 className="fh4">{"Editar o " + ord + " embarque"}</h4>
                    <div className="emb-form">
                      {campo("data", "Data de embarque", "date")}
                      {campo("dias", "Dias a bordo", "number")}
                      {campo("dobra", "Dobra (dias)", "number")}
                      {campo("ida", "Translado de ida", "date")}
                      {campo("sb", "Stand-by (dias)", "number")}
                      {campo("volta", "Translado de volta", "date")}
                      <div className="ff">
                        <label htmlFor="cebarco">Barco</label>
                        <div className="fin">
                          <select id="cebarco" value={fc.barco} onChange={(e) => setFc({ ...fc, barco: e.target.value })}>
                            <option value="">Sem barco definido</option>
                            {porNome(S.boats).map((b) => (
                              <option key={b.id} value={b.id}>
                                {unesc(b.name)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                    <p className="mute emb-nota">
                      {"Dobra: dias extras a bordo, somados ao fim do embarque (geram 1 dia de folga cada). Stand-by: dias em terra entre o translado de ida e o embarque (contam como trabalhados, sem folga e fora da dobra). " +
                        (reg ? "" : "Este embarque veio da escala da ficha: ao salvar, ele passa a ser registrado. ") +
                        "A alteração é gravada na hora e fica registrada (quem alterou, quando, antes e depois)."}
                    </p>
                    <div className="emb-conf">
                      <p className="ferr" role="alert">
                        {erroC}
                      </p>
                      <button type="button" className="ghost" onClick={fechar}>
                        Cancelar
                      </button>
                      <button type="button" onClick={salvar}>
                        Salvar
                      </button>
                    </div>
                  </td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * Folga não gozada do colaborador (aba Embarques): de onde veio (embarques registrados durante a folga do anterior),
 * as compensações registradas e o saldo. Quem edita registra a compensação; só Acesso total apaga.
 */
function FolgaNaoGozadaFicha({ S, p }: { S: Estado; p: Pessoa }) {
  const ng = folgasNaoGozadas(p, S.hist),
    cps = compensacoes(S, p.id),
    sd = saldoFolga(S, p);
  // início sugerido: o 1º dia "Aguardando embarque" depois do embarque registrado mais recente e da última compensação
  // (ou hoje, se já passou)
  const ult = (S.hist || []).filter((h) => h.pid === p.id).sort((a, b) => b.ini - a.ini)[0];
  const sugerido = Math.max(
    T,
    ult ? etapas(ult.ini, ult.dias + (ult.dobra || 0), diasIda(ult), diasVolta(ult), diasStandBy(ult)).aguardaDesde : T,
    cps.length ? fimCompensacao(cps[0]) + 1 : T,
  );
  const [ini, setIni] = useState(() => diaIso(sugerido));
  const [dias, setDias] = useState(() => String(Math.max(1, sd.saldo)));
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState("");
  const [apagando, setApagando] = useState<number | null>(null);
  const plural = (n: number) => n + (n === 1 ? " dia" : " dias");

  const registrar = () => {
    const d = ini ? toDay(ini) : NaN,
      n = Number(dias);
    const er = erroCompensacao(S, p, d, n);
    if (er) return setErro(er);
    const o = obs.trim();
    loja.mutar((E) => registrarCompensacao(E, { pid: p.id, ini: d, dias: n, ...(o ? { obs: o } : {}) }));
    setErro("");
    setObs("");
    setDias(String(Math.max(1, sd.saldo - n)));
    toast("Folga compensatória registrada: " + fmt(d) + " a " + fmt(d + n - 1) + ".");
  };
  const apagar = (c: number) => {
    loja.mutar((E) => apagarCompensacao(E, p.id, c));
    setApagando(null);
    toast("Compensação apagada.");
  };

  return (
    <div className="fng" id="fng">
      <h4 className="fh4">Folga não gozada</h4>
      {!ng.length && !cps.length ? (
        <p className="mute emb-nota">Sem folga não gozada. Ela aparece aqui quando um embarque é registrado durante a folga do anterior (convocação antecipada).</p>
      ) : (
        <>
          <div className="fng-saldo">
            <Chip k="warn">{"Não gozada: " + plural(sd.naoGozados)}</Chip>
            <Chip k="ok">{"Compensada: " + plural(sd.compensados)}</Chip>
            <Chip k={sd.saldo > 0 ? "bad" : "sea"}>{"Saldo a compensar: " + plural(sd.saldo)}</Chip>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Origem</th>
                  <th>Período</th>
                  <th>Dias</th>
                  {perfil.admin ? <th aria-label="Ações" /> : null}
                </tr>
              </thead>
              <tbody>
                {ng.map((x) => (
                  <tr key={"n" + x.convocacao}>
                    <td>
                      {"Folga do embarque de " + fmt(x.embarque)}
                      <div className="mute">{"interrompida pelo translado de ida de " + fmt(x.ida) + " (embarque de " + fmt(x.convocacao) + ")"}</div>
                    </td>
                    <td>{fmt(x.ida) + " a " + fmt(x.folgaFim)}</td>
                    <td>
                      <b>{"+" + x.dias}</b>
                    </td>
                    {perfil.admin ? <td /> : null}
                  </tr>
                ))}
                {cps.map((c) => {
                  const fim = fimCompensacao(c);
                  return (
                    <Fragment key={"c" + c.ini}>
                      <tr className={apagando === c.ini ? "emb-ed" : undefined}>
                        <td>
                          {"Folga compensatória"}
                          <div className="mute">{(T > fim ? "concluída" : T >= c.ini ? "em andamento" : "agendada") + (c.obs ? " · " + unesc(c.obs) : "")}</div>
                        </td>
                        <td>{fmt(c.ini) + " a " + fmt(fim)}</td>
                        <td>
                          <b>{"−" + c.dias}</b>
                        </td>
                        {perfil.admin ? (
                          <td className="emb-acoes">
                            <button type="button" className="clip" title="Apagar compensação" aria-label={"Apagar a compensação de " + fmt(c.ini)} onClick={() => setApagando(c.ini)}>
                              <IcLixeira />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                      {perfil.admin && apagando === c.ini ? (
                        <tr className="emb-ed">
                          <td colSpan={4}>
                            <div className="emb-conf">
                              <span>{"Apagar a compensação de " + fmt(c.ini) + " a " + fmt(fim) + "? Os " + plural(c.dias) + " voltam para o saldo."}</span>
                              <button type="button" className="ghost" onClick={() => setApagando(null)}>
                                Cancelar
                              </button>
                              <button type="button" className="emb-perigo" onClick={() => apagar(c.ini)}>
                                Apagar compensação
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {sd.saldo > 0 ? (
        <>
          <h4 className="fh4">Registrar compensação</h4>
          <div className="emb-form">
            <div className="ff">
              <label htmlFor="fngini">Início</label>
              <div className="fin">
                <input id="fngini" type="date" max={DATA_MAX} value={ini} onChange={(e) => setIni(e.target.value)} />
              </div>
            </div>
            <div className="ff">
              <label htmlFor="fngdias">Dias</label>
              <div className="fin">
                <input id="fngdias" type="number" min="1" max={sd.saldo} value={dias} onChange={(e) => setDias(e.target.value)} />
              </div>
            </div>
            <div className="ff">
              <label htmlFor="fngobs">Observação</label>
              <div className="fin">
                <input id="fngobs" maxLength={200} value={obs} placeholder="Opcional" onChange={(e) => setObs(e.target.value)} />
              </div>
            </div>
          </div>
          <p className="mute emb-nota">
            A compensação começa depois da folga, quando o colaborador está aguardando embarque, e não pode cobrir um embarque registrado (com o translado de ida). Nesses dias ele aparece como Folga compensatória. Só quem tem Acesso total apaga uma compensação.
          </p>
          <div className="emb-conf">
            <p className="ferr" role="alert">
              {erro}
            </p>
            <button type="button" id="fngsalvar" onClick={registrar}>
              Registrar compensação
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function CorpoFicha({ cedit, aoFechar }: { cedit: number | null; aoFechar: () => void }) {
  const S = useEstado();
  const [inicial] = useState(() => {
    const p = cedit ? pessoa(S, cedit) : undefined;
    const docs = p && p.docs ? [...p.docs] : [];
    const ccur: LinhaCurso[] = p
      ? S.courses
          .filter((c) => c.pid == p.id)
          .sort((a, b) => +isExame(b) - +isExame(a) || a.valid - b.valid)
          .map((c) => ({ name: c.name, valid: c.valid, exame: c.exame ?? null }))
      : [];
    const f = formDe(S, p);
    return { f, docs, ccur: syncReqCur(ccur, f.setor, docs, emPreAdmissao(p)) };
  });
  const [f, setF] = useState<FormColab>(inicial.f);
  const [docs, setDocs] = useState<Documento[]>(inicial.docs);
  const [ccur, setCcur] = useState<LinhaCurso[]>(inicial.ccur);
  const [sec, setSec] = useState<Secao>("dados");
  const [erro, setErro] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [leituraAuto, setLeituraAuto] = useState(lerPreferenciaLeitura);
  // valores atuais para a leitura do documento, que termina depois de alguns segundos
  const atual = useRef({ f, ccur });
  atual.current = { f, ccur };
  const anx = useRef<string | null>(null);
  const inputAnexo = useRef<HTMLInputElement>(null);
  const corpo = useRef<HTMLDivElement>(null);

  const p = cedit ? pessoa(S, cedit) : undefined;
  const st = setor(f.setor);
  // pré-admissão: o ASO (e o que mais for "somente após admissão") não é cobrado
  const pre = f.pre && !f.adm;
  const I = reqInfo(f.setor, docs, pre);

  const focar = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);
  const irPara = (k: Secao) => {
    setSec(k);
    if (corpo.current) corpo.current.scrollTop = 0;
  };
  const set = <K extends keyof FormColab>(k: K, v: FormColab[K]) => setF((x) => ({ ...x, [k]: v }));
  /** Depois de corrigir ou apagar um embarque, os campos da escala passam a mostrar o embarque registrado mais recente. */
  const recarregarEscala = () => {
    const E = loja.obter();
    const np = cedit ? pessoa(E, cedit) : undefined;
    if (!np) return;
    const g = formDe(E, np);
    setF((x) => ({ ...x, data: g.data, dias: g.dias, ida: g.ida, volta: g.volta, barco: g.barco }));
  };
  const txt = (k: keyof Omit<FormColab, "vac">) => ({
    value: f[k] as string,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  });

  const ctx: Ctx = {
    docs,
    req: I.list,
    anexar: (campo) => {
      anx.current = campo;
      inputAnexo.current?.click();
    },
    removerDoc: (campo) => setDocs((d) => d.filter((x) => x.campo !== campo)),
    podeTirar: (d) => perfil.admin || !(p?.docs || []).some((x) => (d.fid ? x.fid === d.fid : x.name === d.name && x.campo === d.campo)),
    ler: leituraAuto ? undefined : (campo) => void lerAnexado(campo),
  };

  const mudarLeituraAuto = (v: boolean) => {
    setLeituraAuto(v);
    try {
      localStorage.setItem(CHAVE_LEITURA, v ? "1" : "0");
    } catch {
      /* sem armazenamento local: vale só nesta tela */
    }
  };

  /** Lê, sob demanda, um documento que já está anexado (baixa o arquivo guardado no servidor). */
  const lerAnexado = async (campo: string) => {
    const d = docs.find((x) => x.campo === campo);
    const b = d ? await blobDoc(d) : null;
    if (!d || !b) {
      toast("Não foi possível abrir o documento para leitura.");
      return;
    }
    await lerDocumento(campo, new File([b], d.name, { type: b.type }));
  };

  const aoAnexar = async (fl: File | undefined) => {
    if (!fl) return;
    const campo = anx.current as string;
    let doc: Documento;
    try {
      doc = await guardar(fl);
    } catch (e) {
      setErro(erroArq(fl.name, e));
      return;
    }
    setDocs((d) => d.filter((x) => x.campo !== campo).concat([{ campo, ...doc }]));
    if (leituraAuto && tipoLeitura(campo)) void lerDocumento(campo, fl);
  };

  /** Lê o documento anexado e preenche os campos que estão vazios (nunca troca o que já foi digitado). */
  const lerDocumento = async (campo: string, fl: File) => {
    toast("Lendo o documento… Pode levar alguns segundos.");
    let r: Leitura | null = null;
    // 1º: leitura com IA no servidor (entende qualquer modelo de documento). Sem IA configurada ou com
    // falha, segue para o leitor do navegador.
    try {
      const ia = await lerComIA(campo, fl);
      if (ia) r = leituraDaIA(campo, ia);
    } catch (e) {
      if (e instanceof SessaoExpirada) return;
      console.warn("Leitura com IA", e);
    }
    if (!r) try {
      const { lerTexto } = await import("../servidor/ocr");
      const texto = await lerTexto(fl);
      r = extrairDoDocumento(campo, texto);
      if (faltamPrincipais(campo, r)) {
        // 2ª tentativa: imagem do PDF e versão ampliada em tons de cinza (letras pequenas, como as da
        // CNH). O que ela achar vale mais que a 1ª leitura.
        toast("Lendo o documento com mais detalhe… Pode levar alguns segundos.");
        r = juntarLeituras(r, extrairDoDocumento(campo, await lerTexto(fl, true)));
      }
    } catch (e) {
      console.warn("Leitura do documento", e);
      toast("Não foi possível ler o documento automaticamente. Preencha os campos à mão.");
      return;
    }
    if (!r) return;
    const { f: fa, ccur: ca } = atual.current;
    // compara sem acento, pontuação nem maiúsculas ("João" = "JOAO", "123.456" = "123456")
    const so = (s: string) =>
      s
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^\dA-Za-z]/g, "")
        .toUpperCase();
    const preenchidos: string[] = [];
    const avisos = [...r.avisos];
    const novos: Partial<FormColab> = {};
    for (const [k, v] of Object.entries(r.valores) as [CampoLido, string][]) {
      const atualV = (fa[k] || "").trim();
      if (!atualV) {
        novos[k] = v;
        preenchidos.push(k);
      } else if (so(atualV) !== so(v)) avisos.push("O " + ROTULO_LIDO[k] + " do documento (" + v + ") é diferente do digitado. Confira.");
    }
    if (preenchidos.length) setF((x) => ({ ...x, ...novos }));
    const iCurso = ca.findIndex((x) => x.name && curCampo(x.name) === campo);
    const anosC = iCurso >= 0 ? anosValidade(ca[iCurso].name, fa.setor) : null;
    if (r.exame && anosC != null) {
      // validade fixa (Norueguês, NRs, ASO da Manutenção...): a data de realização calcula a validade.
      const ex = toDay(r.exame),
        calc = somaAnos(ex, anosC),
        atualC = ca[iCurso];
      if (atualC.exame == null) {
        setCcur((c) => c.map((x, j) => (j === iCurso ? { ...x, exame: ex, valid: x.valid ?? calc } : x)));
        preenchidos.push("exame");
        if (atualC.valid == null) preenchidos.push("validade");
        else if (atualC.valid !== calc) avisos.push("A validade informada é diferente da calculada pela data do documento (" + fmt(calc) + "). Confira.");
      } else if (atualC.exame !== ex) avisos.push("A data de realização no documento (" + fmt(ex) + ") é diferente da informada. Confira.");
      if (r.validade && toDay(r.validade) !== calc) avisos.push("O certificado traz a validade " + fmt(toDay(r.validade)) + ", diferente da calculada (" + fmt(calc) + "). Confira.");
    } else if (r.validade) {
      const i = iCurso;
      const dia = toDay(r.validade);
      if (i >= 0 && ca[i].valid == null) {
        setCcur((c) => c.map((x, j) => (j === i ? { ...x, valid: dia } : x)));
        preenchidos.push("validade");
      } else if (i >= 0 && ca[i].valid !== dia) avisos.push("A validade do documento (" + fmt(dia) + ") é diferente da informada. Confira.");
    }
    const msg = preenchidos.length
      ? "Lido do documento: " + preenchidos.map((k) => ROTULO_LIDO[k as CampoLido | "validade" | "exame"]).join(", ") + ". Confira antes de salvar."
      : avisos.length
        ? ""
        : "Não encontrei no documento nenhum dado para preencher (ou os campos já estavam preenchidos). Preencha à mão.";
    toast([msg, ...avisos].filter(Boolean).join(" "));
  };

  const aoOutros = async (fs: File[]) => {
    for (const fl of fs) {
      try {
        const doc = await guardar(fl);
        setDocs((d) => d.concat([doc]));
      } catch (e) {
        setErro(erroArq(fl.name, e));
      }
    }
  };

  const mudarSetor = (v: string) => {
    if (sec === "vacinas" && !pedeBase(v, VACDOC)) setSec("dados");
    // projeto de outro setor não vale mais
    setF((x) => ({ ...x, setor: v, proj: x.proj && projetosDoSetor(S, v, p?.proj).some((pj) => String(pj.id) === x.proj) ? x.proj : "" }));
    setCcur((c) => syncReqCur(c, v, docs, pre));
  };
  /** Data de admissão e pré-admissão: uma exclui a outra; a linha do ASO entra ou sai dos cursos obrigatórios. */
  const mudarAdmissao = (adm: string, marcarPre: boolean) => {
    const novoPre = marcarPre && !adm;
    setF((x) => ({ ...x, adm, pre: novoPre }));
    setCcur((c) => syncReqCur(c, f.setor, docs, novoPre));
  };

  /* cursos da ficha */
  const addCurso = (k: "a" | "n" | "c") => {
    if (k === "a") {
      if (ccur.some((x) => /^ASO/i.test(x.name))) {
        toast("Este colaborador já tem ASO. Atualize a validade dele.");
        return;
      }
      // o ASO entra no topo da lista
      setCcur((c) => [{ name: "ASO", valid: null }, ...c]);
      focar("fcv0");
    } else if (k === "n") {
      if (ccur.some((x) => x.name === NORUEGUES)) {
        toast("Este colaborador já tem o Norueguês. Atualize a data do exame.");
        return;
      }
      setCcur((c) => c.concat([{ name: NORUEGUES, valid: null, exame: null }]));
      focar("fcx" + ccur.length);
    } else {
      const lista = cursosDo(f.setor);
      if (lista.every((x) => ccur.some((y) => y.name === x[0])) && !ccur.some((x) => !x.name)) {
        toast("Todos os cursos da lista já foram adicionados.");
        return;
      }
      setCcur((c) => c.concat([{ name: "", valid: null }]));
      focar("fcn" + ccur.length);
    }
  };
  const remCurso = (i: number) => {
    const x = ccur[i];
    if (x.name) {
      const cp = curCampo(x.name);
      setDocs((d) => d.filter((y) => y.campo !== cp));
    }
    setCcur((c) => c.filter((_, j) => j !== i));
  };
  const nomeCurso = (i: number, nw: string) => {
    const old = ccur[i].name;
    if (old) {
      const oc = curCampo(old),
        nc = nw ? curCampo(nw) : null;
      setDocs((d) => (nc ? d.map((x) => (x.campo === oc ? { ...x, campo: nc } : x)) : d.filter((x) => x.campo !== oc)));
    }
    setCcur((c) => c.map((r, j) => (j === i ? { ...r, name: nw } : r)));
  };
  const validadeCurso = (i: number, v: string) => setCcur((c) => c.map((r, j) => (j === i ? { ...r, valid: diaOuNulo(v) } : r)));
  /** Cursos/exames com validade fixa (Norueguês e os da Manutenção Offshore): a data do curso ou exame preenche a validade, que continua editável. */
  const exameCurso = (i: number, v: string) =>
    setCcur((c) =>
      c.map((r, j) => {
        if (j !== i) return r;
        const ex = diaOuNulo(v),
          anos = anosValidade(r.name, f.setor);
        return { ...r, exame: ex, valid: ex != null && anos != null ? somaAnos(ex, anos) : r.valid };
      }),
    );

  const salvar = () => {
    const bad = validarColab(f, !cedit);
    if (bad) {
      setErro(bad.msg);
      irPara(DA_SECAO_EMBARQUES.has(bad.campo) ? "embarques" : "dados");
      focar(bad.campo);
      return;
    }
    const cursos = cursosPreenchidos(ccur);
    const bc = validarCursosFicha(cursos);
    if (bc) {
      irPara("cursos");
      setErro(bc.msg);
      focar("fcv" + ccur.indexOf(cursos[bc.i]));
      return;
    }
    setErro("");
    const novo = !cedit;
    loja.mutar((E) => salvarColab(E, cedit, f, docs, cursos));
    aoFechar();
    const falta = pendenciasColab(f);
    toast(
      (novo ? "Colaborador adicionado." : "Colaborador atualizado.") +
        (falta.length ? " Cadastro incompleto, falta: " + falta.join(", ") + "." : ""),
    );
  };
  const remover = () => {
    if (!confirmar) {
      setConfirmar(true);
      return;
    }
    if (cedit) loja.mutar((E) => removerColab(E, cedit));
    aoFechar();
    toast("Colaborador removido.");
  };
  // Inativo: do quadro, mas fora de projeto embarcado; os cursos saem do Painel e continuam em Cursos.
  const inativo = !!(cedit && S.people.find((p) => p.id === cedit)?.inativo);
  const alternar = () => {
    if (!cedit) return;
    const r = loja.mutar((E) => alternarInativo(E, cedit));
    if (r) toast(unesc(r.name) + (r.inativo ? " inativado. Os cursos continuam em Cursos, sem cobrança no Painel." : " reativado."));
  };

  const ini = iniciais(f.nome);
  const nb = (k: SecaoFicha) => {
    const n = I.sec[k] || 0;
    return (
      <span className="nb" hidden={!n} title={n + (n > 1 ? " documentos obrigatórios pendentes" : " documento obrigatório pendente")}>
        {n}
      </span>
    );
  };
  const navBtn = (k: Secao, icone: ReactNode, rotulo: string) => (
    <button type="button" aria-current={sec === k ? "true" : undefined} onClick={() => irPara(k)}>
      {icone}
      {rotulo}
      {k !== "embarques" && k !== "toveri" ? nb(k) : null}
    </button>
  );
  const outros = docs.map((d, i) => ({ d, i })).filter((x) => !x.d.campo);

  return (
    <div className="fwrap">
      <aside className="fside">
        <div className="favatar" id="cav" aria-hidden="true">
          {ini || <IcPessoa />}
        </div>
        <h2 id="t-cd">{f.nome.trim() || "Novo colaborador"}</h2>
        <p className="mute fsub" id="cavsub">
          {[st?.nome, f.cargo.trim()].filter(Boolean).join(" · ") || (cedit ? "" : "Novo cadastro")}
        </p>
        {inativo ? <Chip k="off">Inativo</Chip> : null}
        <nav className="fnav" aria-label="Seções da ficha">
          {navBtn("dados", <IcDados />, "Dados pessoais")}
          {navBtn("cursos", <IcLivro />, "Cursos")}
          {navBtn("embarques", <IcAncora />, "Embarques")}
          {/* setores sem vacinas (Geólogos de Poço) não mostram a seção */}
          {pedeBase(f.setor, VACDOC) ? navBtn("vacinas", <IcVacina />, "Vacinas") : null}
          {st?.toveri ? navBtn("toveri", <IcPasta />, "Docs Toveri") : null}
        </nav>
        <label className="fleitura" title="Ligada: ao anexar RG, CNH, comprovante, certificado etc., o sistema lê o documento e preenche os campos vazios. Desligada: use “Ler documento” ao lado do anexo quando quiser.">
          <input type="checkbox" checked={leituraAuto} onChange={(e) => mudarLeituraAuto(e.target.checked)} />
          <span>Leitura automática de documentos</span>
        </label>
        <div className="facoes" hidden={!cedit}>
          <button
            className="ghost"
            id="cinativo"
            type="button"
            title={inativo ? "Reativar: os cursos voltam a ser cobrados no Painel" : "Inativar: fora dos projetos embarcados; os cursos deixam de ser cobrados no Painel e continuam em Cursos"}
            onClick={alternar}
          >
            {inativo ? "Reativar" : "Inativar"}
          </button>
          <button className="ghost" id="cremover" type="button" hidden={!perfil.admin} onClick={remover}>
            {confirmar ? "Confirmar remoção" : "Remover colaborador"}
          </button>
        </div>
      </aside>
      <div className="fmain">
        <div className="fbody" id="fbody" ref={corpo}>
          <section hidden={sec !== "dados"}>
            <h3 className="fh">Dados pessoais</h3>
            <p className="mute fintro">
              Use o clipe ao lado de cada campo para anexar o documento, que vai direto para a pasta do colaborador. Ao escolher o setor, os documentos obrigatórios ficam marcados nos próprios campos.
            </p>
            <div className="fgrid">
              {/* o documento de identidade (RG, CPF ou CNH) é anexado só pelo clipe do Nome e vale para RG e CPF */}
              <Campo ctx={ctx} id="cnome" rotulo="Nome completo" w2 anexo="RG / CPF / CNH" aria="RG, CPF ou CNH">
                <input id="cnome" type="text" autoComplete="off" {...txt("nome")} />
              </Campo>
              <Campo ctx={ctx} id="crg" rotulo="RG">
                <input id="crg" type="text" autoComplete="off" {...txt("rg")} />
              </Campo>
              <Campo ctx={ctx} id="ccpf" rotulo="CPF">
                <input id="ccpf" type="text" autoComplete="off" inputMode="numeric" {...txt("cpf")} />
              </Campo>
              <Campo ctx={ctx} id="cpis" rotulo="Nº PIS (opcional)" anexo="Nº do PIS">
                <input id="cpis" type="text" autoComplete="off" inputMode="numeric" {...txt("pis")} />
              </Campo>
              <Campo ctx={ctx} id="cpass" rotulo="Nº Passaporte (opcional)" anexo="Passaporte (se tiver)">
                <input id="cpass" type="text" autoComplete="off" {...txt("pass")} />
              </Campo>
              <Campo ctx={ctx} id="cmae" rotulo="Nome da mãe" w2>
                <input id="cmae" type="text" autoComplete="off" {...txt("mae")} />
              </Campo>
              <Campo ctx={ctx} id="cpai" rotulo="Nome do pai (opcional)" w2>
                <input id="cpai" type="text" autoComplete="off" {...txt("pai")} />
              </Campo>
              <Campo ctx={ctx} id="cemail" rotulo="E-mail (opcional)" w2>
                <input id="cemail" type="email" autoComplete="off" {...txt("email")} />
              </Campo>
              <Campo ctx={ctx} id="ccel" rotulo="Celular">
                <input id="ccel" type="tel" autoComplete="off" {...txt("cel")} />
              </Campo>
              <Campo ctx={ctx} id="ccel2" rotulo="Celular 2 (opcional)">
                <input id="ccel2" type="tel" autoComplete="off" {...txt("cel2")} />
              </Campo>
              <Campo ctx={ctx} id="ccargo" rotulo="Cargo">
                <input id="ccargo" type="text" autoComplete="off" {...txt("cargo")} />
              </Campo>
              <Campo ctx={ctx} id="cemerg" rotulo={"Contato de emergência (nome e telefone)" + (pedeDado(f.setor, "emerg") ? "" : " (opcional)")}>
                <input id="cemerg" type="text" autoComplete="off" {...txt("emerg")} />
              </Campo>
              {/* endereço e comprovante de residência: ocultos nos setores que não pedem (QC e HSE) */}
              {pedeBase(f.setor, "Comprovante de Residência") ? (
                <>
                  <Campo ctx={ctx} id="crua" rotulo="Rua" w2 anexo="Comprovante de Residência">
                    <input id="crua" type="text" autoComplete="off" {...txt("rua")} />
                  </Campo>
                  <Campo ctx={ctx} id="cnum" rotulo="Número">
                    <input id="cnum" type="text" autoComplete="off" {...txt("num")} />
                  </Campo>
                  <Campo ctx={ctx} id="cbairro" rotulo="Bairro">
                    <input id="cbairro" type="text" autoComplete="off" {...txt("bairro")} />
                  </Campo>
                  <Campo ctx={ctx} id="ccidade" rotulo="Cidade">
                    <input id="ccidade" type="text" autoComplete="off" {...txt("cidade")} />
                  </Campo>
                  <Campo ctx={ctx} id="ccep" rotulo="CEP">
                    <input id="ccep" type="text" autoComplete="off" inputMode="numeric" {...txt("cep")} />
                  </Campo>
                </>
              ) : null}
              <Campo ctx={ctx} id="csetor" rotulo="Setor">
                <select id="csetor" value={f.setor} onChange={(e) => mudarSetor(e.target.value)}>
                  <option value="">Escolha</option>
                  {Object.entries(SETORES).map(([k, s]) => (
                    <option key={k} value={k}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo ctx={ctx} id="cproj" rotulo="Projeto">
                <select id="cproj" value={f.proj || ""} disabled={!f.setor} onChange={(e) => set("proj", e.target.value)}>
                  <option value="">{!f.setor ? "Escolha o setor primeiro" : projetosDoSetor(S, f.setor, p?.proj).length ? "Sem projeto" : "Nenhum projeto ativo no setor"}</option>
                  {projetosDoSetor(S, f.setor, p?.proj).map((pj) => (
                    <option key={pj.id} value={String(pj.id)}>
                      {unesc(pj.name) + (pj.enc ? " (encerrado)" : "")}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo ctx={ctx} id="cadm" rotulo="Data de admissão">
                <input id="cadm" type="date" max={DATA_MAX} value={f.adm} onChange={(e) => mudarAdmissao(e.target.value, false)} />
              </Campo>
              <div className="ff">
                <label htmlFor="cpre">Pré-admissão</label>
                <label className="fleitura fpre" title="Cadastrado, mas ainda não contratado. O ASO só passa a ser cobrado quando a data de admissão for informada.">
                  <input id="cpre" type="checkbox" checked={pre} onChange={(e) => mudarAdmissao(e.target.checked ? "" : f.adm, e.target.checked)} />
                  <span>Em pré-admissão (ainda não contratado; o ASO não é cobrado)</span>
                </label>
              </div>
            </div>
            <h4 className="fh4">Documentos</h4>
            <div className="fgrid">
              <Campo ctx={ctx} rotulo="Certidão de nascimento ou casamento" w2 anexo="Certidão de Nascimento / Certidão de casamento">
                <Anexar ctx={ctx} anexo="Certidão de Nascimento / Certidão de casamento" />
              </Campo>
              {pedeBase(f.setor, "Título de Eleitor") ? (
                <Campo ctx={ctx} id="ctit" rotulo="Nº do título de eleitor" anexo="Título de Eleitor">
                  <input id="ctit" type="text" autoComplete="off" {...txt("tit")} />
                </Campo>
              ) : null}
              {pedeBase(f.setor, "CTPS física (e CTPS digital)") ? (
                <Campo ctx={ctx} id="cctps" rotulo="Nº da CTPS (física ou digital)" anexo="CTPS física (e CTPS digital)">
                  <input id="cctps" type="text" autoComplete="off" {...txt("ctps")} />
                </Campo>
              ) : null}
              <Campo ctx={ctx} id="cescol" rotulo="Escolaridade" w2 anexo="Comprovante de Escolaridade">
                <select id="cescol" {...txt("escol")}>
                  <option value="">Escolha</option>
                  <option>Ensino fundamental</option>
                  <option>Ensino médio</option>
                  <option>Ensino técnico</option>
                  <option>Ensino superior</option>
                  <option>Pós-graduação</option>
                </select>
              </Campo>
            </div>
            <div className="fgrid" id="cdamb" hidden={!docsDo(f.setor).includes("Work Citation")}>
              {docsDo(f.setor).includes("CTF Ibama (atualizado)") ? (
                <Campo ctx={ctx} id="cctf" rotulo="Nº do CTF Ibama (atualizado)" anexo="CTF Ibama (atualizado)">
                  <input id="cctf" type="text" autoComplete="off" {...txt("ctf")} />
                </Campo>
              ) : null}
              <Campo ctx={ctx} rotulo="Work Citation" anexo="Work Citation">
                <Anexar ctx={ctx} anexo="Work Citation" />
              </Campo>
            </div>
            <label className="fother">
              Outros documentos (PDF ou imagem, até 20 MB cada)
              <input
                type="file"
                id="cdocs"
                multiple
                accept={ACEITOS}
                onChange={(e) => {
                  const fs = Array.from(e.target.files || []);
                  e.target.value = "";
                  void aoOutros(fs);
                }}
              />
            </label>
            <div id="clistdocs" className="mute" style={{ marginBottom: 12 }}>
              {outros.map(({ d, i }, j) => (
                <span key={i}>
                  {j ? <br /> : null}
                  {d.name + " (" + Math.max(1, Math.round((d.size || 0) / 1024)) + " KB) "}
                  {ctx.podeTirar(d) ? (
                    <button className="ghost" type="button" onClick={() => setDocs((x) => x.filter((_, k) => k !== i))}>
                      Remover
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          </section>

          <section hidden={sec !== "cursos"}>
            <h3 className="fh">Cursos e exames</h3>
            <p className="mute fintro">
              Adicione os cursos e os exames (ASO e Norueguês), informe a validade e anexe o certificado pelo clipe. No Norueguês, informe a data do exame: a validade é calculada sozinha ({ANOS_NORUEGUES} anos depois). Nos cursos com validade fixa do setor (como os da Manutenção Offshore), informe a data do curso e a validade também é calculada. Os arquivos vão para a pasta do colaborador ao salvar.
            </p>
            <div id="fcursos">
              <div className="row fcacts">
                <button type="button" onClick={() => addCurso("c")}>
                  Adicionar curso
                </button>
                <button type="button" className="ghost" onClick={() => addCurso("a")}>
                  Adicionar ASO
                </button>
                <button type="button" className="ghost" hidden={ccur.some((x) => x.name === NORUEGUES)} onClick={() => addCurso("n")}>
                  Adicionar Norueguês
                </button>
              </div>
              {ccur.length ? (
                ccur.map((r, i) => {
                  const aso = /^ASO/i.test(r.name),
                    nor = r.name === NORUEGUES,
                    anos = r.name ? anosValidade(r.name, f.setor) : null,
                    s = r.valid == null ? null : aso || nor ? stAso({ valid: r.valid }, T) : courseState({ valid: r.valid }, T),
                    cp = r.name ? curCampo(r.name) : "";
                  const opts: [string, string][] = cursosDo(f.setor).slice();
                  if (r.name && !opts.some((x) => x[0] === r.name)) opts.push([r.name, r.name + " (nome antigo)"]);
                  return (
                    <div className={"crow" + (r.req || r.opc ? " req" : "") + (anos != null ? " exa" : "")} key={i}>
                      <div className="ff">
                        <label htmlFor={"fcn" + i}>{r.req ? (aso || nor ? "Exame obrigatório do setor" : "Curso obrigatório do setor") : r.opc ? "Curso opcional do setor" : aso || nor ? "Exame" : "Curso"}</label>
                        <div className="fin">
                          {r.req || r.opc || nor ? (
                            <input id={"fcn" + i} value={r.name} title={r.name} readOnly />
                          ) : aso ? (
                            <input id={"fcn" + i} value="ASO" readOnly />
                          ) : (
                            <select id={"fcn" + i} value={r.name} onChange={(e) => nomeCurso(i, e.target.value)}>
                              <option value="">Escolha o curso</option>
                              {opts.map((x) => (
                                <option key={x[0]} value={x[0]} disabled={x[0] !== r.name && ccur.some((y) => y.name === x[0])}>
                                  {x[1]}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                      {anos != null ? (
                        <div className="ff">
                          <label htmlFor={"fcx" + i} title={"Validade de " + anos + (anos > 1 ? " anos" : " ano") + " a partir desta data"}>
                            {aso || nor ? "Data do exame" : "Data do curso"}
                          </label>
                          <div className="fin">
                            <input type="date" max={DATA_MAX} id={"fcx" + i} value={r.exame == null ? "" : diaIso(r.exame)} onChange={(e) => exameCurso(i, e.target.value)} />
                          </div>
                        </div>
                      ) : null}
                      <div className="ff">
                        <label htmlFor={"fcv" + i}>
                          Validade
                        </label>
                        <div className="fin">
                          <input
                            type="date" max={DATA_MAX}
                            id={"fcv" + i}
                            value={diaIso(r.valid)}
                            onChange={(e) => validadeCurso(i, e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="cst">{s ? <Chip k={s.k}>{s.t}</Chip> : r.req ? <Chip k="warn">Pendente</Chip> : <span className="mute">{r.opc ? "Opcional" : "Sem validade"}</span>}</div>
                      <div className="cact">
                        {cp ? <Clip ctx={ctx} anexo={cp} rotulo={r.name} ariaPrefixo="Anexar certificado: " /> : null}
                        {/* perfil Edição, sem exclusão: só tira linhas novas (curso ainda não salvo) */}
                        {r.req || r.opc || (!perfil.admin && p && S.courses.some((k) => k.pid == p.id && k.name === r.name)) ? null : (
                          <button type="button" className="ghost" onClick={() => remCurso(i)}>
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="empty">Nenhum curso cadastrado. Use os botões acima para adicionar e depois anexe o certificado pelo clipe.</p>
              )}
            </div>
          </section>

          <section hidden={sec !== "embarques"}>
            <h3 className="fh">Embarques</h3>
            <p className="mute fintro">Escala, férias e todos os embarques do colaborador, do 1º ao mais recente.</p>
            <div id="cescala" hidden={!st?.escala}>
              {st?.escalaOpcional ? (
                <p className="mute" id="cescopc" style={{ margin: "0 0 12px" }}>
                  {escalaLivre(f)
                    ? "Escala livre: preencha o embarque atual ou o próximo (data e dias a bordo). Não há folga calculada; os seguintes se registram em Embarques. Opcional: preencha só para quem embarca."
                    : "Neste setor a escala de embarque é opcional: preencha só para quem embarca."}
                </p>
              ) : null}
              <div className="fgrid">
                <div className="ff w2">
                  <label htmlFor="cbarco">Barco</label>
                  <div className="fin">
                    <select id="cbarco" {...txt("barco")}>
                      <option value="">Sem barco definido</option>
                      {porNome(S.boats).map((b) => (
                        <option key={b.id} value={b.id}>
                          {unesc(b.name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="ff">
                  <label htmlFor="cida">Translado de ida</label>
                  <div className="fin">
                    <input type="date" max={DATA_MAX} id="cida" value={f.ida || (f.data ? diaIso(toDay(f.data) - (Number(f.sb) || 0) - TI_PADRAO) : "")} onChange={(e) => set("ida", e.target.value)} />
                  </div>
                </div>
                <div className="ff">
                  <label htmlFor="csb">Stand-by (dias)</label>
                  <div className="fin">
                    <input type="number" id="csb" min="0" max={SB_MAX} value={f.sb ?? "0"} onChange={(e) => set("sb", e.target.value)} />
                  </div>
                </div>
                <div className="ff">
                  <label htmlFor="cdata">Data do embarque atual ou do próximo</label>
                  <div className="fin">
                    <input type="date" max={DATA_MAX} id="cdata" {...txt("data")} />
                  </div>
                </div>
                <div className="ff">
                  <label htmlFor="cdias">{escalaLivre(f) ? "Dias a bordo" : "Dias da escala"}</label>
                  <div className="fin">
                    <input type="number" id="cdias" min="1" max="120" {...txt("dias")} />
                  </div>
                </div>
                <div className="ff">
                  <label htmlFor="cvolta">Translado de volta</label>
                  <div className="fin">
                    <input
                      type="date" max={DATA_MAX}
                      id="cvolta"
                      value={f.volta || (f.data ? diaIso(toDay(f.data) + (parseInt(f.dias) || 0) + (p && p.embark === toDay(f.data) && String(p.dias) === f.dias ? p.dobra || 0 : 0) - 1 + TV_PADRAO) : "")}
                      onChange={(e) => set("volta", e.target.value)}
                    />
                  </div>
                </div>
              </div>
              <p className="mute" style={{ margin: "0 0 12px" }}>
                O translado conta como dia trabalhado e não gera folga. Padrão: ida no dia anterior ao embarque e volta no último dia a bordo; se a volta for no dia seguinte, ajuste a data.
              </p>
            </div>
            <p className="mute" id="cescoff" hidden={!!st?.escala}>
              Este setor não tem escala de embarque (só os setores {setoresComEscala()}). O setor é escolhido em Dados pessoais.
            </p>
            <h4 className="fh4">Férias</h4>
            <div className="fgrid">
              <div className="ff">
                <label htmlFor="cfi">Início (opcional)</label>
                <div className="fin">
                  <input type="date" max={DATA_MAX} id="cfi" {...txt("fi")} />
                </div>
              </div>
              <div className="ff">
                <label htmlFor="cff">Fim</label>
                <div className="fin">
                  <input type="date" max={DATA_MAX} id="cff" {...txt("ff")} />
                </div>
              </div>
            </div>
            <h4 className="fh4">Embarques do colaborador</h4>
            <div className="scroll" id="fembs">
              <EmbarquesFicha S={S} p={p} aoAlterar={recarregarEscala} />
            </div>
            {p && p.embark != null && !escalaLivre(p) ? <FolgaNaoGozadaFicha key={p.id} S={S} p={p} /> : null}
          </section>

          <section hidden={sec !== "vacinas"}>
            <h3 className="fh">Vacinas</h3>
            <p className="mute fintro">Informe a data de cada vacina e anexe um único arquivo com os três comprovantes (Covid-19, DT e febre amarela).</p>
            {/* Um clipe só, na linha do campo do meio (centro dos três); as outras linhas reservam o mesmo espaço. */}
            <div className="fvacs">
              {VACS.map(([k, nome], i) => {
                const id = { cov: "cvcov", dt: "cvdt", fa: "cvfa" }[k as ChaveVacina];
                const rot = nome + (k === "fa" ? " · data da dose" : " · data da última dose");
                return (
                  <Campo key={k} ctx={ctx} id={id} rotulo={rot} w2>
                    <input id={id} type="date" max={DATA_MAX} autoComplete="off" value={f.vac[k]} onChange={(e) => set("vac", { ...f.vac, [k]: e.target.value })} />
                    {i === Math.floor(VACS.length / 2) ? (
                      <Clip ctx={ctx} anexo={VACDOC} rotulo="Comprovante de vacinação (as três vacinas)" />
                    ) : (
                      <span className="clip-esp" aria-hidden="true" />
                    )}
                  </Campo>
                );
              })}
            </div>
            <div className="fvacs-doc">
              <RTag ctx={ctx} anexo={VACDOC} />
            </div>
          </section>

          <section hidden={sec !== "toveri" || !st?.toveri}>
            <h3 className="fh">Documentos Toveri</h3>
            <p className="mute fintro">Fichas internas da TOVERI, anexadas depois da contratação. Não há campos para preencher e nenhuma é obrigatória: basta anexar cada ficha assinada.</p>
            <div className="ftoveri">
              {DOCS_TOVERI.map((n) => {
                const campo = campoToveri(n);
                return (
                  <div className="ff w2" key={n}>
                    <div className="fin">
                      <button type="button" className="ftnome" onClick={() => ctx.anexar(campo)}>
                        {n}
                      </button>
                      <Clip ctx={ctx} anexo={campo} rotulo={n} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
        <div className="ffoot">
          <p id="cerro" className="ferr" role="alert">
            {erro}
          </p>
          <button className="fbtn fx" id="cfechar" type="button" aria-label="Cancelar" title="Cancelar" onClick={aoFechar}>
            <IcFechar />
          </button>
          <button className="fbtn fok" id="csalvar" type="button" aria-label="Salvar" title="Salvar" onClick={salvar}>
            <IcOk />
          </button>
        </div>
      </div>
      <input
        type="file"
        id="canexo"
        hidden
        accept={ACEITOS}
        ref={inputAnexo}
        onChange={(e) => {
          const fl = e.target.files?.[0];
          e.target.value = "";
          void aoAnexar(fl);
        }}
      />
    </div>
  );
}

export function Ficha({ aberto, cedit, aoFechar }: { aberto: boolean; cedit: number | null; aoFechar: () => void }) {
  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} rotulo="t-cd" className="panel dlg ficha" foco="#cnome">
      <CorpoFicha cedit={cedit} aoFechar={aoFechar} />
    </Dialogo>
  );
}

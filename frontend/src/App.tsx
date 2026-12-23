/** Estrutura da tela: menu lateral, barra superior, telas e diálogos. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AcoesCtx, type Acoes } from "./acoes";
import { Toast } from "./componentes/Comuns";
import { IcBarco, IcCalendario, IcChat, IcColab, IcCursos, IcEmbarques, IcLista, IcLua, IcMegafone, IcPainel, IcProjetos, IcRelogio, IcSeta, IcSino, IcSol, IcTransparencia } from "./componentes/Icones";
import { Avisos, BarcoDialogo, Conta, CursoDialogo, Dobra, Info, Pasta } from "./dialogos/Dialogos";
import { Ficha } from "./dialogos/Ficha";
import { ProjetoDialogo } from "./dialogos/ProjetoDialogo";
import { cadastrosIncompletos } from "./dominio/cadastros";
import { textoHoje } from "./dominio/datas";
import { iniciais } from "./dominio/texto";
import { avisos } from "./dominio/validade";
import { AGORA, T, useEstado, useStatusSync } from "./loja";
import type { Usuario } from "./servidor/api";
import { Barcos } from "./telas/Barcos";
import { Colaboradores } from "./telas/Colaboradores";
import { AvisosEmail } from "./dialogos/AvisosEmail";
import { Cursos } from "./telas/Cursos";
import { EquipeHoje, Historico, RegistrarEmbarque } from "./telas/Embarques";
import { Painel } from "./telas/Painel";
import { Projetos } from "./telas/Projetos";
import { Comunicados } from "./telas/Comunicados";
import { EmConstrucao } from "./telas/EmConstrucao";

type Tela = "painel" | "escala" | "colab" | "cursos" | "ponto" | "timesheet" | "projetos" | "equipe" | "barcos" | "comunicados";
const TITULOS: Record<Tela, string> = {
  painel: "Painel",
  escala: "Embarques",
  colab: "Colaboradores",
  cursos: "Cursos",
  ponto: "Folha de Ponto",
  timesheet: "Timesheet",
  projetos: "Projetos",
  equipe: "Equipe hoje",
  barcos: "Barcos",
  comunicados: "Comunicados",
};

const lerGa = (): number => {
  try {
    const x = localStorage.getItem("toveri-ga");
    if (x !== null) return +x;
  } catch {
    /* sem armazenamento local */
  }
  return 38;
};

/** Aparência escolhida no botão do menu (fica no navegador). null = segue o sistema operacional. */
type Tema = "claro" | "escuro";
const lerTema = (): Tema | null => {
  try {
    const x = localStorage.getItem("toveri-tema");
    if (x === "claro" || x === "escuro") return x;
  } catch {
    /* sem armazenamento local */
  }
  return null;
};
const sistemaEscuro = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
const aplicarTema = (t: Tema | null) => {
  if (t) document.documentElement.dataset.theme = t === "escuro" ? "dark" : "light";
  else delete document.documentElement.dataset.theme;
};
// antes da primeira tela, para não piscar no tema errado
aplicarTema(lerTema());

/**
 * Controles do rodapé do menu, no estilo da Central de Controle do macOS: dois botões só com ícone, Aparência
 * (claro/escuro) e Transparência (abre um painel de vidro com o ajuste). O nome de cada um fica na dica e no leitor de tela.
 */
function ControlesMenu({ ga, mudarGa }: { ga: number; mudarGa: (v: number) => void }) {
  const [tema, setTema] = useState<Tema | null>(lerTema);
  const [sisEscuro, setSisEscuro] = useState(sistemaEscuro);
  const [transAb, setTransAb] = useState(false);
  const escuro = tema ? tema === "escuro" : sisEscuro;

  useEffect(() => aplicarTema(tema), [tema]);
  // sem escolha salva, acompanha a mudança de aparência do sistema
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSisEscuro(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  // o painel de transparência fecha com Esc ou clicando fora
  useEffect(() => {
    if (!transAb) return;
    const fora = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".ctl")) setTransAb(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setTransAb(false);
      document.getElementById("ctltrans")?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [transAb]);

  const trocarTema = () => {
    const novo: Tema = escuro ? "claro" : "escuro";
    setTema(novo);
    try {
      localStorage.setItem("toveri-tema", novo);
    } catch {
      /* sem armazenamento local */
    }
  };

  return (
    <div className="ctl">
      <button
        type="button"
        id="ctltema"
        className={"ctlb" + (escuro ? " on" : "")}
        aria-pressed={escuro}
        title={escuro ? "Mudar para o modo claro" : "Mudar para o modo escuro"}
        aria-label={"Modo escuro" + (escuro ? " (ligado)" : " (desligado)")}
        onClick={trocarTema}
      >
        <span className="ctli">{escuro ? <IcLua /> : <IcSol />}</span>
      </button>
      <button
        type="button"
        id="ctltrans"
        className={"ctlb" + (transAb ? " on" : "")}
        aria-expanded={transAb}
        aria-controls="ctlpop"
        title="Transparência das janelas"
        aria-label="Transparência das janelas"
        onClick={() => setTransAb((a) => !a)}
      >
        <span className="ctli">
          <IcTransparencia />
        </span>
      </button>
      {transAb ? (
        <div className="ctlpop" id="ctlpop" role="group" aria-label="Transparência das janelas">
          <div className="ctlh">
            <span>Transparência</span>
            <b>{ga + "%"}</b>
          </div>
          <input type="range" id="ga" min="0" max="100" value={ga} aria-label="Transparência das janelas" autoFocus onChange={(e) => mudarGa(+e.target.value)} />
          <div className="ctlr">
            <span>Opaco</span>
            <span>Transparente</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function App({ usuario }: { usuario: Usuario }) {
  const S = useEstado();
  const sync = useStatusSync();
  const [tela, setTela] = useState<Tela>("painel");
  const [col, setCol] = useState(false);
  const [ga, setGa] = useState(lerGa);

  // diálogos
  const [info, setInfo] = useState<{ t: string; x: string } | null>(null);
  const [avisosAb, setAvisosAb] = useState(false);
  const [contaAb, setContaAb] = useState(false);
  const [avisosEmailAb, setAvisosEmailAb] = useState(false);
  const [dobra, setDobra] = useState<number | null>(null);
  const [barcoDlg, setBarcoDlg] = useState<{ id: number | null } | null>(null);
  const [projetoDlg, setProjetoDlg] = useState<{ id: number | null } | null>(null);
  const [cursoDlg, setCursoDlg] = useState<{ chave: string | null; tipo: "c" | "a" | "n" } | null>(null);
  const [pasta, setPasta] = useState<number | null>(null);
  const [ficha, setFicha] = useState<{ id: number | null } | null>(null);

  useEffect(() => {
    document.body.classList.toggle("col", col);
  }, [col]);
  useEffect(() => {
    document.documentElement.style.setProperty("--ga", (1 - (ga / 100) * 0.7).toFixed(3));
  }, [ga]);

  const acoes = useMemo<Acoes>(
    () => ({
      abrirPasta: (id) => setPasta(id),
      abrirColab: (id) => setFicha({ id: id ?? null }),
      abrirBarco: (id) => setBarcoDlg({ id: id ?? null }),
      abrirProjeto: (id) => setProjetoDlg({ id: id ?? null }),
      abrirCurso: (chave, tipo) => setCursoDlg({ chave, tipo }),
      abrirDobra: (id) => setDobra(id),
      info: (t, x) => setInfo({ t, x }),
    }),
    [],
  );

  const pend = avisos(S, T).filter((a) => !a.res);
  const nAvisos = pend.length + cadastrosIncompletos(S).length;
  const subVisivel = tela === "escala" || tela === "equipe";
  // submenus: só aparecem com o item principal (ou o próprio submenu) aberto
  const grupoAberto = (pai: Tela, filho: Tela) => tela === pai || tela === filho;
  const aba = (k: Tela, icone: ReactNode, rotulo: string, sub?: Tela) => (
    <button type="button" data-tab={k} className={sub ? "sub" : undefined} hidden={sub ? !grupoAberto(sub, k) : undefined} aria-current={tela === k ? "page" : undefined} onClick={() => setTela(k)}>
      {icone}
      <span className="lbl">{rotulo}</span>
    </button>
  );

  return (
    <AcoesCtx.Provider value={acoes}>
      <aside id="side" aria-label="Menu principal">
        <div className="logo" role="img" aria-label="TOVERI">
          <span className="lbl">
            <img className="lo-c" alt="" src="/logo-cor.png" />
            <img className="lo-w" alt="" src="/logo-branca.png" />
          </span>
          <span className="lg">
            <img className="lo-c" alt="" src="/marca-cor.png" />
            <img className="lo-w" alt="" src="/marca-branca.png" />
          </span>
        </div>
        <button className="tgl" id="tgl" type="button" aria-label={col ? "Expandir menu" : "Recolher menu"} onClick={() => setCol((c) => !c)}>
          <IcSeta />
        </button>
        <nav className="tabs" aria-label="Seções">
          {aba("painel", <IcPainel />, "Painel")}
          {aba("colab", <IcColab />, "Colaboradores")}
          {aba("cursos", <IcCursos />, "Cursos")}
          {aba("escala", <IcEmbarques />, "Embarques")}
          {aba("equipe", <IcLista />, "Equipe hoje", "escala")}
          {aba("ponto", <IcRelogio />, "Folha de Ponto")}
          {aba("timesheet", <IcCalendario />, "Timesheet")}
          {aba("projetos", <IcProjetos />, "Projetos")}
          {aba("barcos", <IcBarco />, "Barcos", "projetos")}
          {usuario.admin ? aba("comunicados", <IcMegafone />, "Comunicados") : null}
        </nav>
        <div className="foot">
          <ControlesMenu
            ga={ga}
            mudarGa={(v) => {
              setGa(v);
              try {
                localStorage.setItem("toveri-ga", String(v));
              } catch {
                /* sem armazenamento local */
              }
            }}
          />
        </div>
      </aside>
      <main>
        <header>
          <div>
            <h1>TOVERI - Gestão de Pessoas</h1>
            {/* Como no protótipo, a data só aparece nas telas Embarques e Equipe hoje. */}
            <p className="sub" id="hoje" hidden={!subVisivel}>
              {textoHoje(AGORA)}
            </p>
          </div>
          <div className="row">
            <span id="syncst" className={"syncst" + (sync.erro ? " err" : "")} role="status">
              {sync.texto}
            </span>
            <button
              className="bell"
              id="chat"
              type="button"
              aria-label="Chat da equipe"
              onClick={() => acoes.info("Chat da equipe", "O chat entre a equipe precisa de login e de um servidor compartilhado. Ele será ativado quando essa etapa for desenvolvida.")}
            >
              <IcChat />
            </button>
            <button className="bell" id="sino" type="button" aria-label={"Avisos do sistema (" + nAvisos + ")"} onClick={() => setAvisosAb(true)}>
              <IcSino />
              <span className="badge" id="nbadge" hidden={!nAvisos} style={{ background: pend.some((a) => a.bad) ? "var(--bad)" : "var(--warn)" }}>
                {nAvisos}
              </span>
            </button>
            <button className="bell avatar" id="perfil" type="button" aria-label={"Perfil do usuário: " + usuario.nome} onClick={() => setContaAb(true)}>
              {iniciais(usuario.nome) || "?"}
            </button>
          </div>
        </header>
        <h2 className="vt" id="vt">
          {TITULOS[tela]}
        </h2>

        <RegistrarEmbarque oculto={tela !== "escala"} />
        <Painel oculto={tela !== "painel"} />
        <EmConstrucao oculto={tela !== "ponto"} id="ponto" titulo="Folha de Ponto" />
        <EmConstrucao oculto={tela !== "timesheet"} id="timesheet" titulo="Timesheet" />
        <Projetos oculto={tela !== "projetos"} />
        <Barcos oculto={tela !== "barcos"} />
        <EquipeHoje oculto={tela !== "equipe"} />
        <Historico oculto={tela !== "escala"} />
        <Cursos oculto={tela !== "cursos"} />
        <Colaboradores oculto={tela !== "colab"} />
        {usuario.admin ? <Comunicados oculto={tela !== "comunicados"} /> : null}

        <Dobra id={dobra} aoFechar={() => setDobra(null)} />
        <Info aberto={!!info} titulo={info?.t || ""} texto={info?.x || ""} aoFechar={() => setInfo(null)} />
        <Avisos aberto={avisosAb} aoFechar={() => setAvisosAb(false)} />
        <BarcoDialogo aberto={!!barcoDlg} id={barcoDlg?.id ?? null} aoFechar={() => setBarcoDlg(null)} />
        <ProjetoDialogo aberto={!!projetoDlg} id={projetoDlg?.id ?? null} aoFechar={() => setProjetoDlg(null)} />
        <CursoDialogo aberto={!!cursoDlg} chave={cursoDlg?.chave ?? null} tipo={cursoDlg?.tipo || "c"} aoFechar={() => setCursoDlg(null)} />
        <Conta
          aberto={contaAb}
          usuario={usuario}
          aoFechar={() => setContaAb(false)}
          aoAvisosEmail={() => {
            setContaAb(false);
            setAvisosEmailAb(true);
          }}
        />
        <AvisosEmail aberto={avisosEmailAb} aoFechar={() => setAvisosEmailAb(false)} />
        <Pasta id={pasta} aoFechar={() => setPasta(null)} />
        <Ficha aberto={!!ficha} cedit={ficha?.id ?? null} aoFechar={() => setFicha(null)} />
      </main>
      <Toast />
    </AcoesCtx.Provider>
  );
}

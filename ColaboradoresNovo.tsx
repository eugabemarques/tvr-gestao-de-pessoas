/** Colaboradores: lista em tela cheia; o resumo da pessoa abre ao lado quando ela é escolhida. Ordem por urgência ou de A a Z. */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useAcoes } from "../acoes";
import { Chip, ChipSituacao, subSituacao } from "../componentes/Comuns";
import { IcFechar } from "../componentes/Icones";
import { pendenciasPessoa } from "../dominio/cadastros";
import { fmt } from "../dominio/datas";
import { docsDo, emPreAdmissao, nomeSetor, opcDoc, pendDocs, setor, SETORES } from "../dominio/documentos";
import { barcoDoDia, nomeBarco, situacao, type Situacao } from "../dominio/escala";
import { grupoDe, projeto } from "../dominio/projetos";
import { compararNomes, iniciais, porNome, unesc } from "../dominio/texto";
import type { Curso, Estado, Pessoa } from "../dominio/tipos";
import { isAso, isNoruegues } from "../dominio/validade";
import { T, useEstado } from "../loja";

const pl = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

interface Linha {
  p: Pessoa;
  z: Situacao;
  /** Cursos e exames cobrados, do vencimento mais próximo ao mais distante. */
  cur: Curso[];
  venc: number;
  /** Vencem em até 60 dias ou durante o embarque. */
  vence: number;
  /** Vencem entre 61 e 90 dias. */
  v90: number;
  falta: string[];
  total: number;
  nivel: 0 | 1 | 2 | 3;
}
const NIVEIS = ["Resolver agora", "Atenção", "Em dia", "Inativos"];

function montar(S: Estado, p: Pessoa): Linha {
  const z = situacao(S, p, T);
  const cur = S.courses.filter((c) => c.pid == p.id && !(isAso(c) && emPreAdmissao(p))).sort((a, b) => a.valid - b.valid);
  const fim = z.k === "emb" ? z.fim : T;
  const venc = cur.filter((c) => c.valid < T).length;
  const vence = cur.filter((c) => c.valid >= T && (c.valid - T <= 60 || c.valid <= fim)).length;
  const v90 = cur.filter((c) => c.valid - T > 60 && c.valid - T <= 90 && c.valid > fim).length;
  const falta = pendDocs(p);
  const total = docsDo(p.setor, emPreAdmissao(p)).filter((n) => !opcDoc(n)).length;
  return { p, z, cur, venc, vence, v90, falta, total, nivel: p.inativo ? 3 : venc ? 0 : vence || v90 || falta.length ? 1 : 2 };
}
/** Urgência: vencidos primeiro (quem está a bordo antes), depois o que vence em até 60 dias, em até 90 e, por fim, documentos que faltam. */
const porUrgencia = (a: Linha, b: Linha) =>
  a.nivel - b.nivel ||
  (a.nivel < 2 ? +(b.z.k === "emb") * +!!b.venc - +(a.z.k === "emb") * +!!a.venc || +!!b.vence - +!!a.vence || +!!b.v90 - +!!a.v90 || (a.cur[0]?.valid ?? 1e9) - (b.cur[0]?.valid ?? 1e9) || b.falta.length - a.falta.length : 0) ||
  compararNomes(a.p.name, b.p.name);

type Filtro = "todos" | "bordo" | "folga" | "pend" | "venc" | "pre" | "inativo";
const FILTROS: [Filtro, string, (l: Linha) => boolean][] = [
  ["todos", "Todos", () => true],
  ["bordo", "A bordo", (l) => !l.p.inativo && grupoDe(l.z) === "bordo"],
  ["folga", "De folga", (l) => !l.p.inativo && grupoDe(l.z) === "folga"],
  ["venc", "Com vencidos", (l) => !l.p.inativo && l.venc > 0],
  ["pend", "Faltam documentos", (l) => !l.p.inativo && l.falta.length > 0],
  ["pre", "Pré-admissão", (l) => emPreAdmissao(l.p)],
  ["inativo", "Inativos", (l) => !!l.p.inativo],
];

type Ordem = "urg" | "az";
const CHAVE = "toveri-colab-ordem";
const lerOrdem = (): Ordem => {
  try {
    return localStorage.getItem(CHAVE) === "az" ? "az" : "urg";
  } catch {
    return "urg";
  }
};

function Barra({ l }: { l: Linha }) {
  const ok = l.total - l.falta.length;
  return <span className="k-bar" aria-hidden="true"><i className={ok === l.total ? "ok" : ""} style={{ width: (ok / (l.total || 1)) * 100 + "%" }} /></span>;
}

export function ColaboradoresNovo({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const { abrirColab, abrirPasta, abrirCurso } = useAcoes();
  const [busca, setBusca] = useState("");
  const [st, setSt] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ordem, setOrdem] = useState<Ordem>(lerOrdem);
  const [sel, setSel] = useState<number | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const resumo = useRef<HTMLElement>(null);
  useEffect(() => { resumo.current?.scrollTo(0, 0); }, [sel]);
  const fechar = useCallback(() => {
    setSel((id) => {
      requestAnimationFrame(() => {
        const b = lista.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
        b?.focus({ preventScroll: true });
        b?.scrollIntoView({ block: "nearest" });
      });
      return null;
    });
  }, []);
  const temSel = sel != null && !oculto;
  useEffect(() => {
    if (!temSel) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) fechar(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [temSel, fechar]);
  if (oculto) return null;

  const q = semAcento(busca.trim());
  const base = S.people
    .filter((p) => (st === "" ? true : st === "-" ? !setor(p.setor) : p.setor === st))
    .filter((p) => semAcento(unesc([p.name, p.role, nomeBarco(S, barcoDoDia(S, p, T)), nomeSetor(p.setor), projeto(S, p.proj)?.name || ""].join(" "))).includes(q))
    .map((p) => montar(S, p));
  const conta = (f: Filtro) => base.filter(FILTROS.find((x) => x[0] === f)![2]).length;
  const passa = FILTROS.find((x) => x[0] === filtro)![2];
  const az = new Map(porNome(S.people).map((p, i) => [p.id, i]));
  const linhas = base.filter(passa).sort(ordem === "urg" ? porUrgencia : (a, b) => az.get(a.p.id)! - az.get(b.p.id)!);
  // o resumo só aparece com alguém escolhido; se a busca ou o filtro tira a pessoa da lista, ele some
  const atual = sel == null ? undefined : linhas.find((l) => l.p.id === sel);
  const escolher = (id: number) => {
    if (id === sel) return fechar();
    setSel(id);
    // em tela estreita o resumo entra no lugar da lista
    requestAnimationFrame(() => { if (!lista.current?.offsetParent) scrollTo(0, 0); });
  };
  const qtd = (k: string) => S.people.filter((p) => (k === "-" ? !setor(p.setor) : p.setor === k)).length;

  const mudarOrdem = (o: Ordem) => {
    setOrdem(o);
    lista.current?.scrollTo(0, 0);
    try {
      localStorage.setItem(CHAVE, o);
    } catch {
      /* sem armazenamento local */
    }
  };
  const setas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = linhas.findIndex((l) => l.p.id === Number((e.target as HTMLElement).dataset.id));
    const n = linhas[i + (e.key === "ArrowDown" ? 1 : -1)];
    if (!n) return;
    if (atual) setSel(n.p.id);
    lista.current?.querySelector<HTMLElement>(`[data-id="${n.p.id}"]`)?.focus();
  };

  return (
    <div className={"k" + (atual ? " k-ab" : "")}>
      <section className="k-topo" aria-label="Busca e filtros">
        <input type="search" id="k-busca" aria-label="Buscar colaborador" placeholder="Buscar por nome, cargo, projeto ou barco" autoComplete="off" value={busca} onChange={(e) => { setBusca(e.target.value); }} />
        <select id="k-setor" aria-label="Setor" value={st} onChange={(e) => { setSt(e.target.value); }}>
          <option value="">Todos os setores</option>
          {Object.entries(SETORES).map(([k, s]) => <option key={k} value={k}>{s.nome + " (" + qtd(k) + ")"}</option>)}
          {qtd("-") ? <option value="-">{"Sem setor (" + qtd("-") + ")"}</option> : null}
        </select>
        <button type="button" className="k-novo" onClick={() => abrirColab(null)}>Novo colaborador</button>
        <div className="k-fil" role="group" aria-label="Filtros rápidos">
          {FILTROS.map(([k, t]) => {
            const n = conta(k);
            return (
              <button type="button" key={k} className={k === "venc" && n ? "bad" : ""} aria-pressed={filtro === k} disabled={!n && filtro !== k} onClick={() => { setFiltro(k); lista.current?.scrollTo(0, 0); }}>
                {t}<em>{n}</em>
              </button>
            );
          })}
        </div>
      </section>

      <div className="k-2">
        <section className="k-l" aria-label="Lista de colaboradores">
          <div className="k-lh">
            <h2>{pl(linhas.length, "pessoa", "pessoas")}</h2>
            <div className="r-ab" role="group" aria-label="Ordem da lista">
              <button type="button" aria-pressed={ordem === "urg"} onClick={() => mudarOrdem("urg")}>Urgência</button>
              <button type="button" aria-pressed={ordem === "az"} onClick={() => mudarOrdem("az")}>A a Z</button>
            </div>
          </div>
          <div className="k-rol" ref={lista} onKeyDown={setas}>
            {linhas.map((l, i) => {
              const { p, z } = l;
              return (
                <div key={p.id}>
                  {ordem === "urg" && (!i || linhas[i - 1].nivel !== l.nivel) ? <h3 className={"n" + l.nivel}>{NIVEIS[l.nivel]}<em>{linhas.filter((x) => x.nivel === l.nivel).length}</em></h3> : null}
                  <button type="button" className="k-i" data-id={p.id} aria-expanded={p.id === atual?.p.id} onClick={() => escolher(p.id)}>
                    <span className="k-av">{iniciais(unesc(p.name))}</span>
                    <span className="k-nm"><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span>
                    <span className="k-pj"><b>{nomeSetor(p.setor) || "Sem setor"}</b><small>{unesc(projeto(S, p.proj)?.name || "")}</small></span>
                    <span className="k-st">
                      {p.inativo ? <Chip k="off">Inativo</Chip> : emPreAdmissao(p) ? <Chip k="vac">Pré-admissão</Chip> : z.k === "none" ? <small>Sem escala</small> : <><ChipSituacao z={z} /><small>{subSituacao(z)}</small></>}
                    </span>
                    <span className="k-pr">
                      {p.inativo ? null : l.venc ? <em className="r-p bad">{pl(l.venc, "vencido", "vencidos")}</em> : l.vence ? <em className="r-p warn">{l.vence + " a vencer"}</em> : l.v90 ? <em className="r-p k-90">{l.v90 + " em até 90 dias"}</em> : null}
                      {!p.inativo && l.falta.length ? <small>{l.falta.length === 1 ? "Falta 1 documento" : "Faltam " + l.falta.length + " documentos"}</small> : null}
                      {l.nivel === 2 ? <small>Em dia</small> : null}
                    </span>
                  </button>
                </div>
              );
            })}
            {linhas.length ? null : (
              <div className="empty">
                <p>Nenhum colaborador encontrado.</p>
                <button type="button" className="r-ver" onClick={() => { setBusca(""); setSt(""); setFiltro("todos"); }}>Limpar busca e filtros</button>
              </div>
            )}
          </div>
        </section>

        {atual ? <Resumo l={atual} S={S} refe={resumo} voltar={fechar} editar={() => abrirColab(atual.p.id)} pasta={() => abrirPasta(atual.p.id)} curso={(c) => abrirCurso(c.pid + "|" + c.name, isAso(c) ? "a" : isNoruegues(c) ? "n" : "c")} /> : null}
      </div>
    </div>
  );
}

function Resumo({ l, S, refe, voltar, editar, pasta, curso }: { l: Linha; S: Estado; refe: RefObject<HTMLElement | null>; voltar: () => void; editar: () => void; pasta: () => void; curso: (c: Curso) => void }) {
  const { p, z } = l;
  const ok = l.total - l.falta.length;
  const dados = pendenciasPessoa(p).filter((x) => !l.falta.includes(x));
  const barco = unesc(nomeBarco(S, barcoDoDia(S, p, T)));
  const aviso = p.inativo ? "" : l.venc ? pl(l.venc, "curso ou exame vencido", "cursos ou exames vencidos") + (z.k === "emb" ? ", e está a bordo." : z.k === "translado" || z.k === "standby" ? ", e vai embarcar." : ".") : "";
  return (
    <section className="k-r" ref={refe} aria-label={"Resumo de " + unesc(p.name)}>
      <button type="button" className="k-vol" onClick={voltar}>‹ Voltar para a lista</button>
      <button type="button" className="bell k-x" aria-label="Fechar resumo" onClick={voltar}><IcFechar /></button>
      <div className="k-rh">
        <span className="k-av g">{iniciais(unesc(p.name))}</span>
        <div>
          <h2>{unesc(p.name)}</h2>
          <p>{unesc(p.role)}</p>
          <p>{[nomeSetor(p.setor) || "Sem setor", unesc(projeto(S, p.proj)?.name || "")].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="k-ac">
        <button type="button" className="k-ed" onClick={editar}>Editar ficha</button>
        <button type="button" className="r-ver" onClick={pasta}>Abrir pasta</button>
      </div>
      {aviso ? <p className="k-al">{aviso}</p> : null}

      <div className="k-on">
        <div><small>Situação</small>{p.inativo ? <b>Inativo</b> : emPreAdmissao(p) ? <b>Pré-admissão</b> : z.k === "none" ? <b>Sem escala</b> : <b>{z.k === "emb" ? "A bordo" : z.k === "ferias" ? "Férias" : z.k === "translado" ? "Em translado" : z.k === "standby" ? "Stand-by" : z.k === "aguardando" ? "Aguardando" : "De folga"}</b>}</div>
        {z.k !== "none" && !p.inativo ? <div><small>Barco</small><b>{barco || "A definir"}</b></div> : null}
        {z.k !== "none" && !p.inativo ? <div><small>Previsão</small><b>{subSituacao(z).replace(/^(.)/, (x) => x.toUpperCase()) || "Sem data"}</b></div> : <div><small>Admissão</small><b>{p.adm != null ? fmt(p.adm) : "Sem data"}</b></div>}
      </div>

      <div className="k-b">
        <h3>Documentos <span>{setor(p.setor) ? ok + " de " + l.total + " entregues" : "Setor não definido"}</span></h3>
        {setor(p.setor) ? <Barra l={l} /> : null}
        {l.falta.length ? (
          <>
            <ul className="k-fa">{l.falta.map((n) => <li key={n}>{n.replace(/ \((Covid|e CTPS|atualizado).*\)$/, "")}</li>)}</ul>
            <button type="button" className="k-lk" onClick={editar}>Anexar o que falta</button>
          </>
        ) : setor(p.setor) ? <p className="k-ok">Nenhum documento faltando.</p> : null}
        {dados.length ? <p className="k-da"><b>Falta preencher na ficha:</b> {dados.join(", ")}.</p> : null}
      </div>

      <div className="k-b">
        <h3>Cursos e exames <span>{l.cur.length || ""}</span></h3>
        <ul className="k-cu">
          {l.cur.map((c) => {
            const d = c.valid - T;
            return (
              <li key={c.name}>
                <button type="button" onClick={() => curso(c)}>
                  <span><b>{c.name}</b><small>{(d < 0 ? "Venceu em " : "Vale até ") + fmt(c.valid)}</small></span>
                  <em className={"r-p " + (d < 0 ? "bad" : d <= 90 ? "warn" : "ok")}>{d < 0 ? "Há " + pl(-d, "dia", "dias") : d === 0 ? "Hoje" : d <= 90 ? "Em " + pl(d, "dia", "dias") : "Em dia"}</em>
                </button>
              </li>
            );
          })}
        </ul>
        {l.cur.length ? null : <p className="k-ok">Nenhum curso ou exame cadastrado.</p>}
      </div>

      <div className="k-b">
        <h3>Contato</h3>
        <dl>
          <dt>Celular</dt><dd>{unesc(p.cel || "") || "Não informado"}</dd>
          <dt>E-mail</dt><dd>{unesc(p.email || "") || "Não informado"}</dd>
          <dt>Emergência</dt><dd>{unesc(p.emerg || "") || "Não informado"}</dd>
        </dl>
      </div>
    </section>
  );
}

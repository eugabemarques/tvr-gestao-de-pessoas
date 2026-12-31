/** Barcos e Projetos: um bloco por barco ou projeto, com a equipe completa num pop-up. */
import { useState, type ReactNode } from "react";
import { useAcoes } from "../acoes";
import { Dialogo, subSituacao } from "../componentes/Comuns";
import { IcFechar } from "../componentes/Icones";
import { fmt } from "../dominio/datas";
import { nomeSetor } from "../dominio/documentos";
import { barco, barcoDoDia, etapasPeriodo, periodos, situacao, type Situacao } from "../dominio/escala";
import { candidatosAoProjeto, equipeDoProjeto, grupoDe, mudarProjeto, projeto, projetosOrdenados, type GrupoEquipe, type Integrante } from "../dominio/projetos";
import { compararNomes, iniciais, unesc } from "../dominio/texto";
import type { Barco, Pessoa as PessoaT, Projeto } from "../dominio/tipos";
import { loja, T, useEstado } from "../loja";

const pl = (n: number, um: string, varios: string) => n + " " + (n === 1 ? um : varios);
const dm = (d: number) => fmt(d).slice(0, 5);
const quando = (d: number) => (d === T ? "hoje" : d === T + 1 ? "amanhã" : "em " + dm(d));
const lista = (l: string[]) => (l.length > 2 ? l[0] + " e mais " + (l.length - 1) : l.join(" e "));
const proximo = (z: Situacao): number => (z.k === "ferias" || z.k === "none" || z.k === "emb" ? Infinity : z.c.next);

type Secao = { k: string; t: string; eq: Integrante[] };
type Aberto = { titulo: string; sub: string; secoes: Secao[]; vazio: string };

const GRUPOS: [GrupoEquipe, string][] = [["bordo", "A bordo"], ["translado", "Translado ou stand-by"], ["folga", "De folga"], ["aguardando", "Aguardando embarque"], ["ferias", "Férias"], ["semEscala", "Sem escala"]];
const porGrupo = (eq: Integrante[]): Secao[] => GRUPOS.map(([k, t]) => ({ k, t, eq: eq.filter((x) => grupoDe(x.z) === k) })).filter((s) => s.eq.length);

function Pessoa({ x, dir }: { x: Integrante; dir: string }) {
  const { abrirPasta } = useAcoes();
  return (
    <li>
      <button type="button" className="b-p" onClick={() => abrirPasta(x.p.id)}>
        <span className="r-in">{iniciais(unesc(x.p.name))}</span>
        <span className="f-n"><b>{unesc(x.p.name)}</b><small>{unesc(x.p.role)}</small></span>
        <small>{dir}</small>
      </button>
    </li>
  );
}

function Equipe({ ab, foco, aoFechar }: { ab: Aberto | null; foco: string | null; aoFechar: () => void }) {
  // a situação clicada vem primeiro
  const s = ab ? [...ab.secoes].sort((a, b) => +(b.k === foco) - +(a.k === foco)) : [];
  return (
    <Dialogo aberto={!!ab} aoFechar={aoFechar} rotulo="t-eq" fecharFora className="panel dlg r-dlg f-dlg">
      <div className="lhead"><h2 id="t-eq">{ab?.titulo}</h2><button type="button" className="bell" aria-label="Fechar" onClick={aoFechar}><IcFechar /></button></div>
      <p className="b-sub">{ab?.sub}</p>
      {s.map((g) => (
        <section className="f-g" key={g.k}>
          <h3>{g.t}<small>{g.eq.length}</small></h3>
          <ul className="b-ps">{g.eq.map((x) => <Pessoa key={x.p.id} x={x} dir={subSituacao(x.z)} />)}</ul>
        </section>
      ))}
      {ab && !s.length ? <p className="empty">{ab.vazio}</p> : null}
    </Dialogo>
  );
}

const Cab = ({ nome, sub, editar }: { nome: string; sub: string; editar?: () => void }) => (
  <div className="b-cab">
    <div><h3>{nome}</h3><p>{sub}</p></div>
    {editar ? <button type="button" className="b-ed" aria-label={"Editar " + nome} onClick={editar}>Editar</button> : null}
  </div>
);

export function BarcosNovo({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const acoes = useAcoes();
  const [sel, setSel] = useState<number | null>(null);
  if (oculto) return null;
  const todos: Integrante[] = S.people.filter((p) => p.embark != null).map((p) => ({ p, z: situacao(S, p, T) })).sort((a, b) => compararNomes(a.p.name, b.p.name));
  const embarques = S.people.flatMap((p) => periodos(p, S.hist).map((q) => ({ b: q.boat, e: etapasPeriodo(q) })));
  /** Primeiro intervalo sem ninguém a bordo que começa nos próximos 30 dias (fim null = sem ninguém marcado depois). */
  const vazio = (id: number): { ini: number; fim: number | null } | null => {
    const l = embarques.filter((x) => x.b == id).map((x) => x.e), tem = (d: number) => l.some((e) => d >= e.ini && d <= e.ultimoBordo);
    for (let d = T; d <= T + 30; d++) {
      if (tem(d)) continue;
      const v = l.filter((e) => e.ini > d).map((e) => e.ini);
      return { ini: d, fim: v.length ? Math.min(...v) - 1 : null };
    }
    return null;
  };
  const dados = (b: Barco) => {
    const eq = todos.filter((x) => barcoDoDia(S, x.p, T) == b.id);
    const bordo = eq.filter((x) => x.z.k === "emb").sort((a, c) => (a.z as { fim: number }).fim - (c.z as { fim: number }).fim);
    const vem = eq.filter((x) => proximo(x.z) - T <= 30).sort((a, c) => proximo(a.z) - proximo(c.z));
    return { b, eq, bordo, vem, vz: vazio(b.id) };
  };
  const barcos = [...S.boats].sort((a, b) => compararNomes(a.name, b.name)).map(dados);
  const sem = todos.filter((x) => !barco(S, barcoDoDia(S, x.p, T)));
  const x = barcos.find((y) => y.b.id === sel);
  const ab: Aberto | null = x ? {
    titulo: unesc(x.b.name), sub: [unesc(x.b.tipo || ""), pl(x.eq.length, "tripulante", "tripulantes")].filter(Boolean).join(", "), vazio: "Ninguém ligado a este barco ainda.",
    secoes: [{ k: "bordo", t: "A bordo hoje", eq: x.bordo }, { k: "vem", t: "Embarcam nos próximos 30 dias", eq: x.vem }, ...porGrupo(x.eq.filter((y) => y.z.k !== "emb" && !x.vem.includes(y)))].filter((s) => s.eq.length),
  } : null;
  return (
    <>
      <div className="b-top"><p>{pl(todos.filter((y) => y.z.k === "emb").length, "pessoa a bordo", "pessoas a bordo") + " hoje, em " + pl(barcos.filter((y) => y.bordo.length).length, "barco", "barcos")}</p><button type="button" onClick={() => acoes.abrirBarco(null)}>Novo barco</button></div>
      <div className="b-gr" id="barcos-novo">
        {barcos.map(({ b, bordo, vem, vz }) => {
          const p1 = vem.length ? proximo(vem[0].z) : null;
          return (
            <section className="panel b-c" key={b.id} aria-label={unesc(b.name)}>
              <Cab nome={unesc(b.name)} sub={unesc(b.tipo || "") || "Tipo não informado"} editar={() => acoes.abrirBarco(b.id)} />
              <div className="b-n"><b>{bordo.length}</b><span>a bordo hoje</span></div>
              {vz ? <p className="b-vz">{vz.ini === T ? (vz.fim == null ? "Ninguém a bordo e ninguém marcado" : "Ninguém a bordo até " + dm(vz.fim)) : vz.fim == null ? "Fica vazio a partir de " + dm(vz.ini) : vz.fim === vz.ini ? "Fica vazio em " + dm(vz.ini) : "Fica vazio de " + dm(vz.ini) + " a " + dm(vz.fim)}</p> : null}
              {bordo.length ? <ul className="b-ps">{bordo.slice(0, 4).map((y) => <Pessoa key={y.p.id} x={y} dir={"até " + dm((y.z as { fim: number }).fim)} />)}</ul> : null}
              <div className="b-pe">
  {b.obs ? <p><span>Observação</span>{unesc(b.obs)}</p> : null}
                <p><span>Próximo embarque</span>{p1 == null ? "Nenhum em 30 dias" : lista(vem.filter((y) => proximo(y.z) === p1).map((y) => unesc(y.p.name))) + ", " + quando(p1)}</p>
                <button type="button" onClick={() => setSel(b.id)}>Ver equipe completa</button>
              </div>
            </section>
          );
        })}
      </div>
      {barcos.length ? null : <p className="panel empty">Nenhum barco cadastrado.</p>}
      {sem.length ? (
        <section className="panel b-sem" aria-label="Sem barco definido">
          <h3>Sem barco definido<small>Escolha o barco ao registrar o embarque ou na ficha</small></h3>
          <div>{sem.map((y) => <button type="button" key={y.p.id} onClick={() => acoes.abrirColab(y.p.id)}>{unesc(y.p.name)}</button>)}</div>
        </section>
      ) : null}
      <Equipe ab={ab} foco={null} aoFechar={() => setSel(null)} />
    </>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Escolher várias pessoas do setor e colocá-las no projeto de uma vez. */
function Adicionar({ pr }: { pr: Projeto }) {
  const S = useEstado();
  const [marc, setMarc] = useState<number[]>([]);
  const [busca, setBusca] = useState("");
  const [feito, setFeito] = useState<{ pid: number; proj: number | null }[] | null>(null);
  const todos = candidatosAoProjeto(S, pr), l = todos.filter((p) => semAcento(unesc(p.name)).includes(semAcento(busca.trim())));
  const livre = l.filter((p) => !projeto(S, p.proj)), outro = l.filter((p) => projeto(S, p.proj));
  const troca = todos.filter((p) => marc.includes(p.id) && projeto(S, p.proj)).length;
  const salvar = () => {
    const quem = todos.filter((p) => marc.includes(p.id));
    if (!quem.length) return;
    setFeito(quem.map((p) => ({ pid: p.id, proj: p.proj ?? null })));
    loja.mutar((E) => mudarProjeto(E, quem.map((p) => ({ pid: p.id, proj: pr.id }))));
    setMarc([]);
    setBusca("");
  };
  const grupo = (t: string, g: PessoaT[]) => g.length ? (
    <section className="f-g"><h3>{t}<small>{g.length}</small></h3>
      <ul className="b-ps">{g.map((p) => (
        <li key={p.id}><label className="b-p">
          <input type="checkbox" checked={marc.includes(p.id)} onChange={(e) => { setFeito(null); setMarc((m) => (e.target.checked ? [...m, p.id] : m.filter((x) => x !== p.id))); }} />
          <span className="f-n"><b>{unesc(p.name)}</b><small>{unesc(p.role)}</small></span>
          {projeto(S, p.proj) ? <small>{unesc(projeto(S, p.proj)!.name)}</small> : null}
        </label></li>
      ))}</ul>
    </section>
  ) : null;
  return (
    <>
      <p className="b-sub">{"Pessoas do setor " + nomeSetor(pr.setor) + " que ainda não estão neste projeto."}</p>
      <div aria-live="polite">{feito ? (
        <p className="b-ok"><span>{pl(feito.length, "pessoa adicionada", "pessoas adicionadas") + " ao projeto."}</span><button type="button" onClick={() => { loja.mutar((E) => mudarProjeto(E, feito)); setFeito(null); }}>Desfazer</button></p>
      ) : null}</div>
      {todos.length > 8 ? <input className="b-bus" type="search" aria-label="Buscar pessoa" placeholder="Buscar pessoa" value={busca} onChange={(e) => setBusca(e.target.value)} /> : null}
      {grupo("Sem projeto", livre)}
      {grupo("Em outro projeto", outro)}
      {l.length ? null : <p className="empty">{todos.length ? "Ninguém com esse nome." : "Todas as pessoas deste setor já estão no projeto."}</p>}
      {todos.length ? (
        <div className="b-add">
          {troca ? <p>{pl(troca, "pessoa vai sair do projeto atual", "pessoas vão sair do projeto atual") + " e passar para este."}</p> : null}
          <button type="button" disabled={!marc.length} onClick={salvar}>{marc.length ? "Adicionar " + pl(marc.length, "pessoa", "pessoas") : "Escolha quem vai entrar"}</button>
        </div>
      ) : null}
    </>
  );
}

export function ProjetosNovo({ oculto }: { oculto: boolean }) {
  const S = useEstado();
  const acoes = useAcoes();
  const [sel, setSel] = useState<{ id: number; g: string | null } | null>(null);
  const [add, setAdd] = useState<number | null>(null);
  if (oculto) return null;
  const todos = projetosOrdenados(S).map((pr) => ({ pr, eq: equipeDoProjeto(S, pr, T) }));
  const ativos = todos.filter((x) => !x.pr.enc), enc = todos.filter((x) => x.pr.enc);
  const prAdd = projeto(S, add);
  const semProj = S.people.filter((p) => p.embark != null && !p.inativo && !(S.projects || []).some((x) => x.id == p.proj));
  const x = todos.find((y) => y.pr.id === sel?.id);
  const ab: Aberto | null = x ? { titulo: unesc(x.pr.name), sub: nomeSetor(x.pr.setor) + ", " + pl(x.eq.length, "colaborador", "colaboradores"), secoes: porGrupo(x.eq), vazio: "Ninguém neste projeto ainda." } : null;
  const card = ({ pr, eq }: { pr: Projeto; eq: Integrante[] }): ReactNode => {
    const gs = porGrupo(eq);
    return (
      <section className="panel b-c" key={pr.id} aria-label={unesc(pr.name)}>
        <Cab nome={unesc(pr.name)} sub={nomeSetor(pr.setor)} editar={() => acoes.abrirProjeto(pr.id)} />
        <div className="b-n"><b>{eq.length}</b><span>{eq.length === 1 ? "colaborador" : "colaboradores"}</span></div>
        {eq.length ? (
          <>
            <div className="b-bar" aria-hidden="true">{gs.map((g) => <i key={g.k} className={"b-" + g.k} style={{ flexGrow: g.eq.length }} />)}</div>
            <ul className="b-sit">
              {gs.map((g) => (
                <li key={g.k}><button type="button" aria-haspopup="dialog" onClick={() => setSel({ id: pr.id, g: g.k })}><i className={"b-" + g.k} /><span>{g.t}<small>{lista(g.eq.map((y) => unesc(y.p.name)))}</small></span><b>{g.eq.length}</b></button></li>
              ))}
            </ul>
          </>
        ) : <p className="empty">Ninguém neste projeto ainda.</p>}
        <div className="b-pe">
          {pr.obs && !pr.enc ? <p><span>Observação</span>{unesc(pr.obs)}</p> : null}
          <div className="b-bts">
            <button type="button" disabled={!eq.length} onClick={() => setSel({ id: pr.id, g: null })}>Ver equipe</button>
            {pr.enc ? null : <button type="button" onClick={() => setAdd(pr.id)}>Adicionar pessoas</button>}
          </div>
        </div>
      </section>
    );
  };
  return (
    <>
      <div className="b-top"><p>{pl(ativos.length, "projeto ativo", "projetos ativos")}</p><button type="button" onClick={() => acoes.abrirProjeto(null)}>Novo projeto</button></div>
      <div className="b-gr" id="projetos-novo">{ativos.map(card)}</div>
      {ativos.length ? null : <p className="panel empty">Nenhum projeto ativo.</p>}
      {semProj.length ? (
        <section className="panel b-sem" aria-label="Sem projeto">
          <h3>Sem projeto<small>Use Adicionar pessoas em um projeto, ou escolha na ficha</small></h3>
          <div>{semProj.map((p) => <button type="button" key={p.id} onClick={() => acoes.abrirColab(p.id)}>{unesc(p.name)}</button>)}</div>
        </section>
      ) : null}
      {enc.length ? <details className="b-enc"><summary>{pl(enc.length, "projeto encerrado", "projetos encerrados")}</summary><div className="b-gr">{enc.map(card)}</div></details> : null}
      <Equipe ab={ab} foco={sel?.g ?? null} aoFechar={() => setSel(null)} />
      <Dialogo aberto={!!prAdd} aoFechar={() => setAdd(null)} rotulo="t-add" fecharFora className="panel dlg r-dlg f-dlg">
        <div className="lhead"><h2 id="t-add">{prAdd ? "Adicionar ao " + unesc(prAdd.name) : ""}</h2><button type="button" className="bell" aria-label="Fechar" onClick={() => setAdd(null)}><IcFechar /></button></div>
        {prAdd ? <Adicionar key={prAdd.id} pr={prAdd} /> : null}
      </Dialogo>
    </>
  );
}
